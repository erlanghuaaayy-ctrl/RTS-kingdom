/**
 * Core: BuildingSystem
 * Mengatur data bangunan, klaim wilayah, validasi penempatan, dan reruntuhan.
 * Tidak bergantung pada DOM/canvas. Semua angka aturan berasal dari
 * src/config/gameConfig.js (GDD Bagian 8, 9, 10).
 */

import { GameConfig } from '../config/gameConfig.js';

const NEUTRAL = -1;
const TERRAIN_INDEX = Object.fromEntries(
  GameConfig.terrainTypes.map((terrain, index) => [terrain.id, index])
);
const TERRAIN_WALKABLE = GameConfig.terrainTypes.map((terrain) => Boolean(terrain.walkable));

export class BuildingSystem {
  constructor({ map, factions, onBuildingDestroyed, storageSystem = null }) {
    if (!map || !Array.isArray(factions) || factions.length === 0) {
      throw new Error('BuildingSystem membutuhkan peta dan daftar kerajaan.');
    }

    this.map = map;
    this.factions = factions;
    this.width = map.width;
    this.height = map.height;

    this.buildingTypes = new Map(GameConfig.buildings.map((type) => [type.id, type]));
    this.factionById = new Map(factions.map((faction) => [faction.id, faction]));
    this.factionIndexById = new Map(factions.map((faction, index) => [faction.id, index]));

    // Callback opsional agar sistem lain (mis. WorkerSystem) bisa bereaksi.
    this.onBuildingDestroyed = typeof onBuildingDestroyed === 'function' ? onBuildingDestroyed : null;
    // Sistem penyimpanan opsional (gudang/kastil). Disuntikkan oleh GameSession.
    this.storageSystem = storageSystem || null;

    // territory: indeks kerajaan, atau -1 untuk netral.
    this.territory = new Int16Array(this.width * this.height);
    this.territory.fill(NEUTRAL);

    // Jumlah bangunan dari kerajaan pemilik yang mengklaim tiap petak.
    this.claimCount = new Uint16Array(this.width * this.height);

    // occupancy: id bangunan pada tiap petak, atau -1 jika kosong.
    this.occupancy = new Int32Array(this.width * this.height);
    this.occupancy.fill(-1);

    this.buildings = [];
    this.buildingById = new Map();
    this.nextBuildingId = 1;

    this.resources = Array.isArray(map.resources) ? map.resources : [];
    this.resourceTiles = new Map();
    for (const resource of this.resources) {
      if (resource.remaining > 0) {
        this.resourceTiles.set(this._index(resource.x, resource.y), resource);
      }
    }

    // Antrian respawn sumber daya yang habis (GDD Bagian 7).
    // Timer ringan: hanya daftar ini yang diproses tiap tick, bukan seluruh peta.
    this.pendingResourceRespawns = [];
    this._resourceRespawnConfig = GameConfig.resourceRespawn || { radiusTiles: 5, retrySeconds: 5 };
    this._nextResourceSeq = this._computeNextResourceSeq();

    this.swampTiles = this._collectTerrainTiles(TERRAIN_INDEX.swamp);
    this._initializeStartingBuildings();
  }

  // -------------------------------------------------------------------------
  // Query umum
  // -------------------------------------------------------------------------

  getBuildingType(typeId) {
    return this.buildingTypes.get(typeId) || null;
  }

  getFaction(factionId) {
    return this.factionById.get(factionId) || null;
  }

  getBuildingById(buildingId) {
    return this.buildingById.get(buildingId) || null;
  }

  getBuildingAtTile(x, y) {
    const index = this._index(x, y);
    if (index < 0) return null;
    const buildingId = this.occupancy[index];
    if (buildingId < 0) return null;
    return this.buildingById.get(buildingId) || null;
  }

  getTerritoryOwnerAt(x, y) {
    const index = this._index(x, y);
    if (index < 0) return null;
    const ownerIndex = this.territory[index];
    if (ownerIndex === NEUTRAL) return null;
    return this.factions[ownerIndex]?.id || null;
  }

  getBuildingCount(factionId, typeId) {
    let count = 0;
    for (const building of this.buildings) {
      if (building.isRuin) continue;
      if (building.ownerId === factionId && building.typeId === typeId) count++;
    }
    return count;
  }

  canAfford(factionId, cost) {
    const faction = this.getFaction(factionId);
    if (!faction) return false;
    if (this.storageSystem) return this.storageSystem.canAfford(factionId, cost);
    return this._canAfford(faction, cost);
  }

  getPlacementAnchor(typeId, tileX, tileY) {
    const type = this.buildingTypes.get(typeId);
    if (!type) return null;

    const width = Math.max(1, Number(type.width) || 1);
    const height = Math.max(1, Number(type.height) || 1);
    const left = Math.floor(tileX) - Math.floor((width - 1) / 2);
    const top = Math.floor(tileY) - Math.floor((height - 1) / 2);

    return {
      x: left,
      y: top,
      width,
      height,
      anchorX: left + Math.floor((width - 1) / 2),
      anchorY: top + Math.floor((height - 1) / 2),
      centerX: left + width / 2,
      centerY: top + height / 2
    };
  }

  // -------------------------------------------------------------------------
  // Validasi penempatan
  // -------------------------------------------------------------------------

  getPlacementStatus(factionId, typeId, tileX, tileY) {
    const type = this.buildingTypes.get(typeId);
    const cost = this._copyCost(type?.cost);
    const anchor = this.getPlacementAnchor(typeId, tileX, tileY);
    const faction = this.getFaction(factionId);

    const base = {
      type,
      anchor,
      cost,
      affordable: false
    };

    if (!type) return { ...base, ok: false, reason: 'unknown_building' };
    if (!faction) return { ...base, ok: false, reason: 'unknown_faction' };
    if (!type.buildable) return { ...base, ok: false, reason: 'not_buildable' };

    const max = type.maxPerKingdom;
    if (max != null && this.getBuildingCount(factionId, typeId) >= max) {
      return { ...base, ok: false, reason: 'limit_reached' };
    }

    const margin = GameConfig.placement.edgeMarginTiles;
    if (
      anchor.x < margin ||
      anchor.y < margin ||
      anchor.x + anchor.width > this.width - margin ||
      anchor.y + anchor.height > this.height - margin
    ) {
      return { ...base, ok: false, reason: 'map_edge' };
    }

    const factionIndex = this.factionIndexById.get(factionId);
    if (factionIndex === undefined) {
      return { ...base, ok: false, reason: 'unknown_faction' };
    }

    for (let y = anchor.y; y < anchor.y + anchor.height; y++) {
      for (let x = anchor.x; x < anchor.x + anchor.width; x++) {
        const index = this._index(x, y);
        if (index < 0) return { ...base, ok: false, reason: 'map_edge' };

        if (!TERRAIN_WALKABLE[this.map.terrain[index]]) {
          return { ...base, ok: false, reason: 'blocked_terrain' };
        }
        if (this.occupancy[index] !== -1) {
          return { ...base, ok: false, reason: 'occupied' };
        }

        const resource = this.resourceTiles.get(index);
        if (resource && resource.remaining > 0) {
          return { ...base, ok: false, reason: 'resource_occupied' };
        }

        const ownerIndex = this.territory[index];
        if (ownerIndex !== NEUTRAL && ownerIndex !== factionIndex) {
          return { ...base, ok: false, reason: 'enemy_territory' };
        }
        if (type.requiresOwnTerritory && ownerIndex !== factionIndex) {
          return { ...base, ok: false, reason: 'need_own_territory' };
        }
      }
    }

    if (type.requiresNearTerrain) {
      const nearRadius = Number(type.nearRadiusTiles) || 0;
      if (!this._hasTerrainNear(type.requiresNearTerrain, anchor.centerX, anchor.centerY, nearRadius)) {
        const reason = type.requiresNearTerrain === 'swamp' ? 'need_swamp' : 'need_near_terrain';
        return { ...base, ok: false, reason };
      }
    }

    if (type.requiresNearResource) {
      const nearRadius = Number(type.nearRadiusTiles) || 0;
      if (
        !this._hasResourceNear(
          type.requiresNearResource,
          anchor.centerX,
          anchor.centerY,
          nearRadius
        )
      ) {
        return {
          ...base,
          ok: false,
          reason: 'need_near_resource',
          resourceType: type.requiresNearResource
        };
      }
    }

    if (type.minDistanceFromSameTypeTiles != null) {
      const minDistance = Number(type.minDistanceFromSameTypeTiles);
      const minSquared = minDistance * minDistance;
      for (const other of this.buildings) {
        if (other.isRuin || other.typeId !== type.id) continue;
        const dx = other.centerX - anchor.centerX;
        const dy = other.centerY - anchor.centerY;
        if (dx * dx + dy * dy < minSquared) {
          return { ...base, ok: false, reason: 'house_too_close' };
        }
      }
    }

    return {
      ...base,
      ok: true,
      reason: null,
      affordable: this._canAfford(faction, cost)
    };
  }

  placeBuilding(factionId, typeId, tileX, tileY) {
    const status = this.getPlacementStatus(factionId, typeId, tileX, tileY);
    if (!status.ok) return status;
    if (!status.affordable) {
      return {
        ...status,
        ok: false,
        reason: 'insufficient_resources'
      };
    }

    const faction = this.getFaction(factionId);
    if (!faction) return { ...status, ok: false, reason: 'unknown_faction' };

    this._spend(faction, status.cost);

    const building = this._createBuildingRecord(
      status.type,
      factionId,
      status.anchor.x,
      status.anchor.y,
      status.anchor.width,
      status.anchor.height
    );
    this._registerBuilding(building);
    if (this.storageSystem) this.storageSystem.onBuildingAdded(building);

    return { ok: true, building, cost: status.cost };
  }

  // -------------------------------------------------------------------------
  // Kerusakan & reruntuhan
  // -------------------------------------------------------------------------

  destroyBuilding(buildingId) {
    const building = this.buildingById.get(buildingId);
    if (!building) return { ok: false, reason: 'not_found' };
    if (building.isRuin) return { ok: false, reason: 'already_ruin' };

    const type = this.buildingTypes.get(building.typeId);
    const becomesRuin = Boolean(type && type.leavesRuin);

    this._removePopulationBonus(building);
    this._releaseClaims(building);

    if (becomesRuin) {
      building.isRuin = true;
      building.ruinedFromOwnerId = building.ownerId;
      building.ownerId = null;
      building.hp = 0;
      if (this.onBuildingDestroyed) this.onBuildingDestroyed(building.id);
      return { ok: true, ruin: true, building };
    }

    this._clearOccupancy(building);
    this._unlinkBuilding(building);
    if (this.onBuildingDestroyed) this.onBuildingDestroyed(building.id);
    return { ok: true, ruin: false, building };
  }

  getRepairStatus(buildingId, factionId) {
    const building = this.buildingById.get(buildingId);
    const type = building ? this.buildingTypes.get(building.typeId) : null;
    const faction = this.getFaction(factionId);
    const cost = this._scaleCost(type?.cost, GameConfig.placement.ruinRepairCostPercent);

    const base = {
      building,
      type,
      cost,
      affordable: false
    };

    if (!building) return { ...base, ok: false, reason: 'not_found' };
    if (!building.isRuin) return { ...base, ok: false, reason: 'not_ruin' };
    if (!faction) return { ...base, ok: false, reason: 'unknown_faction' };
    if (!type) return { ...base, ok: false, reason: 'unknown_building' };

    const factionIndex = this.factionIndexById.get(factionId);
    if (factionIndex === undefined) {
      return { ...base, ok: false, reason: 'unknown_faction' };
    }

    // Reruntuhan di wilayah kerajaan lain tidak dapat diambil alih dari jauh.
    for (let y = building.y; y < building.y + building.height; y++) {
      for (let x = building.x; x < building.x + building.width; x++) {
        const index = this._index(x, y);
        if (index < 0) continue;
        const ownerIndex = this.territory[index];
        if (ownerIndex !== NEUTRAL && ownerIndex !== factionIndex) {
          return { ...base, ok: false, reason: 'enemy_territory' };
        }
      }
    }

    return {
      ...base,
      ok: true,
      affordable: this._canAfford(faction, cost)
    };
  }

  repairRuin(buildingId, factionId) {
    const status = this.getRepairStatus(buildingId, factionId);
    if (!status.ok) return status;
    if (!status.affordable) {
      return {
        ...status,
        ok: false,
        reason: 'insufficient_resources'
      };
    }

    const faction = this.getFaction(factionId);
    if (!faction) return { ...status, ok: false, reason: 'unknown_faction' };

    this._spend(faction, status.cost);
    const building = status.building;
    building.ownerId = factionId;
    building.isRuin = false;
    building.ruinedFromOwnerId = null;
    building.hp = building.maxHp;

    this._applyPopulationBonus(building);
    this._applyClaims(building);

    return { ok: true, building, cost: status.cost };
  }

  // -------------------------------------------------------------------------
  // Internal: pembuatan & pendaftaran bangunan
  // -------------------------------------------------------------------------

  _initializeStartingBuildings() {
    const castleType = this.buildingTypes.get('castle');
    if (!castleType) return;

    for (const spawn of this.map.spawns || []) {
      if (!spawn.castle || !this.factionIndexById.has(spawn.factionId)) continue;
      const castle = spawn.castle;
      const building = this._createBuildingRecord(
        castleType,
        spawn.factionId,
        castle.x,
        castle.y,
        castle.width,
        castle.height,
        true
      );
      this._registerBuilding(building);
    }
  }

  _createBuildingRecord(
    type,
    ownerId,
    x,
    y,
    width = type.width,
    height = type.height,
    isStarting = false
  ) {
    const buildingWidth = Math.max(1, Number(width) || 1);
    const buildingHeight = Math.max(1, Number(height) || 1);

    return {
      id: this.nextBuildingId++,
      typeId: type.id,
      ownerId,
      x,
      y,
      width: buildingWidth,
      height: buildingHeight,
      anchorX: x + Math.floor((buildingWidth - 1) / 2),
      anchorY: y + Math.floor((buildingHeight - 1) / 2),
      centerX: x + buildingWidth / 2,
      centerY: y + buildingHeight / 2,
      hp: type.hp,
      maxHp: type.hp,
      isRuin: false,
      ruinedFromOwnerId: null,
      claimedTiles: [],
      isStarting
    };
  }

  _registerBuilding(building) {
    this._setOccupancy(building);
    this._applyClaims(building);
    this.buildings.push(building);
    this.buildingById.set(building.id, building);
    this._applyPopulationBonus(building);
  }

  _unlinkBuilding(building) {
    this.buildingById.delete(building.id);
    const index = this.buildings.indexOf(building);
    if (index >= 0) this.buildings.splice(index, 1);
  }

  _setOccupancy(building) {
    for (let y = building.y; y < building.y + building.height; y++) {
      for (let x = building.x; x < building.x + building.width; x++) {
        const index = this._index(x, y);
        if (index >= 0) this.occupancy[index] = building.id;
      }
    }
  }

  _clearOccupancy(building) {
    for (let y = building.y; y < building.y + building.height; y++) {
      for (let x = building.x; x < building.x + building.width; x++) {
        const index = this._index(x, y);
        if (index >= 0 && this.occupancy[index] === building.id) {
          this.occupancy[index] = -1;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Internal: klaim wilayah
  // -------------------------------------------------------------------------

  _applyClaims(building) {
    building.claimedTiles = [];
    if (!building.ownerId) return;

    const type = this.buildingTypes.get(building.typeId);
    if (!type) return;

    const radius = Math.max(0, Math.floor(Number(type.claimRadius) || 0));
    if (radius <= 0) return; // Patung: tidak mengklaim wilayah sama sekali.

    const factionIndex = this.factionIndexById.get(building.ownerId);
    if (factionIndex === undefined) return;

    const radiusSquared = radius * radius;

    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > radiusSquared) continue;

        const x = building.anchorX + dx;
        const y = building.anchorY + dy;
        const index = this._index(x, y);
        if (index < 0) continue;

        const ownerIndex = this.territory[index];
        if (ownerIndex === factionIndex) {
          this.claimCount[index] += 1;
          building.claimedTiles.push(index);
        } else if (ownerIndex === NEUTRAL) {
          this.territory[index] = factionIndex;
          this.claimCount[index] = 1;
          building.claimedTiles.push(index);
        }
        // Petak milik kerajaan lain dilewati, tidak diklaim.
      }
    }
  }

  _releaseClaims(building) {
    if (building.claimedTiles.length === 0 || !building.ownerId) {
      building.claimedTiles = [];
      return;
    }

    const factionIndex = this.factionIndexById.get(building.ownerId);
    if (factionIndex === undefined) {
      building.claimedTiles = [];
      return;
    }

    for (const index of building.claimedTiles) {
      if (this.territory[index] !== factionIndex) continue;

      const remaining = Math.max(0, this.claimCount[index] - 1);
      this.claimCount[index] = remaining;
      if (remaining === 0) {
        this.territory[index] = NEUTRAL;
      }
    }

    building.claimedTiles = [];
  }

  // -------------------------------------------------------------------------
  // Internal: populasi & biaya
  // -------------------------------------------------------------------------

  _applyPopulationBonus(building) {
    if (!building.ownerId) return;
    const type = this.buildingTypes.get(building.typeId);
    if (!type || !type.populationBonus) return;
    const faction = this.factionById.get(building.ownerId);
    if (!faction) return;
    faction.populationCap = (faction.populationCap || 0) + type.populationBonus;
  }

  _removePopulationBonus(building) {
    if (!building.ownerId) return;
    const type = this.buildingTypes.get(building.typeId);
    if (!type || !type.populationBonus) return;
    const faction = this.factionById.get(building.ownerId);
    if (!faction) return;
    faction.populationCap = Math.max(0, (faction.populationCap || 0) - type.populationBonus);
  }

  _canAfford(faction, cost) {
    if (!cost) return true;
    if (this.storageSystem && faction?.id) {
      return this.storageSystem.canAfford(faction.id, cost);
    }
    for (const [resource, amount] of Object.entries(cost)) {
      if (!amount) continue;
      if ((faction.resources?.[resource] || 0) < amount) return false;
    }
    return true;
  }

  _spend(faction, cost) {
    if (!cost) return;
    if (this.storageSystem && faction?.id) {
      this.storageSystem.spend(faction.id, cost);
      return;
    }
    if (!faction.resources) return;
    for (const [resource, amount] of Object.entries(cost)) {
      if (!amount) continue;
      faction.resources[resource] = Math.max(
        0,
        (faction.resources[resource] || 0) - amount
      );
    }
  }

  _copyCost(cost) {
    const result = {};
    if (!cost) return result;
    for (const [resource, amount] of Object.entries(cost)) {
      const value = Number(amount);
      if (Number.isFinite(value) && value > 0) result[resource] = value;
    }
    return result;
  }

  _scaleCost(cost, ratio) {
    const result = {};
    if (!cost) return result;
    for (const [resource, amount] of Object.entries(cost)) {
      const value = Math.ceil(Number(amount) * ratio);
      if (Number.isFinite(value) && value > 0) result[resource] = value;
    }
    return result;
  }

  // -------------------------------------------------------------------------
  // Sumber daya: respawn (GDD Bagian 7)
  // -------------------------------------------------------------------------

  _computeNextResourceSeq() {
    let maxSeq = 0;
    const scan = (list) => {
      if (!Array.isArray(list)) return;
      for (const node of list) {
        const id = node && node.id;
        if (typeof id !== 'string') continue;
        const n = Number(id.split('-').pop());
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    };
    scan(this.resources);
    scan(this.pendingResourceRespawns);
    return maxSeq;
  }

  /**
   * Jadwalkan respawn untuk sumber daya yang habis, lalu hapus dari peta aktif.
   * Dipanggil saat remaining mencapai 0.
   */
  scheduleResourceRespawn(node) {
    if (!node) return;
    if (node._respawnScheduled) return;
    node._respawnScheduled = true;
    // Hapus dulu dari struktur aktif (aman jika sudah terhapus).
    this._removeResourceNode(node);

    const def = GameConfig.resourceTypes[node.type];
    const respawnSeconds = Number.isFinite(Number(node.respawnSeconds))
      ? Number(node.respawnSeconds)
      : (def ? Number(def.respawnSeconds) : 0);
    const capacity = Number.isFinite(Number(node.capacity))
      ? Number(node.capacity)
      : (def ? Number(def.capacity) : 0);

    if (!def || respawnSeconds <= 0 || capacity <= 0) {
      // Defensif: jangan jadwalkan node tidak valid, tapi node sudah dihapus agar tidak macet.
      return;
    }

    this.pendingResourceRespawns.push({
      type: node.type,
      resource: node.resource || def.resource,
      capacity,
      respawnSeconds,
      originX: node.x,
      originY: node.y,
      timeLeft: respawnSeconds
    });
  }

  /**
   * Update timer respawn. Ringan: hanya memproses antrian pending, tanpa scan peta.
   */
  update(dt) {
    const pending = this.pendingResourceRespawns;
    if (!pending || pending.length === 0) return;

    const retrySeconds = Math.max(0.5, Number(this._resourceRespawnConfig.retrySeconds) || 5);

    for (let i = pending.length - 1; i >= 0; i--) {
      const entry = pending[i];
      if (!entry) {
        pending.splice(i, 1);
        continue;
      }

      entry.timeLeft -= dt;
      if (entry.timeLeft > 0) continue;

      const placed = this._tryPlaceRespawnedResource(entry);
      if (placed) {
        // Hapus dari pending (swap-remove, urutan tidak penting).
        pending[i] = pending[pending.length - 1];
        pending.pop();
      } else {
        // Tidak ada lokasi valid sekarang: coba lagi berkala.
        entry.timeLeft = retrySeconds;
      }
    }
  }

  _tryPlaceRespawnedResource(entry) {
    const radius = Math.max(1, Math.floor(Number(this._resourceRespawnConfig.radiusTiles) || 5));
    const originX = Math.round(entry.originX);
    const originY = Math.round(entry.originY);

    // Coba beberapa kandidat acak dalam radius (ringan, bukan scan seluruh peta).
    const maxAttempts = Math.max(20, radius * radius * 4);
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const dx = this._randInt(-radius, radius);
      const dy = this._randInt(-radius, radius);
      const x = originX + dx;
      const y = originY + dy;

      // Harus berbeda dari lokasi semula (GDD Bagian 7).
      if (x === originX && y === originY) continue;
      if (!this._isValidResourceRespawnTile(entry.type, x, y)) continue;

      this._spawnResourceNode(entry, x, y);
      return true;
    }

    // Fallback deterministik kecil: cek semua petak dalam radius sebelum menyerah untuk siklus ini.
    // Tetap terbatas radius, bukan seluruh peta.
    for (let dy = -radius; dy <= radius; dy++) {
      const y = originY + dy;
      for (let dx = -radius; dx <= radius; dx++) {
        const x = originX + dx;
        if (x === originX && y === originY) continue;
        if (!this._isValidResourceRespawnTile(entry.type, x, y)) continue;
        this._spawnResourceNode(entry, x, y);
        return true;
      }
    }

    return false;
  }

  _isValidResourceRespawnTile(type, x, y) {
    const index = this._index(x, y);
    if (index < 0) return false;

    // Tidak boleh di bawah/menimpa bangunan.
    if (this.occupancy[index] !== -1) return false;

    // Tidak boleh menimpa sumber daya lain.
    if (this.resourceTiles.has(index)) return false;

    const terrain = this.map.terrain[index];
    if (terrain === undefined) return false;

    // Kesesuaian jenis medan mengikuti aturan MapGenerator (GDD Bagian 7).
    if (type === 'tree') {
      // Kayu: hanya di petak hutan.
      return terrain === TERRAIN_INDEX.forest;
    }

    // Deposit batu/besi/emas: petak bisa dilewati, bukan hutan.
    // Jangan sentuh rawa/gunung kecuali GDD mengizinkan (rawa sengaja dikecualikan).
    if (!TERRAIN_WALKABLE[terrain]) return false;
    if (terrain === TERRAIN_INDEX.forest) return false;
    if (terrain === TERRAIN_INDEX.swamp) return false;
    if (terrain === TERRAIN_INDEX.mountain) return false;
    if (terrain === TERRAIN_INDEX.rock_pile) return false;

    return true;
  }

  _spawnResourceNode(entry, x, y) {
    const index = this._index(x, y);
    if (index < 0) return null;

    this._nextResourceSeq += 1;
    const node = {
      id: `${entry.type}-${this._nextResourceSeq}`,
      type: entry.type,
      resource: entry.resource,
      x,
      y,
      capacity: entry.capacity,
      remaining: entry.capacity,
      respawnSeconds: entry.respawnSeconds
    };

    this.resources.push(node);
    this.resourceTiles.set(index, node);

    // Jaga sinkronisasi jika map.resources adalah referensi berbeda (defensif).
    if (Array.isArray(this.map.resources) && this.map.resources !== this.resources) {
      this.map.resources.push(node);
    }

    return node;
  }

  _removeResourceNode(node) {
    if (!node) return;

    // Hapus dari indeks petak.
    const index = this._index(node.x, node.y);
    if (index >= 0) {
      const mapped = this.resourceTiles.get(index);
      if (!mapped || mapped.id === node.id) {
        this.resourceTiles.delete(index);
      }
    } else {
      // Fallback: cari berdasarkan id.
      for (const [key, mapped] of this.resourceTiles.entries()) {
        if (mapped && mapped.id === node.id) {
          this.resourceTiles.delete(key);
          break;
        }
      }
    }

    const removeFromList = (list) => {
      if (!Array.isArray(list)) return;
      const i = list.findIndex((item) => item && item.id === node.id);
      if (i >= 0) list.splice(i, 1);
    };

    removeFromList(this.resources);
    if (Array.isArray(this.map.resources) && this.map.resources !== this.resources) {
      removeFromList(this.map.resources);
    }
  }

  _randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  // -------------------------------------------------------------------------
  // Internal: pencarian medan/sumber daya terdekat
  // -------------------------------------------------------------------------

  _hasTerrainNear(terrainId, centerX, centerY, radius) {
    const radiusSquared = radius * radius;
    const tiles = terrainId === 'swamp' ? this.swampTiles : null;
    if (!tiles) return false;

    for (const tile of tiles) {
      const dx = tile.x + 0.5 - centerX;
      const dy = tile.y + 0.5 - centerY;
      if (dx * dx + dy * dy <= radiusSquared) return true;
    }
    return false;
  }

  _hasResourceNear(resourceType, centerX, centerY, radius) {
    const radiusSquared = radius * radius;

    for (const resource of this.resources) {
      if (resource.type !== resourceType) continue;
      if (resource.remaining <= 0) continue;

      const dx = resource.x + 0.5 - centerX;
      const dy = resource.y + 0.5 - centerY;
      if (dx * dx + dy * dy <= radiusSquared) return true;
    }
    return false;
  }

  _collectTerrainTiles(terrainIndex) {
    const tiles = [];
    if (terrainIndex === undefined) return tiles;

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.map.terrain[y * this.width + x] === terrainIndex) {
          tiles.push({ x, y });
        }
      }
    }
    return tiles;
  }

  _index(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return -1;
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return -1;
    return y * this.width + x;
  }
}

export default BuildingSystem;
