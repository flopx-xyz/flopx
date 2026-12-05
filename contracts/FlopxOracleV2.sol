// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title FLOPX GPU-hour price oracle, v2: latest prices plus final hourly fixings
/// @notice Same latest-price interface as FlopxOracle (push, getPrice, getRecord, getAll), so readers of v1 keep working.
///         New: every hour the first index run pushed for a GPU is kept forever as that hour's FIXING. A fixing is
///         written once and never changed, so a contract can settle a deal made today against the price of a later
///         hour, or against the average of a week of hours.
///         Ids are FLOPX ids as left-aligned ASCII bytes32: bytes32("H100_SXM"), or a basket such as bytes32("IDX_COMPUTE").
/// @dev Prices have 6 decimals: 2_560000 = $2.56 per GPU-hour. Baskets carry their level the same way (98_520000 = 98.52).
///      An hour is unix time / 3600. One updater key pushes; the owner can rotate it. No upgrade path, no pause.
contract FlopxOracleV2 {
    struct Price {
        uint64 price;      // USD per GPU-hour, 6 decimals
        uint64 min;        // lowest provider median, 6 decimals
        uint64 max;        // highest provider median, 6 decimals
        uint32 updatedAt;  // unix seconds of the index run (not of the transaction)
        uint16 providers;  // providers that priced this GPU
        uint32 available;  // GPUs rentable at that run (type(uint32).max = unknown)
    }

    /// One storage slot per fixing.
    struct Fixing {
        uint64 price;
        uint48 min;
        uint48 max;
        uint32 updatedAt;  // 0 = no fixing for that hour
        uint16 providers;
        uint32 available;
    }

    uint8 public constant decimals = 6;
    uint8 public constant version = 2;
    string public constant description = "FLOPX GPU-hour index, USD per GPU-hour, with hourly fixings";
    /// @notice Most hours one call may walk (31 days).
    uint32 public constant MAX_HOURS = 744;

    address public owner;
    address public updater;
    bytes32[] private _ids;
    mapping(bytes32 => Price) private _prices;
    mapping(bytes32 => mapping(uint32 => Fixing)) private _fixings; // id => hour => fixing
    mapping(bytes32 => uint32) public firstFixingHour;
    mapping(bytes32 => uint32) public lastFixingHour;

    event PriceUpdated(bytes32 indexed gpu, uint64 price, uint32 updatedAt);
    event FixingSet(bytes32 indexed gpu, uint32 indexed hour, uint64 price, uint32 updatedAt);
    event UpdaterChanged(address updater);
    event OwnerChanged(address owner);

    error NotOwner();
    error NotUpdater();
    error UnknownGpu(bytes32 gpu);
    error NoFixing(bytes32 gpu, uint32 hour);
    error BadInput();

    constructor(address updater_) {
        owner = msg.sender;
        updater = updater_;
        emit OwnerChanged(msg.sender);
        emit UpdaterChanged(updater_);
    }

    /// @notice Push one index run. Entries older than what is stored are skipped, so a late tx never rolls a price back.
    ///         The first run of an hour becomes that hour's fixing; later runs of the same hour only move the latest price.
    function push(bytes32[] calldata ids, Price[] calldata prices) external {
        if (msg.sender != updater) revert NotUpdater();
        if (ids.length != prices.length) revert BadInput();
        for (uint256 i; i < ids.length; ++i) {
            Price calldata p = prices[i];
            bytes32 id = ids[i];
            if (p.price == 0 || p.updatedAt == 0 || p.updatedAt > block.timestamp + 300) revert BadInput();
            Price storage cur = _prices[id];
            if (cur.updatedAt == 0) _ids.push(id);
            else if (p.updatedAt <= cur.updatedAt) continue;
            _prices[id] = p;
            emit PriceUpdated(id, p.price, p.updatedAt);

            uint32 hour = p.updatedAt / 3600;
            if (hour > lastFixingHour[id]) {
                _fixings[id][hour] = Fixing(p.price, _u48(p.min), _u48(p.max), p.updatedAt, p.providers, p.available);
                if (firstFixingHour[id] == 0) firstFixingHour[id] = hour;
                lastFixingHour[id] = hour;
                emit FixingSet(id, hour, p.price, p.updatedAt);
            }
        }
    }

    // ---- latest price (same as v1) ----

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

    // ---- fixings: final, one per GPU per hour ----

    /// @notice The hour index of a unix timestamp.
    function hourOf(uint32 timestamp) external pure returns (uint32) {
        return timestamp / 3600;
    }

    /// @notice True when the hour has a fixing for this GPU.
    function hasFixing(bytes32 gpu, uint32 hour) external view returns (bool) {
        return _fixings[gpu][hour].updatedAt != 0;
    }

    /// @notice The fixing of one hour. Reverts when that hour has none (use fixingAtOrBefore to fall back).
    function getFixing(bytes32 gpu, uint32 hour) external view returns (Fixing memory f) {
        f = _fixings[gpu][hour];
        if (f.updatedAt == 0) revert NoFixing(gpu, hour);
    }

    /// @notice The fixing of `hour`, or of the closest earlier hour within `maxBack` hours. Returns the hour it used.
    ///         For a past hour the answer never changes. Settle only after the hour has passed.
    function fixingAtOrBefore(bytes32 gpu, uint32 hour, uint32 maxBack) external view returns (uint64 price, uint32 usedHour, uint32 updatedAt) {
        if (maxBack > MAX_HOURS) revert BadInput();
        uint32 last = lastFixingHour[gpu];
        if (last == 0) revert UnknownGpu(gpu);
        uint32 h = hour > last ? last : hour;
        if (hour - h > maxBack) revert NoFixing(gpu, hour);
        uint32 floor_ = hour > maxBack ? hour - maxBack : 0;
        while (true) {
            Fixing storage f = _fixings[gpu][h];
            if (f.updatedAt != 0) return (f.price, h, f.updatedAt);
            if (h == floor_ || h == 0) revert NoFixing(gpu, hour);
            unchecked { --h; }
        }
    }

    /// @notice Plain average of the fixings in [fromHour, toHour], both included, skipping hours without one.
    ///         `count` says how many hours had a fixing; decide yourself how many you require.
    function averageFixing(bytes32 gpu, uint32 fromHour, uint32 toHour) external view returns (uint64 price, uint32 count) {
        if (toHour < fromHour || toHour - fromHour >= MAX_HOURS) revert BadInput();
        uint256 sum;
        for (uint32 h = fromHour; h <= toHour; ++h) {
            uint64 p = _fixings[gpu][h].price;
            if (p != 0) { sum += p; ++count; }
        }
        if (count == 0) revert NoFixing(gpu, fromHour);
        price = uint64(sum / count);
    }

    // ---- admin ----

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

    function _u48(uint64 x) private pure returns (uint48) {
        return x > type(uint48).max ? type(uint48).max : uint48(x);
    }
}
