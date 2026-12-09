/**
 * Core: WorkerSystem
 * Mengelola warga (pekerja): penugasan otomatis ke bangunan, pergerakan,
 * dan status. Tidak bergantung pada DOM/canvas.
 *
 * Aturan (GDD Bagian 6, 10, 11):
 * - Warga menganggur otomatis mencari tempat kerja kosong milik kerajaannya:
 *   pondok sumber daya, pertanian, menara pengawas.
 * - Satu pekerja per bangunan, tanpa penugasan manual.
 * - Warga berjalan ke sana (8 arah, tidak teleport) memakai tick dari GameLoop.
 * - Hutan/rawa melambat; gunung/batu besar tidak bisa dilewati.
 * - Tidak menembus celah diagonal antar rintangan.
 * - Jika bangunan kerjanya hilang/hancur, ia berjalan kembali ke area
 *   kemunculan warga di dekat kastil dan menjadi menganggur.
 *
 * Catatan: pengumpulan sumber daya, gudang, produksi warga, AI, dan
 * pertempuran sengaja tidak ditangani di sini.
 */

import { GameConfig } from '../config/gameConfig.js';

export const WORKER_STATE = Object.freeze({
  IDLE: 'idle',
  MOVING_TO_JOB: 'moving_to_job',
  WORKING: 'working',
  RETURNING_TO_CASTLE: 'returning_to_castle'
});

export const JOB_BUILDING_TYPES = Object.freeze([
  'woodcutterHut',
  'stoneMinerHut',
  'goldMinerHut',
  'ironMinerHut',
  'farm',
  'watchtower'
]);

const JOB_BUILDING_TYPE_SET = new Set(JOB_BUILDING_TYPES);

const TERRAIN_WALKABLE = GameConfig.terrainTypes.map((terrain) => Boolean(terrain.walkable));
const TERRAIN_SPEED_MULTIPLIER = GameConfig.terrainTypes.map((terrain) =>
  Math.max(0, Number(terrain.speedMultiplier) || 0)
);

const DIRECTIONS_8 = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 1, dy: 1 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: -1, dy: -1 }
];

const DIAGONAL_COST = Math.SQRT2;
const ASSIGNMENT_RETRY_SECONDS = 1.0;
const RETURN_RETRY_SECONDS = 1.0;
const EPSILON = 1e-9;

const DEFAULT_WORKER_SPEED_TILES_PER_SECOND = 2.0;

function index(x, y, width) {
  return y * width + x;
}

function inBounds(x, y, width, height) {
  return x >= 0 && y >= 0 && x < width && y < height;
}

function isWalkable(terrain, x, y, width, height) {
  if (!inBounds(x, y, width, height)) return false;
  return TERRAIN_WALKABLE[terrain[index(x, y, width)]] === true;
}

function getSpeedMultiplier(terrain, x, y, width, height) {
  if (!inBounds(x, y, width, height)) return 0;
  return TERRAIN_SPEED_MULTIPLIER[terrain[index(x, y, width)]] || 0;
}

/**
 * Bisa melangkah satu petak (termasuk diagonal)?
 * Diagonal hanya boleh jika tidak menerobos celah antara dua rintangan.
 */
function canStep(terrain, fromX, fromY, toX, toY, width, height) {
  if (!isWalkable(terrain, toX, toY, width, height)) return false;

  const dx = toX - fromX;
  const dy = toY - fromY;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || (dx === 0 && dy === 0)) return false;

  if (dx !== 0 && dy !== 0) {
    const sideA = isWalkable(terrain, fromX + dx, fromY, width, height);
    const sideB = isWalkable(terrain, fromX, fromY + dy, width, height);
    // Kedua sisi tertutup berarti diagonal itu adalah celah sempit.
    if (!sideA && !sideB) return false;
  }

  return true;
}

function heuristic(x1, y1, x2, y2) {
  // Chebyshev: biaya minimum untuk 8 arah. Selalu admissible.
  return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2));
}

/**
 * A* grid 8 arah.
 * @returns {Array<{x:number,y:number}>|null} path tanpa petak awal, atau null.
 */
function findPath(terrain, width, height, startX, startY, goalX, goalY) {
  if (!inBounds(startX, startY, width, height) || !inBounds(goalX, goalY, width, height)) {
    return null;
  }
  if (startX === goalX && startY === goalY) return [];
  if (!isWalkable(terrain, goalX, goalY, width, height)) return null;

  const startKey = `${startX},${startY}`;
  const goalKey = `${goalX},${goalY}`;

  const nodes = new Map(); // key -> { x, y, g, f }
  const cameFrom = new Map(); // key -> parent key
  const open = new Map(); // key -> f
  const closed = new Set();

  nodes.set(startKey, { x: startX, y: startY, g: 0, f: heuristic(startX, startY, goalX, goalY) });
  open.set(startKey, nodes.get(startKey).f);

  const maxIterations = width * height * 4;
  let iterations = 0;

  while (open.size > 0 && iterations < maxIterations) {
    iterations++;

    let currentKey = null;
    let currentF = Infinity;
    for (const [key, f] of open) {
      if (f < currentF) {
        currentF = f;
        currentKey = key;
      }
    }

    if (currentKey === null) break;
    if (currentKey === goalKey) {
      const path = [];
      let key = goalKey;
      while (key !== startKey) {
        const node = nodes.get(key);
        if (!node) return null;
        path.push({ x: node.x, y: node.y });
        const parentKey = cameFrom.get(key);
        if (!parentKey) return null;
        key = parentKey;
      }
      path.reverse();
      return path;
    }

    open.delete(currentKey);
    closed.add(currentKey);

    const current = nodes.get(currentKey);

    for (const dir of DIRECTIONS_8) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (!canStep(terrain, current.x, current.y, nx, ny, width, height)) continue;

      const neighborKey = `${nx},${ny}`;
      if (closed.has(neighborKey)) continue;

      const terrainSpeed = getSpeedMultiplier(terrain, nx, ny, width, height);
      if (terrainSpeed <= 0) continue;

      const stepDistance = dir.dx !== 0 && dir.dy !== 0 ? DIAGONAL_COST : 1;
      const tentativeG = current.g + stepDistance / terrainSpeed;

      const existing = nodes.get(neighborKey);
      if (existing && tentativeG >= existing.g) continue;

      const h = heuristic(nx, ny, goalX, goalY);
      nodes.set(neighborKey, {
        x: nx,
        y: ny,
        g: tentativeG,
        f: tentativeG + h
      });
      cameFrom.set(neighborKey, currentKey);
      open.set(neighborKey, tentativeG + h);
    }
  }

  return null;
}

function distanceSquared(x1, y1, x2, y2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}

function createWorker(id, x, y, factionId, homeX, homeY) {
  const tileX = Math.round(x);
  const tileY = Math.round(y);

  return {
    id,
    factionId,
    // Petak tempat warga berada (integer).
    x: tileX,
    y: tileY,
    // Posisi visual halus untuk render (float, satuan petak).
    px: tileX,
    py: tileY,
    state: WORKER_STATE.IDLE,
    jobBuildingId: null,
    // Area kemunculan warga di dekat kastil asalnya.
    homeX: Math.round(homeX),
    homeY: Math.round(homeY),
    // Segmen gerak yang sedang ditempuh.
    targetX: null,
    targetY: null,
    moveDuration: 0,
    moveTimeRemaining: 0,
    // Rencana jalan petak demi petak.
    path: null,
    pathIndex: 0,
    // Jeda sebelum mencoba mencari kerja/kembali lagi.
    assignmentCooldown: 0,
    returnRetry: 0
  };
}

export class WorkerSystem {
  /**
   * @param {Object} params
   * @param {Object} params.map - Peta dari MapGenerator.
   * @param {import('./BuildingSystem.js').BuildingSystem} params.buildingSystem
   * @param {Array} params.factions - Daftar faction (pemain + AI).
   */
  constructor({ map, buildingSystem, factions }) {
    if (!map || !buildingSystem || !Array.isArray(factions)) {
      throw new Error('WorkerSystem membutuhkan map, buildingSystem, dan factions.');
    }

    this.map = map;
    this.buildingSystem = buildingSystem;
    this.factions = factions;
    this.factionById = new Map(factions.map((faction) => [faction.id, faction]));

    this.width = map.width;
    this.height = map.height;
    this.terrain = map.terrain;

    const speed = Number(GameConfig.worker?.speedTilesPerSecond);
    this.workerSpeed =
      Number.isFinite(speed) && speed > 0 ? speed : DEFAULT_WORKER_SPEED_TILES_PER_SECOND;

    this.workersByFaction = new Map();
    this.allWorkers = [];
    this.nextWorkerId = 1;

    this._initializeWorkers(map.spawns);
  }

  _initializeWorkers(spawns) {
    for (const spawn of spawns || []) {
      const factionId = spawn.factionId;
      if (!this.factionById.has(factionId)) continue;

      const workers = [];
      for (const pos of spawn.workers || []) {
        // Kembali ke titik kemunculan warga, yang sudah berada dekat kastil.
        const homeX = Number.isFinite(pos.homeX) ? pos.homeX : pos.x;
        const homeY = Number.isFinite(pos.homeY) ? pos.homeY : pos.y;
        const worker = createWorker(
          this.nextWorkerId++,
          pos.x,
          pos.y,
          factionId,
          homeX,
          homeY
        );
        workers.push(worker);
        this.allWorkers.push(worker);
      }
      this.workersByFaction.set(factionId, workers);
    }
  }

  getWorkers(factionId) {
    return this.workersByFaction.get(factionId) || [];
  }

  getWorkerById(workerId) {
    return this.allWorkers.find((worker) => worker.id === workerId) || null;
  }

  /**
   * Update utama; dipanggil setiap tick GameLoop dengan dt dalam detik.
   */
  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    for (const worker of this.allWorkers) {
      if (worker.assignmentCooldown > 0) {
        worker.assignmentCooldown = Math.max(0, worker.assignmentCooldown - dt);
      }
    }

    this._assignJobs();

    for (const worker of this.allWorkers) {
      this._updateWorker(worker, dt);
    }
  }

  // -------------------------------------------------------------------------
  // Penugasan kerja
  // -------------------------------------------------------------------------

  _assignJobs() {
    for (const faction of this.factions) {
      const workers = this.workersByFaction.get(faction.id) || [];
      if (workers.length === 0) continue;

      const idleWorkers = workers.filter(
        (worker) =>
          worker.state === WORKER_STATE.IDLE &&
          !worker.jobBuildingId &&
          worker.assignmentCooldown <= 0
      );
      if (idleWorkers.length === 0) continue;

      let availableJobs = this._findAvailableJobs(faction.id);
      if (availableJobs.length === 0) continue;

      for (const worker of idleWorkers) {
        if (availableJobs.length === 0) break;

        const found = this._findNearestReachableJob(worker, availableJobs);
        if (!found) {
          // Tetap menganggur; coba lagi nanti agar tidak pathfinding tiap tick.
          worker.assignmentCooldown = ASSIGNMENT_RETRY_SECONDS;
          continue;
        }

        const jobIndex = availableJobs.indexOf(found.job);
        if (jobIndex >= 0) availableJobs.splice(jobIndex, 1);

        this._assignWorkerToJob(worker, found.job, found.path);
      }

      availableJobs = null;
    }
  }

  _findAvailableJobs(factionId) {
    const jobs = [];

    for (const building of this.buildingSystem.buildings) {
      if (building.isRuin) continue;
      if (building.ownerId !== factionId) continue;
      if (!JOB_BUILDING_TYPE_SET.has(building.typeId)) continue;
      if (this._isJobTaken(building.id)) continue;
      jobs.push(building);
    }

    return jobs;
  }

  _isJobTaken(buildingId) {
    return this.allWorkers.some(
      (worker) =>
        worker.jobBuildingId === buildingId &&
        (worker.state === WORKER_STATE.MOVING_TO_JOB || worker.state === WORKER_STATE.WORKING)
    );
  }

  _findNearestReachableJob(worker, jobs) {
    const sorted = [...jobs].sort(
      (a, b) =>
        distanceSquared(worker.x, worker.y, a.anchorX ?? a.x, a.anchorY ?? a.y) -
        distanceSquared(worker.x, worker.y, b.anchorX ?? b.x, b.anchorY ?? b.y)
    );

    for (const job of sorted) {
      const target = this._getJobTargetTile(job);
      if (!target) continue;

      const path = findPath(
        this.terrain,
        this.width,
        this.height,
        worker.x,
        worker.y,
        target.x,
        target.y
      );

      if (path !== null) {
        return { job, path };
      }
    }

    return null;
  }

  /**
   * Petak tujuan warga. Pakai petak bangunan; jika tidak bisa dilewati,
   * cari petak walkable terdekat di sekitarnya.
   */
  _getJobTargetTile(building) {
    const anchorX = Math.round(building.anchorX ?? building.x);
    const anchorY = Math.round(building.anchorY ?? building.y);

    if (isWalkable(this.terrain, anchorX, anchorY, this.width, this.height)) {
      return { x: anchorX, y: anchorY };
    }

    for (let radius = 1; radius <= 3; radius++) {
      let best = null;
      let bestDist = Infinity;

      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;

          const x = anchorX + dx;
          const y = anchorY + dy;
          if (!isWalkable(this.terrain, x, y, this.width, this.height)) continue;

          const dist = dx * dx + dy * dy;
          if (dist < bestDist) {
            bestDist = dist;
            best = { x, y };
          }
        }
      }

      if (best) return best;
    }

    return null;
  }

  _assignWorkerToJob(worker, building, path) {
    worker.state = WORKER_STATE.MOVING_TO_JOB;
    worker.jobBuildingId = building.id;
    worker.assignmentCooldown = 0;
    worker.returnRetry = 0;
    worker.path = path;
    worker.pathIndex = 0;
    worker.targetX = null;
    worker.targetY = null;
    worker.moveDuration = 0;
    worker.moveTimeRemaining = 0;
    worker.px = worker.x;
    worker.py = worker.y;

    if (path.length === 0) {
      this._finishPath(worker);
    } else {
      this._beginNextSegment(worker);
    }
  }

  // -------------------------------------------------------------------------
  // Gerak
  // -------------------------------------------------------------------------

  _beginNextSegment(worker) {
    if (!worker.path || worker.pathIndex >= worker.path.length) {
      this._finishPath(worker);
      return;
    }

    const next = worker.path[worker.pathIndex];
    const dx = next.x - worker.x;
    const dy = next.y - worker.y;
    const isDiagonal = dx !== 0 && dy !== 0;
    const distance = isDiagonal ? DIAGONAL_COST : 1;

    const terrainSpeed = getSpeedMultiplier(this.terrain, next.x, next.y, this.width, this.height);
    const effectiveSpeed = this.workerSpeed * terrainSpeed;
    if (effectiveSpeed <= 0) {
      // Seharusnya tidak terjadi karena path hanya berisi petak walkable.
      worker.path = null;
      worker.pathIndex = 0;
      this._finishPath(worker);
      return;
    }

    worker.targetX = next.x;
    worker.targetY = next.y;
    worker.moveDuration = distance / effectiveSpeed;
    worker.moveTimeRemaining = worker.moveDuration;
    worker.px = worker.x;
    worker.py = worker.y;
  }

  _finishPath(worker) {
    if (worker.state === WORKER_STATE.MOVING_TO_JOB) {
      if (this._isBuildingUsableForWorker(worker, worker.jobBuildingId)) {
        worker.state = WORKER_STATE.WORKING;
        worker.path = null;
        worker.pathIndex = 0;
        worker.targetX = null;
        worker.targetY = null;
        worker.moveDuration = 0;
        worker.moveTimeRemaining = 0;
        worker.px = worker.x;
        worker.py = worker.y;
      } else {
        this._startReturningToCastle(worker);
      }
      return;
    }

    if (worker.state === WORKER_STATE.RETURNING_TO_CASTLE) {
      worker.state = WORKER_STATE.IDLE;
      worker.jobBuildingId = null;
      worker.path = null;
      worker.pathIndex = 0;
      worker.targetX = null;
      worker.targetY = null;
      worker.moveDuration = 0;
      worker.moveTimeRemaining = 0;
      worker.returnRetry = 0;
      worker.px = worker.x;
      worker.py = worker.y;
    }
  }

  _updateWorker(worker, dt) {
    if (worker.state === WORKER_STATE.MOVING_TO_JOB) {
      this._updateMovement(worker, dt);
      return;
    }

    if (worker.state === WORKER_STATE.RETURNING_TO_CASTLE) {
      if (!worker.path) {
        worker.returnRetry -= dt;
        if (worker.returnRetry <= 0) this._planReturnPath(worker);
        return;
      }
      this._updateMovement(worker, dt);
      return;
    }

    if (worker.state === WORKER_STATE.WORKING) {
      this._updateWorking(worker);
      return;
    }

    worker.px = worker.x;
    worker.py = worker.y;
  }

  _updateMovement(worker, dt) {
    let remainingDt = dt;
    let guard = 0;

    while (
      remainingDt > EPSILON &&
      guard++ < 1000 &&
      (worker.state === WORKER_STATE.MOVING_TO_JOB ||
        worker.state === WORKER_STATE.RETURNING_TO_CASTLE)
    ) {
      if (!worker.path || worker.pathIndex >= worker.path.length) {
        this._finishPath(worker);
        break;
      }

      if (worker.targetX === null || worker.targetY === null) {
        this._beginNextSegment(worker);
        if (
          worker.state !== WORKER_STATE.MOVING_TO_JOB &&
          worker.state !== WORKER_STATE.RETURNING_TO_CASTLE
        ) {
          break;
        }
        if (worker.targetX === null) break;
      }

      const step = Math.min(remainingDt, worker.moveTimeRemaining);
      worker.moveTimeRemaining -= step;
      remainingDt -= step;

      const progress =
        worker.moveDuration > 0
          ? 1 - Math.max(0, worker.moveTimeRemaining) / worker.moveDuration
          : 1;
      const clamped = Math.min(1, Math.max(0, progress));

      worker.px = worker.x + (worker.targetX - worker.x) * clamped;
      worker.py = worker.y + (worker.targetY - worker.y) * clamped;

      if (worker.moveTimeRemaining > EPSILON) continue;

      // Sampai di petak target.
      worker.x = worker.targetX;
      worker.y = worker.targetY;
      worker.px = worker.x;
      worker.py = worker.y;
      worker.pathIndex++;
      worker.targetX = null;
      worker.targetY = null;
      worker.moveDuration = 0;
      worker.moveTimeRemaining = 0;

      if (
        worker.state === WORKER_STATE.MOVING_TO_JOB &&
        !this._isBuildingUsableForWorker(worker, worker.jobBuildingId)
      ) {
        this._startReturningToCastle(worker);
        break;
      }

      if (worker.pathIndex >= worker.path.length) {
        this._finishPath(worker);
        break;
      }

      this._beginNextSegment(worker);
    }
  }

  _updateWorking(worker) {
    const building = this.buildingSystem.getBuildingById(worker.jobBuildingId);
    if (!building || building.isRuin || building.ownerId !== worker.factionId) {
      this._startReturningToCastle(worker);
      return;
    }

    // Tetap di petak bangunan selama bekerja (tanpa animasi khusus).
    worker.px = worker.x;
    worker.py = worker.y;
  }

  _isBuildingUsableForWorker(worker, buildingId) {
    if (!buildingId) return false;
    const building = this.buildingSystem.getBuildingById(buildingId);
    return Boolean(building && !building.isRuin && building.ownerId === worker.factionId);
  }

  // -------------------------------------------------------------------------
  // Kembali ke kastil
  // -------------------------------------------------------------------------

  _startReturningToCastle(worker) {
    worker.state = WORKER_STATE.RETURNING_TO_CASTLE;
    worker.jobBuildingId = null;
    worker.path = null;
    worker.pathIndex = 0;
    worker.targetX = null;
    worker.targetY = null;
    worker.moveDuration = 0;
    worker.moveTimeRemaining = 0;
    worker.returnRetry = 0;
    worker.px = worker.x;
    worker.py = worker.y;
    this._planReturnPath(worker);
  }

  _planReturnPath(worker) {
    const path = findPath(
      this.terrain,
      this.width,
      this.height,
      worker.x,
      worker.y,
      worker.homeX,
      worker.homeY
    );

    if (path === null) {
      // Tidak ada jalan (mis. terisolasi). Jangan teleport; coba lagi nanti.
      worker.returnRetry = RETURN_RETRY_SECONDS;
      return false;
    }

    worker.returnRetry = 0;
    worker.path = path;
    worker.pathIndex = 0;

    if (path.length === 0) {
      this._finishPath(worker);
      return true;
    }

    this._beginNextSegment(worker);
    return true;
  }

  // -------------------------------------------------------------------------
  // Callback & manajemen warga
  // -------------------------------------------------------------------------

  /**
   * Dipanggil BuildingSystem saat bangunan hancur/hilang.
   * Warga yang sedang menuju atau bekerja di sana langsung kembali ke kastil.
   */
  onBuildingDestroyed(buildingId) {
    for (const worker of this.allWorkers) {
      if (worker.jobBuildingId !== buildingId) continue;
      if (
        worker.state === WORKER_STATE.MOVING_TO_JOB ||
        worker.state === WORKER_STATE.WORKING
      ) {
        this._startReturningToCastle(worker);
      }
    }
  }

  /**
   * Tambah warga baru (nanti dipakai produksi kastil).
   */
  addWorker(factionId, x, y, homeX = x, homeY = y) {
    if (!this.factionById.has(factionId)) return null;

    const worker = createWorker(this.nextWorkerId++, x, y, factionId, homeX, homeY);
    const workers = this.workersByFaction.get(factionId) || [];
    workers.push(worker);
    this.workersByFaction.set(factionId, workers);
    this.allWorkers.push(worker);
    return worker;
  }

  removeWorker(workerId) {
    const index = this.allWorkers.findIndex((worker) => worker.id === workerId);
    if (index >= 0) this.allWorkers.splice(index, 1);

    for (const workers of this.workersByFaction.values()) {
      const workerIndex = workers.findIndex((worker) => worker.id === workerId);
      if (workerIndex >= 0) workers.splice(workerIndex, 1);
    }
  }
}

export default WorkerSystem;
