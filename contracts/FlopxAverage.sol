// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice The part of FlopxOracle this contract reads (https://flopx.xyz/docs#oracle).
interface IFlopxOracle {
    function getPrice(bytes32 gpu) external view returns (uint64 price, uint32 updatedAt);
}

/// @title FLOPX average price (example)
/// @notice The oracle holds only the latest price of a GPU-hour. This contract keeps what it has seen, so another
///         contract can ask for the time-weighted average over the last hour or day, or between two past moments,
///         without leaving the chain. A price counts from the index run it belongs to until the next recorded one.
/// @dev An example of building on the oracle, not audited and not deployed by FLOPX. Read before use:
///      - Somebody has to call record(). Anyone can; it costs gas and earns nothing. A price nobody recorded is
///        not in the average: the one before it is counted for longer. `observations` tells how many prices an
///        answer rests on, so the caller can refuse a thin one.
///      - average() reverts while the newest recorded price is older than MAX_AGE.
///      - Off-chain the same number, with the raw data behind every run, is at https://flopx.xyz/settlement
contract FlopxAverage {
    struct Observation {
        uint32 t;        // unix seconds of the index run the price belongs to
        uint64 price;    // USD per GPU-hour, 6 decimals, in force from t
        uint160 sum;     // price x seconds accumulated up to t
    }

    IFlopxOracle public immutable oracle;
    uint256 public constant MAX_AGE = 2 hours;

    mapping(bytes32 => Observation[]) private _obs;

    event Recorded(bytes32 indexed gpu, uint64 price, uint32 updatedAt);

    error NoData(bytes32 gpu);
    error NotEnoughHistory(bytes32 gpu, uint32 since);
    error StalePrice(bytes32 gpu, uint32 updatedAt);
    error BadInput();

    constructor(IFlopxOracle oracle_) {
        oracle = oracle_;
    }

    /// @notice Read the oracle and keep the price if it is newer than the last one kept. Anyone can call.
    /// @return added false when the oracle has nothing newer
    function record(bytes32 gpu) public returns (bool added) {
        (uint64 price, uint32 t) = oracle.getPrice(gpu); // reverts for a GPU the oracle does not have
        Observation[] storage a = _obs[gpu];
        uint256 n = a.length;
        if (n == 0) {
            a.push(Observation(t, price, 0));
        } else {
            Observation storage last = a[n - 1];
            if (t <= last.t) return false;
            a.push(Observation(t, price, last.sum + uint160(last.price) * (t - last.t)));
        }
        emit Recorded(gpu, price, t);
        return true;
    }

    /// @notice record() for several GPUs in one transaction.
    function recordMany(bytes32[] calldata gpus) external returns (uint256 added) {
        for (uint256 i; i < gpus.length; ++i) if (record(gpus[i])) ++added;
    }

    /// @notice Time-weighted average price over the last `window` seconds.
    /// @return price USD per GPU-hour, 6 decimals
    /// @return observations how many recorded prices the answer rests on
    function average(bytes32 gpu, uint32 window) external view returns (uint64 price, uint32 observations) {
        Observation[] storage a = _obs[gpu];
        if (a.length == 0) revert NoData(gpu);
        uint32 newest = a[a.length - 1].t;
        if (block.timestamp > newest && block.timestamp - newest > MAX_AGE) revert StalePrice(gpu, newest);
        if (window == 0 || window > block.timestamp) revert BadInput();
        return _between(gpu, a, uint32(block.timestamp) - window, uint32(block.timestamp));
    }

    /// @notice Time-weighted average price between two moments (unix seconds), `to` not in the future.
    function averageBetween(bytes32 gpu, uint32 from, uint32 to) external view returns (uint64 price, uint32 observations) {
        Observation[] storage a = _obs[gpu];
        if (a.length == 0) revert NoData(gpu);
        if (to <= from || to > block.timestamp) revert BadInput();
        return _between(gpu, a, from, to);
    }

    /// @notice The newest recorded price and how many are kept.
    function latest(bytes32 gpu) external view returns (uint64 price, uint32 updatedAt, uint256 kept) {
        Observation[] storage a = _obs[gpu];
        if (a.length == 0) revert NoData(gpu);
        Observation storage o = a[a.length - 1];
        return (o.price, o.t, a.length);
    }

    function observation(bytes32 gpu, uint256 i) external view returns (Observation memory) {
        return _obs[gpu][i];
    }

    function _between(bytes32 gpu, Observation[] storage a, uint32 from, uint32 to) private view returns (uint64, uint32) {
        if (from < a[0].t) revert NotEnoughHistory(gpu, a[0].t);
        (uint256 s0, uint256 i0) = _sumAt(a, from);
        (uint256 s1, uint256 i1) = _sumAt(a, to);
        // A price that starts exactly at `to` was in force for no time: it is not counted.
        if (i1 > i0 && a[i1].t == to) --i1;
        return (uint64((s1 - s0) / (to - from)), uint32(i1 - i0 + 1));
    }

    /// @dev price x seconds accumulated up to `t`, and the index of the observation in force at `t`.
    function _sumAt(Observation[] storage a, uint32 t) private view returns (uint256 sum, uint256 i) {
        uint256 lo;
        uint256 hi = a.length - 1;
        while (lo < hi) { // the last observation with a[i].t <= t
            uint256 mid = (lo + hi + 1) / 2;
            if (a[mid].t <= t) lo = mid; else hi = mid - 1;
        }
        Observation storage o = a[lo];
        return (uint256(o.sum) + uint256(o.price) * (t - o.t), lo);
    }
}
