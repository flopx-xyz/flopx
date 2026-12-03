// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice The part of FlopxOracle this contract reads (https://flopx.xyz/docs#oracle).
interface IFlopxOracle {
    struct Price {
        uint64 price;      // USD per GPU-hour, 6 decimals
        uint64 min;
        uint64 max;
        uint32 updatedAt;  // unix seconds of the index run
        uint16 providers;
        uint32 available;  // type(uint32).max = unknown
    }
    function getRecord(bytes32 gpu) external view returns (Price memory);
}

/// @title FLOPX compute quote
/// @notice Example consumer of FlopxOracle: prices a GPU job on-chain at the live FLOPX index.
///         Try it from the explorer's "Read contract" tab, e.g. quote("H100_SXM", 8, 24).
/// @dev All USD amounts have 6 decimals. Reverts if the oracle price is older than MAX_AGE.
contract FlopxQuote {
    IFlopxOracle public immutable oracle;
    uint256 public constant MAX_AGE = 2 hours;
    uint32 private constant UNKNOWN = type(uint32).max;

    error StalePrice(string gpu, uint32 updatedAt);
    error UnknownGpu(string gpu);
    error BadInput();

    constructor(IFlopxOracle oracle_) {
        oracle = oracle_;
    }

    /// @notice Cost of running `gpus` GPUs of model `gpu` for `hours_` hours at the current index.
    /// @return costUsd total USD, 6 decimals
    /// @return pricePerGpuHourUsd index price, 6 decimals
    /// @return rentableNow GPUs of this model rentable at the last index run (type(uint32).max if the sources do not say)
    /// @return updatedAt unix seconds of that index run
    function quote(string calldata gpu, uint256 gpus, uint256 hours_)
        external
        view
        returns (uint256 costUsd, uint256 pricePerGpuHourUsd, uint32 rentableNow, uint32 updatedAt)
    {
        if (gpus == 0 || hours_ == 0) revert BadInput();
        IFlopxOracle.Price memory p = _fresh(gpu);
        return (uint256(p.price) * gpus * hours_, p.price, p.available, p.updatedAt);
    }

    /// @notice The cheapest of several GPU models for the same job, among fresh prices with enough GPUs rentable
    ///         (or availability unknown). Models without a fresh price are skipped.
    function cheapest(string[] calldata models, uint256 gpus, uint256 hours_)
        external
        view
        returns (string memory gpu, uint256 costUsd, uint256 pricePerGpuHourUsd)
    {
        if (gpus == 0 || hours_ == 0 || models.length == 0) revert BadInput();
        uint256 best = type(uint256).max;
        for (uint256 i; i < models.length; i++) {
            try oracle.getRecord(_id(models[i])) returns (IFlopxOracle.Price memory p) {
                if (block.timestamp - p.updatedAt > MAX_AGE) continue;
                if (p.available != UNKNOWN && p.available < gpus) continue;
                if (p.price < best) { best = p.price; gpu = models[i]; }
            } catch {
                continue; // not in the oracle
            }
        }
        if (best == type(uint256).max) revert BadInput();
        return (gpu, best * gpus * hours_, best);
    }

    function _fresh(string calldata gpu) private view returns (IFlopxOracle.Price memory p) {
        p = oracle.getRecord(_id(gpu));
        if (p.updatedAt == 0) revert UnknownGpu(gpu);
        if (block.timestamp - p.updatedAt > MAX_AGE) revert StalePrice(gpu, p.updatedAt);
    }

    /// @dev "H100_SXM" -> bytes32("H100_SXM"), the oracle's id format.
    function _id(string calldata gpu) private pure returns (bytes32 id) {
        bytes memory b = bytes(gpu);
        if (b.length == 0 || b.length > 32) revert UnknownGpu(gpu);
        assembly { id := mload(add(b, 32)) }
    }
}
