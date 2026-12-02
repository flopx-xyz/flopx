// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title FLOPX GPU-hour price oracle
/// @notice Fair USD price of one GPU-hour per GPU model, pushed from the FLOPX index (https://flopx.xyz).
///         The index is the median of per-provider medians of public marketplace prices; method: https://flopx.xyz/docs#method
///         GPU ids are the FLOPX ids as left-aligned ASCII bytes32, e.g. bytes32("H100_SXM").
/// @dev Prices have 6 decimals: 2_560000 = $2.56 per GPU-hour. One updater key pushes; the owner can rotate it.
contract FlopxOracle {
    struct Price {
        uint64 price;      // USD per GPU-hour, 6 decimals
        uint64 min;        // lowest provider median, 6 decimals
        uint64 max;        // highest provider median, 6 decimals
        uint32 updatedAt;  // unix seconds of the index run (not of the transaction)
        uint16 providers;  // providers that priced this GPU
        uint32 available;  // GPUs rentable at that run (type(uint32).max = unknown)
    }

    uint8 public constant decimals = 6;
    string public constant description = "FLOPX GPU-hour index, USD per GPU-hour";

    address public owner;
    address public updater;
    bytes32[] private _ids;
    mapping(bytes32 => Price) private _prices;

    event PriceUpdated(bytes32 indexed gpu, uint64 price, uint32 updatedAt);
    event UpdaterChanged(address updater);
    event OwnerChanged(address owner);

    error NotOwner();
    error NotUpdater();
    error UnknownGpu(bytes32 gpu);
    error BadInput();

    constructor(address updater_) {
        owner = msg.sender;
        updater = updater_;
        emit OwnerChanged(msg.sender);
        emit UpdaterChanged(updater_);
    }

    /// @notice Push one index run. Entries older than what is stored are skipped, so a late tx never rolls a price back.
    function push(bytes32[] calldata ids, Price[] calldata prices) external {
        if (msg.sender != updater) revert NotUpdater();
        if (ids.length != prices.length) revert BadInput();
        for (uint256 i; i < ids.length; ++i) {
            Price calldata p = prices[i];
            if (p.price == 0 || p.updatedAt > block.timestamp + 300) revert BadInput();
            Price storage cur = _prices[ids[i]];
            if (cur.updatedAt == 0) _ids.push(ids[i]);
            else if (p.updatedAt <= cur.updatedAt) continue;
            _prices[ids[i]] = p;
            emit PriceUpdated(ids[i], p.price, p.updatedAt);
        }
    }

    /// @notice Latest price for a GPU. Check `updatedAt` against your own staleness limit.
    function getPrice(bytes32 gpu) external view returns (uint64 price, uint32 updatedAt) {
        Price memory p = _prices[gpu];
        if (p.updatedAt == 0) revert UnknownGpu(gpu);
        return (p.price, p.updatedAt);
    }

    /// @notice Full record for a GPU: price, provider range, provider count, availability.
    function getRecord(bytes32 gpu) external view returns (Price memory) {
        Price memory p = _prices[gpu];
        if (p.updatedAt == 0) revert UnknownGpu(gpu);
        return p;
    }

    /// @notice Every GPU ever pushed and its latest record.
    function getAll() external view returns (bytes32[] memory ids, Price[] memory prices) {
        ids = _ids;
        prices = new Price[](ids.length);
        for (uint256 i; i < ids.length; ++i) prices[i] = _prices[ids[i]];
    }

    function setUpdater(address updater_) external {
        if (msg.sender != owner) revert NotOwner();
        updater = updater_;
        emit UpdaterChanged(updater_);
    }

    function transferOwnership(address owner_) external {
        if (msg.sender != owner) revert NotOwner();
        owner = owner_;
        emit OwnerChanged(owner_);
    }
}
