/**
 * Core: UnitProductionSystem
 * Produksi pasukan oleh barak dengan antrean per barak.
 * Tidak bergantung pada DOM/canvas.
 *
 * Aturan (GDD Bagian 14, nilai biaya/waktu sementara):
 * - Setiap barak punya antrean sendiri dan melatih satu unit per satu.
 * - Beberapa barak boleh melatih unit secara bersamaan.
 * - Biaya dibayar saat konfirmasi produksi (kastil dulu, lalu gudang
 *   paling penuh lewat StorageSystem.spend).
 * - Setiap unit menghabiskan 1 populasi; unit yang masih antre ikut
 *   dihitung saat mengecek batas populasi.
 * - Unit muncul di sekitar barak yang melatihnya, lalu diam di sana.
 * - Jika barak hancur, antrean dan progresnya hilang tanpa pengembalian
 *   biaya. Unit yang sudah selesai tidak ikut dihapus di sini.
 *
 * Catatan: seleksi, gerak pasukan, pertempuran, AI, dan animasi belum
 * ditangani. Statistik tempur (GDD Bagian 19) hanya disimpan di config.
 */

import { GameConfig } from '../config/gameConfig.js';

const BARRACK_RULES = Object.freeze({
  archerBarrack: { unitType: 'archer', costKey: 'archer', timeKey: 'archer' },
  swordsmanBarrack: { unitType: 'swordsman', costKey: 'swordsman', timeKey: 'swordsman' },
  cavalryBarrack: { unitType: 'cavalry', costKey: 'cavalry', timeKey: 'cavalry' },
  // Unit khusus mengikuti kerajaan pemilik barak.
  specialBarrack: { unitType: null, costKey: 'specialUnit', timeKey: 'specialUnit' }
});

const KINGDOMS_BY_ID = new Map(
  (GameConfig.kingdoms || []).map((kingdom) => [kingdom.id, kingdom])
);

const TERRAIN_WALKABLE = GameConfig.terrainTypes.map((terrain) =>
  Boolean(terrain.walkable)
);

// Radius petak di sekitar barak tempat unit baru muncul. Nilai sementara.
const SPAWN_MAX_RADIUS = 3;

export class UnitProductionSystem {
  /**
   * @param {Object} params
   * @param {Array} params.factions - Daftar faction (pemain + AI).
   * @param {import('./BuildingSystem.js').BuildingSystem} params.buildingSystem
   * @param {import('./StorageSystem.js').StorageSystem} [params.storageSystem]
   */
  constructor({ factions, buildingSystem, storageSystem = null }) {
    if (!Array.isArray(factions) || !buildingSystem) {
      throw new Error(
        'UnitProductionSystem membutuhkan factions dan buildingSystem.'
      );
    }

    this.factions = factions;
    this.factionById = new Map(factions.map((faction) => [faction.id, faction]));
    this.buildingSystem = buildingSystem;
    this.storageSystem = storageSystem || buildingSystem.storageSystem || null;
    this.map = buildingSystem.map;

    // buildingId -> { factionId, unitTypeId, cost, duration, remaining, elapsed }
    this.queues = new Map();

    // Pasukan yang sudah selesai dilatih (diam di sekitar barak asalnya).
    this.units = [];
    this.unitsByFaction = new Map();
    this.nextUnitId = 1;
  }

  /**
   * Info pelatihan untuk satu barak, atau null bila bukan barak.
   * Dipakai juga oleh UI untuk nama unit, biaya, dan waktu.
   */
  getTrainingInfo(factionId, buildingId) {
    const faction = this.factionById.get(factionId);
    const building = this.buildingSystem.getBuildingById(buildingId);
    if (!faction || !building) return null;
    return this._resolveTraining(faction, building);
  }

  getQueueLength(buildingId) {
    const entry = this.queues.get(buildingId);
    return entry ? entry.remaining : 0;
  }

  /** Progres unit yang sedang dilatih (0..1). 0 jika antrean kosong. */
  getProgress(buildingId) {
    const entry = this.queues.get(buildingId);
    if (!entry || entry.remaining <= 0 || entry.duration <= 0) return 0;
    return Math.min(1, Math.max(0, entry.elapsed / entry.duration));
  }

  /** Jumlah unit yang belum selesai (termasuk yang sedang dilatih). */
  getPendingCount(factionId) {
    let total = 0;
    for (const entry of this.queues.values()) {
      if (entry.factionId === factionId) total += entry.remaining;
    }
    return total;
  }

  getUnits(factionId) {
    return this.unitsByFaction.get(factionId) || [];
  }

  getAllUnits() {
    return this.units;
  }

  getUnitById(unitId) {
    return this.units.find((unit) => unit.id === unitId) || null;
  }

  /**
   * Cek apakah sejumlah unit bisa dipesan tanpa mengubah state.
   * @returns {{ok:boolean, reason:string|null, training?:Object}}
   */
  canEnqueue(factionId, buildingId, count = 1) {
    const amount = Math.floor(Number(count));
    if (!Number.isFinite(amount) || amount < 1) {
      return { ok: false, reason: 'invalid_count' };
    }

    const faction = this.factionById.get(factionId);
    if (!faction) return { ok: false, reason: 'unknown_faction' };

    const building = this.buildingSystem.getBuildingById(buildingId);
    if (!building || building.isRuin) return { ok: false, reason: 'not_found' };
    if (building.ownerId !== factionId) return { ok: false, reason: 'not_owner' };

    const training = this._resolveTraining(faction, building);
    if (!training) return { ok: false, reason: 'unknown_unit' };

    const cap = Number(faction.populationCap);
    const limit = Number.isFinite(cap) ? cap : Infinity;
    const current = Math.max(0, Number(faction.population) || 0);
    const pending = this.getPendingCount(factionId);
    if (current + pending + amount > limit) {
      return { ok: false, reason: 'population_cap', training };
    }

    const totalCost = scaleCost(training.cost, amount);
    if (!this._canAfford(factionId, totalCost)) {
      return { ok: false, reason: 'insufficient_resources', training };
    }

    return {
      ok: true,
      reason: null,
      training,
      count: amount,
      totalCost
    };
  }

  /**
   * Masukkan unit ke antrean barak dan bayar biayanya saat itu juga.
   * @returns {{ok:boolean, reason:string|null, queueLength?:number}}
   */
  enqueue(factionId, buildingId, count = 1) {
    const check = this.canEnqueue(factionId, buildingId, count);
    if (!check.ok) return check;

    if (!this._spend(factionId, check.totalCost)) {
      return { ok: false, reason: 'insufficient_resources' };
    }

    let entry = this.queues.get(buildingId);
    if (!entry) {
      entry = {
        factionId,
        unitTypeId: check.training.unitTypeId,
        cost: check.training.cost,
        duration: check.training.duration,
        remaining: 0,
        elapsed: 0
      };
      this.queues.set(buildingId, entry);
    }

    entry.remaining += check.count;
    return { ok: true, reason: null, queueLength: entry.remaining };
  }

  /**
   * Update produksi; dipanggil setiap tick GameLoop dengan dt dalam detik.
   * Tiap barak memproses paling banyak satu unit per tick.
   */
  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    for (const [buildingId, entry] of this.queues) {
      const building = this.buildingSystem.getBuildingById(buildingId);
      if (
        !building ||
        building.isRuin ||
        building.ownerId !== entry.factionId
      ) {
        // Barak hilang/hancur: antrean dan progres dibuang tanpa refund.
        this.queues.delete(buildingId);
        continue;
      }

      if (entry.remaining <= 0) {
        this.queues.delete(buildingId);
        continue;
      }

      if (entry.elapsed < entry.duration) {
        entry.elapsed = Math.min(entry.duration, entry.elapsed + dt);
        if (entry.elapsed < entry.duration) continue;
      }

      const faction = this.factionById.get(entry.factionId);
      if (!faction) continue;

      // Batas populasi bisa turun (mis. rumah hancur). Tunggu ruang kosong.
      const cap = Number(faction.populationCap);
      const limit = Number.isFinite(cap) ? cap : Infinity;
      const current = Math.max(0, Number(faction.population) || 0);
      if (current >= limit) continue;

      const spawn = this._findSpawnPosition(building);
      if (!spawn) continue;

      // HP unit dari gameConfig (GDD Bagian 19 usulan pengujian).
      const unitStats = GameConfig.unitStats?.[entry.unitTypeId] || {};
      const maxHp = Number.isFinite(unitStats.hp) ? unitStats.hp : 100;

      const unit = {
        id: this.nextUnitId++,
        factionId: entry.factionId,
        unitTypeId: entry.unitTypeId,
        barrackId: buildingId,
        x: spawn.x,
        y: spawn.y,
        px: spawn.px,
        py: spawn.py,
        // Titik jaga awal = area sekitar barak asal (GDD Bagian 15).
        guardX: spawn.x,
        guardY: spawn.y,
        guardPx: spawn.px,
        guardPy: spawn.py,
        // Perintah/gerak (diatur TroopCommandSystem).
        command: 'idle', // 'idle' | 'move' | 'attack' | 'return'
        target: null, // { kind: 'unit'|'building', id }
        path: null,
        pathIndex: 0,
        moveTargetX: null,
        moveTargetY: null,
        // Pertempuran: HP dan cooldown serangan.
        hp: maxHp,
        maxHp: maxHp,
        attackCooldown: 0
      };
      this.units.push(unit);
      const units = this.unitsByFaction.get(entry.factionId) || [];
      units.push(unit);
      this.unitsByFaction.set(entry.factionId, units);

      faction.population = current + 1;
      entry.remaining -= 1;

      if (entry.remaining <= 0) {
        this.queues.delete(buildingId);
      } else {
        // Sisa waktu diteruskan ke unit berikutnya di barak yang sama.
        entry.elapsed = Math.max(0, entry.elapsed - entry.duration);
      }
    }
  }

  /**
   * Dipanggil saat barak hancur. Antrean dan progres hilang tanpa refund.
   * Unit yang sudah selesai tidak dihapus (belum ada aturan kematian unit).
   */
  onBuildingDestroyed(buildingId) {
    this.queues.delete(buildingId);
  }

  /**
   * Hapus unit yang mati (dipanggil CombatSystem).
   */
  removeUnit(unitId) {
    const index = this.units.findIndex((u) => u.id === unitId);
    if (index >= 0) {
      const unit = this.units[index];
      this.units.splice(index, 1);
      const factionUnits = this.unitsByFaction.get(unit.factionId);
      if (factionUnits) {
        const fi = factionUnits.findIndex((u) => u.id === unitId);
        if (fi >= 0) factionUnits.splice(fi, 1);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Internal helper
  // -------------------------------------------------------------------------

  _resolveTraining(faction, building) {
    const rule = BARRACK_RULES[building.typeId];
    if (!rule) return null;

    let unitTypeId = rule.unitType;
    if (!unitTypeId) {
      const kingdom = KINGDOMS_BY_ID.get(faction.kingdomId);
      unitTypeId = kingdom?.specialUnit || null;
    }
    if (!unitTypeId) return null;

    const rawCost = GameConfig.unitCosts?.[rule.costKey] || {};
    const cost = {};
    for (const [resource, amount] of Object.entries(rawCost)) {
      const need = Math.max(0, Math.floor(Number(amount) || 0));
      if (need > 0) cost[resource] = need;
    }

    const seconds = Number(GameConfig.productionTimes?.[rule.timeKey]);
    const duration = Number.isFinite(seconds) && seconds > 0 ? seconds : 1;

    return { unitTypeId, cost, duration };
  }

  _canAfford(factionId, cost) {
    if (this.storageSystem) return this.storageSystem.canAfford(factionId, cost);

    const faction = this.factionById.get(factionId);
    if (!faction || !faction.resources) return false;
    for (const [resource, amount] of Object.entries(cost || {})) {
      const need = Math.max(0, Number(amount) || 0);
      if (need <= 0) continue;
      if ((Number(faction.resources[resource]) || 0) < need) return false;
    }
    return true;
  }

  _spend(factionId, cost) {
    if (this.storageSystem) return this.storageSystem.spend(factionId, cost);

    const faction = this.factionById.get(factionId);
    if (!faction || !faction.resources) return false;
    if (!this._canAfford(factionId, cost)) return false;

    for (const [resource, amount] of Object.entries(cost || {})) {
      const need = Math.max(0, Number(amount) || 0);
      if (need <= 0) continue;
      faction.resources[resource] = (Number(faction.resources[resource]) || 0) - need;
    }
    return true;
  }

  /**
   * Petak walkable di sekitar barak, dengan sebaran visual kecil agar unit
   * tidak menumpuk tepat di satu titik.
   */
  _findSpawnPosition(building) {
    if (!this.map || !this.map.terrain) return null;

    const width = this.map.width;
    const height = this.map.height;
    const centerX = Math.floor(building.centerX ?? building.anchorX ?? building.x);
    const centerY = Math.floor(building.centerY ?? building.anchorY ?? building.y);

    const candidates = [];
    for (let radius = 1; radius <= SPAWN_MAX_RADIUS; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;

          const x = centerX + dx;
          const y = centerY + dy;
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          if (TERRAIN_WALKABLE[this.map.terrain[y * width + x]] !== true) continue;
          if (this.buildingSystem.getBuildingAtTile(x, y)) continue;

          candidates.push({ x, y });
        }
      }
      if (candidates.length > 0) break;
    }

    if (candidates.length === 0) return null;

    const produced = this.units.filter(
      (unit) => unit.barrackId === building.id
    ).length;
    const tile = candidates[produced % candidates.length];
    const angle = produced * 2.399963229728653; // sudut emas agar menyebar
    const offset = 0.16 + (produced % 4) * 0.05;

    return {
      x: tile.x,
      y: tile.y,
      px: tile.x + 0.5 + Math.cos(angle) * offset,
      py: tile.y + 0.5 + Math.sin(angle) * offset
    };
  }
}

function scaleCost(cost, count) {
  const result = {};
  for (const [resource, amount] of Object.entries(cost || {})) {
    const need = Math.max(0, Math.floor(Number(amount) || 0));
    if (need > 0) result[resource] = need * count;
  }
  return result;
}

export default UnitProductionSystem;
