/**
 * Core: CitizenProductionSystem
 * Produksi warga oleh kastil dengan antrean. Tidak bergantung pada DOM/canvas.
 *
 * Aturan (GDD Bagian 11):
 * - Kastil menghasilkan warga; barak tidak dipakai di sini.
 * - Biaya dibayar saat masuk antrean (kastil dulu, lalu gudang paling penuh).
 * - Antrean maksimal 5 dan diproses satu per satu.
 * - Warga yang masih antre dihitung dalam batas populasi.
 * - Warga baru muncul dekat titik kemunculan warga di kastil, lalu
 *   WorkerSystem yang sudah ada otomatis mencarikannya pekerjaan.
 *
 * Catatan: pembatalan antrean, refund, AI, dan pasukan tidak ditangani.
 * Jika kastil hilang atau batas populasi menurun, antrean berhenti diproses
 * sampai kondisi memungkinkan lagi (biaya tidak dikembalikan).
 */

import { GameConfig } from '../config/gameConfig.js';

const PRODUCTION_SECONDS = Math.max(
  0.1,
  Number(GameConfig.productionTimes?.citizen) || 10
);
const CITIZEN_COST = { ...(GameConfig.citizenCost || { food: 30 }) };
const MAX_QUEUE = Math.max(1, Math.floor(Number(GameConfig.citizenQueueMax) || 5));

const TERRAIN_WALKABLE = GameConfig.terrainTypes.map((terrain) =>
  Boolean(terrain.walkable)
);

const SPAWN_MIN_RADIUS = Math.max(
  1,
  Number(GameConfig.mapGeneration?.workerSpawnMinRadiusTiles) || 2
);
const SPAWN_MAX_RADIUS =
  SPAWN_MIN_RADIUS +
  Math.max(0, Number(GameConfig.mapGeneration?.workerSpawnMaxRadiusExtraTiles) || 2);

export class CitizenProductionSystem {
  /**
   * @param {Object} params
   * @param {Array} params.factions - Daftar faction (pemain + AI).
   * @param {import('./BuildingSystem.js').BuildingSystem} params.buildingSystem
   * @param {import('./WorkerSystem.js').WorkerSystem} params.workerSystem
   * @param {import('./StorageSystem.js').StorageSystem} [params.storageSystem]
   */
  constructor({ factions, buildingSystem, workerSystem, storageSystem = null }) {
    if (!Array.isArray(factions) || !buildingSystem || !workerSystem) {
      throw new Error(
        'CitizenProductionSystem membutuhkan factions, buildingSystem, dan workerSystem.'
      );
    }

    this.factions = factions;
    this.factionById = new Map(factions.map((faction) => [faction.id, faction]));
    this.buildingSystem = buildingSystem;
    this.workerSystem = workerSystem;
    this.storageSystem = storageSystem || buildingSystem.storageSystem || null;
    this.map = buildingSystem.map;

    // factionId -> { queue: Array<{ timeSeconds:number }>, elapsed: number }
    this.queues = new Map();
  }

  getQueue(factionId) {
    return this._getState(factionId).queue;
  }

  getQueueLength(factionId) {
    return this._getState(factionId).queue.length;
  }

  /** Progres warga yang sedang diproses (0..1). 0 jika antrean kosong. */
  getProgress(factionId) {
    const state = this._getState(factionId);
    if (state.queue.length === 0) return 0;
    return Math.min(1, Math.max(0, state.elapsed / PRODUCTION_SECONDS));
  }

  /**
   * Cek apakah warga bisa dipesan tanpa mengubah state.
   * @returns {{ok:boolean, reason:string|null}}
   */
  canEnqueue(factionId) {
    const faction = this.factionById.get(factionId);
    if (!faction) return { ok: false, reason: 'unknown_faction' };

    if (!this._getCastle(factionId)) {
      return { ok: false, reason: 'no_castle' };
    }

    const state = this._getState(factionId);
    if (state.queue.length >= MAX_QUEUE) {
      return { ok: false, reason: 'queue_full' };
    }

    const cap = Number(faction.populationCap);
    const limit = Number.isFinite(cap) ? cap : Infinity;
    const current = Math.max(0, Number(faction.population) || 0);
    if (current + state.queue.length >= limit) {
      return { ok: false, reason: 'population_cap' };
    }

    if (!this._canAfford(factionId, CITIZEN_COST)) {
      return { ok: false, reason: 'insufficient_food' };
    }

    return { ok: true, reason: null };
  }

  /**
   * Masukkan warga ke antrean dan bayar biayanya saat itu juga.
   * @returns {{ok:boolean, reason:string|null, queueLength?:number}}
   */
  enqueue(factionId) {
    const check = this.canEnqueue(factionId);
    if (!check.ok) return check;

    if (!this._spend(factionId, CITIZEN_COST)) {
      return { ok: false, reason: 'insufficient_food' };
    }

    const state = this._getState(factionId);
    state.queue.push({ timeSeconds: PRODUCTION_SECONDS });
    if (state.queue.length === 1) state.elapsed = 0;

    return { ok: true, reason: null, queueLength: state.queue.length };
  }

  /**
   * Update produksi; dipanggil setiap tick GameLoop dengan dt dalam detik.
   */
  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    for (const [factionId, state] of this.queues) {
      if (state.queue.length === 0) continue;

      const faction = this.factionById.get(factionId);
      if (!faction) continue;

      // Tanpa kastil, produksi berhenti (biaya tidak dikembalikan).
      const castle = this._getCastle(factionId);
      if (!castle) continue;

      if (state.elapsed < PRODUCTION_SECONDS) {
        state.elapsed = Math.min(PRODUCTION_SECONDS, state.elapsed + dt);
        if (state.elapsed < PRODUCTION_SECONDS) continue;
      }

      // Batas populasi bisa turun (mis. rumah hancur). Tunggu ruang kosong.
      const cap = Number(faction.populationCap);
      const limit = Number.isFinite(cap) ? cap : Infinity;
      const current = Math.max(0, Number(faction.population) || 0);
      if (current >= limit) continue;

      const spawn = this._findSpawnTile(castle);
      if (!spawn) continue;

      const worker = this.workerSystem.addWorker(
        factionId,
        spawn.x,
        spawn.y,
        spawn.x,
        spawn.y
      );
      if (!worker) continue;

      faction.population = current + 1;
      state.queue.shift();
      state.elapsed = 0;
    }
  }

  // -------------------------------------------------------------------------
  // Internal helper
  // -------------------------------------------------------------------------

  _getState(factionId) {
    let state = this.queues.get(factionId);
    if (!state) {
      state = { queue: [], elapsed: 0 };
      this.queues.set(factionId, state);
    }
    return state;
  }

  _getCastle(factionId) {
    for (const building of this.buildingSystem.buildings) {
      if (
        building.typeId === 'castle' &&
        building.ownerId === factionId &&
        !building.isRuin
      ) {
        return building;
      }
    }
    return null;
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
   * Petak walkable di sekitar kastil untuk kemunculan warga baru.
   * Memakai radius yang sama dengan penempatan warga awal.
   */
  _findSpawnTile(castle) {
    if (!this.map || !this.map.terrain) return null;

    const width = this.map.width;
    const height = this.map.height;
    const centerX = Math.round(castle.centerX ?? castle.anchorX ?? castle.x);
    const centerY = Math.round(castle.centerY ?? castle.anchorY ?? castle.y);

    for (let radius = SPAWN_MIN_RADIUS; radius <= SPAWN_MAX_RADIUS; radius++) {
      const candidates = [];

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

      if (candidates.length > 0) return candidates[0];
    }

    return null;
  }
}

export default CitizenProductionSystem;
