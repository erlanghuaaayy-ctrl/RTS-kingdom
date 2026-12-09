/**
 * Core: StorageSystem
 * Mengelola penyimpanan sumber daya per kerajaan (kastil + gudang).
 * Tidak bergantung pada DOM/canvas.
 *
 * Aturan (GDD Bagian 13):
 * - Total kapasitas gabungan 99.999 untuk seluruh jenis.
 * - Kastil 20% (dibulatkan ke bawah); 80% sisanya dibagi rata ke gudang.
 * - Sisa pembulatan pembagian gudang masuk ke gudang pertama.
 * - Stok awal ada di kastil.
 * - Setor: gudang terdekat dari pondok/asal; jika penuh ke gudang lain; kastil terakhir.
 * - Gudang hancur: seluruh isinya hilang (semua jenis).
 * - Pembayaran: kastil dulu, lalu gudang yang paling penuh.
 * - Kapasitas dihitung ulang saat gudang dibangun/hancur. Isi melebihi
 *   kapasitas baru TIDAK dibuang; setor baru ditolak sampai di bawah kapasitas
 *   (asumsi sementara).
 */

import { GameConfig } from '../config/gameConfig.js';

const RESOURCE_KEYS = Object.keys(GameConfig.initialResources || {
  wood: 0, food: 0, stone: 0, iron: 0, gold: 0
});

function emptyContents() {
  const contents = {};
  for (const key of RESOURCE_KEYS) contents[key] = 0;
  return contents;
}

function clampAmount(value) {
  const n = Math.floor(Number(value) || 0);
  return n > 0 ? n : 0;
}

function totalOf(contents) {
  let total = 0;
  for (const key of RESOURCE_KEYS) {
    const v = Number(contents[key]);
    if (Number.isFinite(v) && v > 0) total += v;
  }
  return total;
}

function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export class StorageSystem {
  constructor({ factions, buildingSystem, totalCapacity = GameConfig.totalStorageCapacity }) {
    this.buildingSystem = buildingSystem;
    this.totalCapacity = Math.max(0, Math.floor(Number(totalCapacity) || 0));
    this.resourceKeys = RESOURCE_KEYS;

    // factionId -> { storages: Map<buildingId, entry>, warehouseOrder: number[] }
    this.byFaction = new Map();

    for (const faction of (factions || [])) {
      this.byFaction.set(faction.id, {
        storages: new Map(),
        // Urutan gudang stabil (berdasarkan urutan pendaftaran) untuk sisa pembulatan.
        warehouseOrder: []
      });
    }
  }

  // -------------------------------------------------------------------------
  // Registrasi bangunan penyimpanan
  // -------------------------------------------------------------------------

  /**
   * Daftarkan kastil/gudang sebagai storage. initialContents opsional (untuk kastil awal).
   */
  registerBuilding(building, { initialContents = null } = {}) {
    if (!building || !this._isStorageBuilding(building.typeId)) return null;
    const factionState = this.byFaction.get(building.ownerId);
    if (!factionState) return null;

    const entry = {
      buildingId: building.id,
      typeId: building.typeId,
      capacity: 0,
      contents: emptyContents()
    };

    if (initialContents) {
      for (const key of this.resourceKeys) {
        entry.contents[key] = clampAmount(initialContents[key]);
      }
    }

    factionState.storages.set(building.id, entry);
    if (building.typeId === 'warehouse') {
      if (!factionState.warehouseOrder.includes(building.id)) {
        factionState.warehouseOrder.push(building.id);
      }
    }

    this.recalcCapacities(building.ownerId);
    this.syncFactionResources(building.ownerId);
    return entry;
  }

  /**
   * Hapus storage saat bangunan dihancurkan/hilang.
   * Gudang: isinya hilang. Kastil: juga dihapus dari registry (defensif).
   */
  onBuildingDestroyed(buildingId) {
    const building = this.buildingSystem?.getBuildingById(buildingId);
    // Jika bangunan sudah di-unlink, coba cari lewat semua storage.
    let ownerId = building?.ownerId || null;
    let typeId = building?.typeId || null;

    if (!ownerId || !typeId) {
      const found = this._findStorageOwner(buildingId);
      if (found) {
        ownerId = found.factionId;
        typeId = found.entry.typeId;
      }
    }

    if (!ownerId) return;
    const factionState = this.byFaction.get(ownerId);
    if (!factionState) return;

    const entry = factionState.storages.get(buildingId);
    if (!entry) return;

    // Hapus isi (gudang hancur -> isi hilang; kastil pun dibersihkan defensif).
    factionState.storages.delete(buildingId);
    factionState.warehouseOrder = factionState.warehouseOrder.filter((id) => id !== buildingId);

    this.recalcCapacities(ownerId);
    this.syncFactionResources(ownerId);
  }

  /**
   * Dipanggil saat bangunan baru selesai ditempatkan.
   */
  onBuildingAdded(building) {
    if (!building || !this._isStorageBuilding(building.typeId)) return;
    this.registerBuilding(building);
  }

  // -------------------------------------------------------------------------
  // Kapasitas
  // -------------------------------------------------------------------------

  recalcCapacities(factionId) {
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return;

    const castleCap = Math.floor(this.totalCapacity * 0.2);
    const warehousePool = this.totalCapacity - castleCap;

    // Tentukan gudang aktif (masih terdaftar) dengan urutan stabil.
    const warehouseIds = factionState.warehouseOrder.filter((id) => {
      const e = factionState.storages.get(id);
      return e && e.typeId === 'warehouse';
    });
    // Rapikan order jika ada id yatim.
    factionState.warehouseOrder = warehouseIds;

    const n = warehouseIds.length;
    const base = n > 0 ? Math.floor(warehousePool / n) : 0;
    const remainder = n > 0 ? (warehousePool - base * n) : 0;

    for (const [id, entry] of factionState.storages.entries()) {
      if (entry.typeId === 'castle') {
        entry.capacity = castleCap;
      } else if (entry.typeId === 'warehouse') {
        // Hanya gudang yang ada di order yang dapat jatah; fallback 0.
        const idx = warehouseIds.indexOf(id);
        if (idx === -1) {
          entry.capacity = 0;
        } else {
          // Sisa pembulatan masuk ke gudang pertama (urutan stabil).
          entry.capacity = base + (idx === 0 ? remainder : 0);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Query
  // -------------------------------------------------------------------------

  hasWarehouse(factionId) {
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return false;
    for (const entry of factionState.storages.values()) {
      if (entry.typeId === 'warehouse') return true;
    }
    return false;
  }

  getTotal(factionId, resourceKey = null) {
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return 0;
    if (resourceKey) {
      let sum = 0;
      for (const entry of factionState.storages.values()) {
        const v = Number(entry.contents[resourceKey]);
        if (Number.isFinite(v) && v > 0) sum += v;
      }
      return sum;
    }
    return this.getTotalAll(factionId);
  }

  getTotalAll(factionId) {
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return 0;
    let sum = 0;
    for (const entry of factionState.storages.values()) {
      sum += totalOf(entry.contents);
    }
    return sum;
  }

  getRemainingCapacity(factionId) {
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return 0;
    let cap = 0;
    let used = 0;
    for (const entry of factionState.storages.values()) {
      cap += Math.max(0, Number(entry.capacity) || 0);
      used += totalOf(entry.contents);
    }
    return Math.max(0, cap - used);
  }

  isFull(factionId) {
    return this.getRemainingCapacity(factionId) <= 0;
  }

  canAfford(factionId, cost) {
    if (!cost) return true;
    for (const [resource, amount] of Object.entries(cost)) {
      if (!amount) continue;
      if (this.getTotal(factionId, resource) < amount) return false;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Mutasi: setor & bayar
  // -------------------------------------------------------------------------

  /**
   * Setor sumber daya. Prioritas: gudang terdekat dari originBuildingId,
   * lalu gudang lain (terdekat berikutnya), lalu kastil terakhir.
   * Mendukung pemecahan jika storage pertama penuh sebagian.
   * Mengembalikan jumlah yang berhasil disetor.
   */
  deposit(factionId, resourceKey, amount, originBuildingId = null) {
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return 0;
    if (!this.resourceKeys.includes(resourceKey)) return 0;

    let remaining = clampAmount(amount);
    if (remaining <= 0) return 0;

    const targets = this._getDepositTargets(factionId, originBuildingId);
    let deposited = 0;

    for (const entry of targets) {
      if (remaining <= 0) break;
      const free = Math.max(0, (Number(entry.capacity) || 0) - totalOf(entry.contents));
      if (free <= 0) continue;
      const add = Math.min(remaining, free);
      entry.contents[resourceKey] = (Number(entry.contents[resourceKey]) || 0) + add;
      remaining -= add;
      deposited += add;
    }

    if (deposited > 0) this.syncFactionResources(factionId);
    return deposited;
  }

  /**
   * Bayar biaya: kastil dulu, lalu gudang yang paling penuh.
   * Semua resource dalam cost harus tersedia (cek canAfford dulu oleh pemanggil).
   */
  spend(factionId, cost) {
    if (!cost) return true;
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return false;

    // Pastikan cukup (aman).
    if (!this.canAfford(factionId, cost)) return false;

    for (const [resource, amountRaw] of Object.entries(cost)) {
      let remaining = clampAmount(amountRaw);
      if (remaining <= 0) continue;

      const targets = this._getSpendTargets(factionId);
      for (const entry of targets) {
        if (remaining <= 0) break;
        const available = Math.max(0, Number(entry.contents[resource]) || 0);
        if (available <= 0) continue;
        const take = Math.min(remaining, available);
        entry.contents[resource] = available - take;
        remaining -= take;
      }

      // Seharusnya tidak terjadi karena canAfford sudah true.
      if (remaining > 0) {
        // Defensif: kembalikan false, tapi sebagian mungkin sudah terambil.
        // Kasus ini tidak diharapkan; pemanggil harus cek canAfford.
        this.syncFactionResources(factionId);
        return false;
      }
    }

    this.syncFactionResources(factionId);
    return true;
  }

  // -------------------------------------------------------------------------
  // Sinkronisasi ke faction.resources (untuk UI / kode lama)
  // -------------------------------------------------------------------------

  syncFactionResources(factionId) {
    const faction = this.buildingSystem?.getFaction(factionId);
    if (!faction) return;
    if (!faction.resources) faction.resources = {};
    for (const key of this.resourceKeys) {
      faction.resources[key] = this.getTotal(factionId, key);
    }
  }

  syncAllFactions() {
    for (const factionId of this.byFaction.keys()) {
      this.syncFactionResources(factionId);
    }
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  _isStorageBuilding(typeId) {
    return typeId === 'castle' || typeId === 'warehouse';
  }

  _findStorageOwner(buildingId) {
    for (const [factionId, factionState] of this.byFaction.entries()) {
      const entry = factionState.storages.get(buildingId);
      if (entry) return { factionId, entry };
    }
    return null;
  }

  _getBuildingPos(buildingId) {
    const b = this.buildingSystem?.getBuildingById(buildingId);
    if (!b) return null;
    return { x: b.centerX ?? b.x, y: b.centerY ?? b.y };
  }

  _getDepositTargets(factionId, originBuildingId) {
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return [];

    const origin = originBuildingId ? this._getBuildingPos(originBuildingId) : null;
    const warehouses = [];
    const castles = [];

    for (const entry of factionState.storages.values()) {
      if (entry.typeId === 'warehouse') warehouses.push(entry);
      else if (entry.typeId === 'castle') castles.push(entry);
    }

    // Gudang terdekat dari asal; tie-break: urutan pendaftaran (stabil).
    const orderIndex = new Map(factionState.warehouseOrder.map((id, i) => [id, i]));
    warehouses.sort((a, b) => {
      if (origin) {
        const pa = this._getBuildingPos(a.buildingId);
        const pb = this._getBuildingPos(b.buildingId);
        const da = pa ? distSq(origin.x, origin.y, pa.x, pa.y) : Number.POSITIVE_INFINITY;
        const db = pb ? distSq(origin.x, origin.y, pb.x, pb.y) : Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
      }
      return (orderIndex.get(a.buildingId) ?? 0) - (orderIndex.get(b.buildingId) ?? 0);
    });

    // Kastil terakhir (biasanya hanya 1).
    return [...warehouses, ...castles];
  }

  _getSpendTargets(factionId) {
    const factionState = this.byFaction.get(factionId);
    if (!factionState) return [];

    const castles = [];
    const warehouses = [];
    for (const entry of factionState.storages.values()) {
      if (entry.typeId === 'castle') castles.push(entry);
      else if (entry.typeId === 'warehouse') warehouses.push(entry);
    }

    // Gudang paling penuh dulu (total isi terbesar). Tie-break: urutan stabil.
    const orderIndex = new Map(factionState.warehouseOrder.map((id, i) => [id, i]));
    warehouses.sort((a, b) => {
      const ta = totalOf(a.contents);
      const tb = totalOf(b.contents);
      if (tb !== ta) return tb - ta;
      return (orderIndex.get(a.buildingId) ?? 0) - (orderIndex.get(b.buildingId) ?? 0);
    });

    return [...castles, ...warehouses];
  }
}

export default StorageSystem;
