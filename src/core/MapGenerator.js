/**
 * Core: MapGenerator
 * Menghasilkan peta acak: medan, deposit sumber daya, kastil, dan warga awal.
 * Tidak bergantung pada DOM atau canvas.
 *
 * Catatan: seluruh angka pembentuk peta diambil dari
 * src/config/gameConfig.js (mapGeneration, terrainTypes, resourceTypes).
 */
import { GameConfig } from '../config/gameConfig.js';

const TERRAIN_INDEX = Object.fromEntries(
  GameConfig.terrainTypes.map((terrain, index) => [terrain.id, index])
);
const TERRAIN_WALKABLE = GameConfig.terrainTypes.map((terrain) => terrain.walkable);
const GRASS_INDEX = TERRAIN_INDEX.grass;
const FOREST_INDEX = TERRAIN_INDEX.forest;

/**
 * Membuat data peta baru.
 * @param {object} options
 * @param {number} options.width lebar peta dalam petak
 * @param {number} options.height tinggi peta dalam petak
 * @param {Array} options.factions daftar kerajaan (pemain + AI)
 * @param {number} [options.seed] seed opsional agar peta bisa diuji ulang
 */
export function generateGameMap({ width, height, factions, seed = randomSeed() }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 16 || height < 16) {
    throw new Error('Ukuran peta tidak valid untuk generator.');
  }
  if (!Array.isArray(factions) || factions.length === 0) {
    throw new Error('Generator peta membutuhkan minimal satu kerajaan.');
  }

  const rng = createRng(seed);
  const config = GameConfig.mapGeneration;

  const terrain = new Uint8Array(width * height);
  terrain.fill(GRASS_INDEX);
  paintTerrain(terrain, width, height, rng, config);

  const spawns = placeSpawns({ width, height, terrain, factions, rng, config });
  for (const spawn of spawns) {
    clearSpawnArea(terrain, width, height, spawn.castle, config.spawnClearRadiusTiles);
  }

  for (const spawn of spawns) {
    spawn.workers = placeWorkers({ width, height, terrain, spawn, rng, config });
  }

  const resources = placeResources({ width, height, terrain, spawns, rng, config });
  resources.sort((a, b) => (a.y - b.y) || (a.x - b.x));

  return {
    width,
    height,
    seed,
    tileSize: GameConfig.tileSize,
    terrain,
    resources,
    spawns
  };
}

export function getTerrainType(map, x, y) {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  return GameConfig.terrainTypes[map.terrain[y * map.width + x]] || null;
}

export function isWalkableAt(map, x, y) {
  const terrain = getTerrainType(map, x, y);
  return Boolean(terrain && terrain.walkable);
}

export function randomSeed() {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

// ---------------------------------------------------------------------------
// Medan
// ---------------------------------------------------------------------------

function paintTerrain(terrain, width, height, rng, config) {
  // Urutan lapisan membuat bebatuan/gunung menimpa hutan atau rawa di area yang sama.
  const layers = ['forest', 'swamp', 'mountain', 'rock_pile'];

  for (const terrainId of layers) {
    const terrainIndex = TERRAIN_INDEX[terrainId];
    const coverage = config.terrainCoverage[terrainId] || 0;
    const radiusRange = config.terrainBlobRadius[terrainId];
    if (coverage <= 0 || !radiusRange) continue;

    const averageRadius = (radiusRange.min + radiusRange.max) / 2;
    const averageBlobArea = Math.PI * averageRadius * averageRadius;
    const blobCount = Math.max(
      1,
      Math.round((width * height * coverage) / Math.max(1, averageBlobArea))
    );

    for (let i = 0; i < blobCount; i++) {
      const centerX = Math.floor(rng() * width);
      const centerY = Math.floor(rng() * height);
      const radius = radiusRange.min + rng() * (radiusRange.max - radiusRange.min);
      paintBlob(terrain, width, height, centerX, centerY, radius, terrainIndex, rng, config);
    }
  }
}

function paintBlob(
  terrain,
  width,
  height,
  centerX,
  centerY,
  radius,
  terrainIndex,
  rng,
  config
) {
  const radiusSquared = radius * radius;
  const reach = Math.ceil(radius);

  for (let dy = -reach; dy <= reach; dy++) {
    const y = centerY + dy;
    if (y < 0 || y >= height) continue;

    for (let dx = -reach; dx <= reach; dx++) {
      const x = centerX + dx;
      if (x < 0 || x >= width) continue;

      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared > radiusSquared) continue;

      // Tepi blob dibuat sedikit tidak rata agar tidak terlihat seperti lingkaran.
      if (
        distanceSquared > radiusSquared * config.terrainBlobEdgeStart &&
        rng() < config.terrainBlobEdgeHoleChance
      ) {
        continue;
      }

      terrain[y * width + x] = terrainIndex;
    }
  }
}

// ---------------------------------------------------------------------------
// Titik awal kerajaan
// ---------------------------------------------------------------------------

function placeSpawns({ width, height, terrain, factions, rng, config }) {
  const margin = config.spawnSafeMarginTiles;
  const castleSize = config.castleFootprintTiles;
  const minDimension = Math.min(width, height);
  const ringRadius = minDimension * config.spawnRingRadiusRatio;
  const minDistance = minDimension * config.minKingdomDistanceRatio;

  const spawns = [];

  for (let i = 0; i < factions.length; i++) {
    const faction = factions[i];
    const baseAngle = (i / factions.length) * Math.PI * 2;
    let bestCastle = null;
    let bestDistance = -1;

    for (let attempt = 0; attempt < config.spawnAttempts; attempt++) {
      const angle = baseAngle + (rng() - 0.5) * config.spawnAngleJitter;
      const radius = ringRadius * (1 + (rng() - 0.5) * 2 * config.spawnRingRadiusJitter);
      const centerX = Math.round(width / 2 + Math.cos(angle) * radius);
      const centerY = Math.round(height / 2 + Math.sin(angle) * radius);

      const castle = findCastleSpot({
        terrain,
        width,
        height,
        centerX,
        centerY,
        castleSize,
        margin,
        searchRadius: config.spawnSearchRadiusTiles
      });
      if (!castle) continue;

      const nearest = nearestSpawnDistance(castle, spawns);
      if (nearest >= minDistance) {
        bestCastle = castle;
        break;
      }
      if (nearest > bestDistance) {
        bestDistance = nearest;
        bestCastle = castle;
      }
    }

    if (!bestCastle) {
      bestCastle = findFallbackCastle({
        width,
        height,
        castleSize,
        margin,
        index: i,
        config
      });
    }

    spawns.push({
      factionId: faction.id,
      kingdomId: faction.kingdomId,
      kingdomName: faction.kingdomName,
      leaderName: faction.leaderName,
      color: faction.color,
      isPlayer: Boolean(faction.isPlayer),
      castle: bestCastle,
      workers: []
    });
  }

  return spawns;
}

function findCastleSpot({
  terrain,
  width,
  height,
  centerX,
  centerY,
  castleSize,
  margin,
  searchRadius
}) {
  for (let radius = 0; radius <= searchRadius; radius++) {
    const offsets = ringOffsets(radius);
    for (const [dx, dy] of offsets) {
      const candidateX = centerX + dx;
      const candidateY = centerY + dy;
      if (castleFits(terrain, width, height, candidateX, candidateY, castleSize, margin)) {
        return makeCastle(candidateX, candidateY, castleSize);
      }
    }
  }
  return null;
}

function findFallbackCastle({ width, height, castleSize, margin, index, config }) {
  // Jaring pengaman: tetap jaga posisi di dalam batas aman peta.
  const centers = config.fallbackSpawnCenters;
  const pair = centers[index % centers.length] || { x: 0.5, y: 0.5 };
  const half = Math.floor(castleSize / 2);
  const minCenter = margin + half;
  const maxX = width - margin - (castleSize - half) - 1;
  const maxY = height - margin - (castleSize - half) - 1;
  return makeCastle(
    clamp(Math.round(width * pair.x), minCenter, maxX),
    clamp(Math.round(height * pair.y), minCenter, maxY),
    castleSize
  );
}

function castleFits(terrain, width, height, centerX, centerY, castleSize, margin) {
  const left = centerX - Math.floor(castleSize / 2);
  const top = centerY - Math.floor(castleSize / 2);

  if (left < margin || top < margin) return false;
  if (left + castleSize > width - margin || top + castleSize > height - margin) return false;

  for (let y = top; y < top + castleSize; y++) {
    for (let x = left; x < left + castleSize; x++) {
      if (!TERRAIN_WALKABLE[terrain[y * width + x]]) return false;
    }
  }
  return true;
}

function makeCastle(centerX, centerY, castleSize) {
  const left = centerX - Math.floor(castleSize / 2);
  const top = centerY - Math.floor(castleSize / 2);
  return {
    x: left,
    y: top,
    width: castleSize,
    height: castleSize,
    centerX,
    centerY
  };
}

function nearestSpawnDistance(castle, spawns) {
  if (spawns.length === 0) return Infinity;
  let nearest = Infinity;
  for (const spawn of spawns) {
    const dx = spawn.castle.centerX - castle.centerX;
    const dy = spawn.castle.centerY - castle.centerY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < nearest) nearest = distance;
  }
  return nearest;
}

function clearSpawnArea(terrain, width, height, castle, clearRadius) {
  const radiusSquared = clearRadius * clearRadius;

  for (let dy = -clearRadius; dy <= clearRadius; dy++) {
    const y = castle.centerY + dy;
    if (y < 0 || y >= height) continue;

    for (let dx = -clearRadius; dx <= clearRadius; dx++) {
      const x = castle.centerX + dx;
      if (x < 0 || x >= width) continue;
      if (dx * dx + dy * dy > radiusSquared) continue;

      terrain[y * width + x] = GRASS_INDEX;
    }
  }
}

function placeWorkers({ width, height, terrain, spawn, rng, config }) {
  const workerCount = GameConfig.initialPopulation;
  const workers = [];
  const used = new Set();
  const castle = spawn.castle;

  for (let i = 0; i < workerCount; i++) {
    let chosen = null;

    for (
      let radius = config.workerSpawnMinRadiusTiles;
      radius <= config.spawnClearRadiusTiles + config.workerSpawnMaxRadiusExtraTiles && !chosen;
      radius++
    ) {
      const candidates = [];
      for (const [dx, dy] of ringOffsets(radius)) {
        const x = castle.centerX + dx;
        const y = castle.centerY + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        if (isInsideCastle(x, y, castle)) continue;
        if (!TERRAIN_WALKABLE[terrain[y * width + x]]) continue;
        if (used.has(`${x},${y}`)) continue;
        candidates.push({ x, y });
      }

      if (candidates.length > 0) {
        chosen = candidates[Math.floor(rng() * candidates.length)];
      }
    }

    if (!chosen) {
      // Jaring pengaman; area sekitar kastil sudah dibersihkan menjadi tanah biasa.
      chosen = {
        x: castle.centerX + config.workerFallbackOffsetTiles + i,
        y: castle.centerY + config.workerFallbackOffsetTiles
      };
    }

    used.add(`${chosen.x},${chosen.y}`);
    workers.push(chosen);
  }

  return workers;
}

function isInsideCastle(x, y, castle) {
  return (
    x >= castle.x &&
    x < castle.x + castle.width &&
    y >= castle.y &&
    y < castle.y + castle.height
  );
}

// ---------------------------------------------------------------------------
// Sumber daya alam
// ---------------------------------------------------------------------------

function placeResources({ width, height, terrain, spawns, rng, config }) {
  const edgeMargin = config.resourceEdgeMarginTiles;
  const spawnBlocked = new Uint8Array(width * height);
  const occupied = new Uint8Array(width * height);
  const resources = [];
  let resourceId = 0;

  for (const spawn of spawns) {
    const radius = config.spawnClearRadiusTiles + 1;
    const radiusSquared = radius * radius;
    const { centerX, centerY } = spawn.castle;

    for (let dy = -radius; dy <= radius; dy++) {
      const y = centerY + dy;
      if (y < 0 || y >= height) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const x = centerX + dx;
        if (x < 0 || x >= width) continue;
        if (dx * dx + dy * dy <= radiusSquared) {
          spawnBlocked[y * width + x] = 1;
        }
      }
    }
  }

  const addResource = (type, x, y) => {
    const definition = GameConfig.resourceTypes[type];
    const index = y * width + x;
    if (!definition || occupied[index]) return false;

    occupied[index] = 1;
    resources.push({
      id: `${type}-${++resourceId}`,
      type,
      resource: definition.resource,
      x,
      y,
      capacity: definition.capacity,
      remaining: definition.capacity,
      respawnSeconds: definition.respawnSeconds
    });
    return true;
  };

  // Pohon hanya muncul di area hutan.
  for (let y = edgeMargin; y < height - edgeMargin; y++) {
    for (let x = edgeMargin; x < width - edgeMargin; x++) {
      const index = y * width + x;
      if (terrain[index] !== FOREST_INDEX) continue;
      if (spawnBlocked[index]) continue;
      if (rng() >= config.treeChanceInForest) continue;
      addResource('tree', x, y);
    }
  }

  // Deposit batu, besi, dan emas tersebar di petak yang bisa dilewati.
  const areaScale = (width * height) / 10000;
  const oreTypes = ['stone', 'iron', 'gold'];

  for (const type of oreTypes) {
    const target = Math.max(
      1,
      Math.round(areaScale * (config.oreDepositsPer10000Tiles[type] || 0))
    );
    let placed = 0;
    let attempts = 0;
    const maxAttempts =
      target * config.resourcePlacementAttemptsPerDeposit +
      config.resourcePlacementAttemptsMin;

    while (placed < target && attempts < maxAttempts) {
      attempts++;
      const x = edgeMargin + Math.floor(rng() * (width - edgeMargin * 2));
      const y = edgeMargin + Math.floor(rng() * (height - edgeMargin * 2));
      const index = y * width + x;

      if (spawnBlocked[index] || occupied[index]) continue;
      if (!TERRAIN_WALKABLE[terrain[index]]) continue;
      // Hindari menumpuk deposit ore di petak hutan yang dipakai pohon.
      if (terrain[index] === FOREST_INDEX) continue;

      if (addResource(type, x, y)) placed++;
    }
  }

  return resources;
}

// ---------------------------------------------------------------------------
// Utilitas
// ---------------------------------------------------------------------------

function ringOffsets(radius) {
  if (radius === 0) return [[0, 0]];
  const offsets = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
      offsets.push([dx, dy]);
    }
  }
  return offsets;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function createRng(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
