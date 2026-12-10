/**
 * Core: TroopCommandSystem
 * Perintah dan pergerakan pasukan pemain/umum.
 * Tidak bergantung pada DOM/canvas.
 *
 * Aturan (GDD Bagian 15-16, 19):
 * - Dua perintah: Serang target, atau Pindah ke petak kosong yang bisa dilalui.
 * - Pindah: tiap pasukan mendapat petak tujuan berbeda di sekitar titik ketuk.
 *   Posisi tujuan menjadi titik jaga baru pasukan.
 * - Serang: unit jarak dekat mengelilingi target; pemanah berhenti di jarak tembak
 *   dengan petak berbeda (tidak berdempetan).
 * - Pasukan baru memakai area sekitar barak sebagai titik jaga (di-set saat spawn).
 * - Setelah target hancur/tidak ada, pasukan kembali ke titik jaga terakhir lalu diam.
 * - Pencarian jalur 8 arah, hutan/rawa melambat, gunung/batu besar tidak bisa dilewati.
 * - Pencarian jalur dibatasi per tick untuk banyak unit.
 * - Pasukan diam yang berdempetan digeser halus ke petak kosong terdekat.
 *
 * Tidak menangani: damage, HP, kematian, deteksi musuh otomatis, AI, pertahanan bangunan.
 */

import { GameConfig } from '../config/gameConfig.js';
import { findPath, isWalkable } from './WorkerSystem.js';

const BASE_SPEED_TILES_PER_SECOND = 2.0; // sementara, sebanding dengan kecepatan warga
const PATHFINDS_PER_TICK = 4; // batas agar ringan di HP
const ARRIVE_EPSILON = 0.08;

const DEFAULT_MAX_UNITS_PER_TILE = 1;
const DEFAULT_GOAL_SEARCH_RADIUS = 12;
const DEFAULT_RANGED_STANDOFF_MIN_RATIO = 0.55;
const DEFAULT_RANGED_STANDOFF_MAX_RATIO = 0.95;
const DEFAULT_IDLE_SEPARATION_RADIUS = 4;
const RANGED_RANGE_THRESHOLD = 1.5;

function tileCenter(tileX, tileY) {
  return { px: tileX + 0.5, py: tileY + 0.5 };
}

function tileKey(tileX, tileY) {
  return `${tileX},${tileY}`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function configNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function unitStats(unitTypeId) {
  return GameConfig.unitStats?.[unitTypeId] || null;
}

function unitRange(unitTypeId) {
  const range = Number(unitStats(unitTypeId)?.range);
  return Number.isFinite(range) && range > 0 ? range : 1.2;
}

function unitSpeed(unitTypeId) {
  const mult = Number(unitStats(unitTypeId)?.speed);
  const safeMult = Number.isFinite(mult) && mult > 0 ? mult : 1.0;
  return BASE_SPEED_TILES_PER_SECOND * safeMult;
}

function distancePxPy(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.hypot(dx, dy);
}

export class TroopCommandSystem {
  constructor({ map, buildingSystem, unitProductionSystem }) {
    if (!map || !buildingSystem || !unitProductionSystem) {
      throw new Error('TroopCommandSystem membutuhkan map, buildingSystem, dan unitProductionSystem.');
    }
    this.map = map;
    this.buildingSystem = buildingSystem;
    this.unitProductionSystem = unitProductionSystem;

    // Nilai sementara untuk pengujian, lihat GameConfig.troopMovement.
    const movement = GameConfig.troopMovement || {};
    this.maxUnitsPerTile = Math.max(
      1,
      Math.floor(configNumber(movement.maxUnitsPerTile, DEFAULT_MAX_UNITS_PER_TILE))
    );
    this.goalSearchRadiusTiles = Math.max(
      1,
      Math.floor(configNumber(movement.goalSearchRadiusTiles, DEFAULT_GOAL_SEARCH_RADIUS))
    );
    this.rangedStandoffMinRatio = clamp(
      configNumber(movement.rangedStandoffMinRatio, DEFAULT_RANGED_STANDOFF_MIN_RATIO),
      0,
      1
    );
    this.rangedStandoffMaxRatio = clamp(
      configNumber(movement.rangedStandoffMaxRatio, DEFAULT_RANGED_STANDOFF_MAX_RATIO),
      this.rangedStandoffMinRatio,
      1
    );
    this.idleSeparationRadiusTiles = Math.max(
      1,
      Math.floor(configNumber(movement.idleSeparationRadiusTiles, DEFAULT_IDLE_SEPARATION_RADIUS))
    );
  }

  getUnitById(unitId) {
    return this.unitProductionSystem.getUnitById(unitId);
  }

  getAllUnits() {
    return this.unitProductionSystem.getAllUnits();
  }

  getUnitsByFaction(factionId) {
    return this.unitProductionSystem.getUnits(factionId);
  }

  /**
   * Perintah pindah ke petak tanah kosong yang bisa dilalui.
   * Tiap pasukan mendapat petak tujuan berbeda di sekitar titik ketuk.
   * Posisi tujuan menjadi titik jaga baru pasukan.
   */
  commandMove(unitIds, tileX, tileY) {
    if (!Array.isArray(unitIds) || unitIds.length === 0) {
      return { ok: false, reason: 'no_units' };
    }

    // Kumpulkan unit valid tanpa duplikat.
    const commanded = [];
    const commandedIds = new Set();
    for (const id of unitIds) {
      if (commandedIds.has(id)) continue;
      const unit = this.getUnitById(id);
      if (!unit) continue;
      commandedIds.add(id);
      commanded.push(unit);
    }
    if (commanded.length === 0) return { ok: false, reason: 'no_units' };

    if (!this._isTilePassable(tileX, tileY)) {
      return { ok: false, reason: 'not_passable' };
    }

    // Cek terjangkau sekali saja (bukan per kandidat petak) agar tetap ringan.
    const targetCenter = tileCenter(tileX, tileY);
    const anyCanReach = commanded.some((unit) => {
      const startX = clamp(Math.floor(unit.px), 0, this.map.width - 1);
      const startY = clamp(Math.floor(unit.py), 0, this.map.height - 1);
      if (startX === tileX && startY === tileY) return true;
      return (
        findPath(this.map.terrain, this.map.width, this.map.height, startX, startY, tileX, tileY) !== null
      );
    });
    if (!anyCanReach) return { ok: false, reason: 'not_reachable' };

    // Unit yang paling dekat titik ketuk memilih petak terdekat lebih dulu.
    commanded.sort(
      (a, b) =>
        distancePxPy(a.px, a.py, targetCenter.px, targetCenter.py) -
        distancePxPy(b.px, b.py, targetCenter.px, targetCenter.py)
    );

    // Petak yang ditempati unit lain (bukan yang sedang diperintah) tetap terpakai.
    const occupancy = new Map();
    for (const unit of this.getAllUnits()) {
      if (!unit || commandedIds.has(unit.id)) continue;
      this._incrementOccupancy(occupancy, Math.floor(unit.px), Math.floor(unit.py));
    }

    const reserved = new Map(); // tujuan baru pada perintah ini
    let anyReachable = false;

    for (const unit of commanded) {
      const startX = clamp(Math.floor(unit.px), 0, this.map.width - 1);
      const startY = clamp(Math.floor(unit.py), 0, this.map.height - 1);
      const dest = this._findFreeTileAround(
        targetCenter.px,
        targetCenter.py,
        occupancy,
        reserved,
        this.goalSearchRadiusTiles
      );
      if (!dest) continue;

      anyReachable = true;

      if (startX === dest.x && startY === dest.y) {
        // Sudah di tujuan: jadikan titik jaga dan diam.
        this._setGuard(unit, dest.x, dest.y);
        unit.command = 'idle';
        unit.target = null;
        unit.moveTargetX = null;
        unit.moveTargetY = null;
        unit.path = null;
        unit.pathIndex = 0;
        unit._pathGoalKey = null;
        unit._pathRequested = false;
        this._clearAttackGoal(unit);
        unit._attackTargetKey = null;
        this._snapToTileCenter(unit, dest.x, dest.y);
        this._incrementOccupancy(reserved, dest.x, dest.y);
        continue;
      }

      this._setGuard(unit, dest.x, dest.y);
      unit.command = 'move';
      unit.target = null;
      unit.moveTargetX = dest.x;
      unit.moveTargetY = dest.y;
      // Jalur dicari bertahap di update() agar banyak unit tetap ringan.
      unit.path = null;
      unit.pathIndex = 0;
      unit._pathGoalKey = null;
      unit._pathRequested = false;
      this._clearAttackGoal(unit);
      unit._attackTargetKey = null;
      this._incrementOccupancy(reserved, dest.x, dest.y);
    }

    if (!anyReachable) return { ok: false, reason: 'not_reachable' };
    return { ok: true, reason: null };
  }

  /**
   * Perintah serang target musuh (unit atau bangunan).
   * target: { kind: 'unit'|'building', id }
   */
  commandAttack(unitIds, target, attackerFactionId) {
    if (!Array.isArray(unitIds) || unitIds.length === 0) {
      return { ok: false, reason: 'no_units' };
    }
    const resolved = this._resolveTarget(target);
    if (!resolved) return { ok: false, reason: 'target_missing' };
    if (attackerFactionId && resolved.factionId === attackerFactionId) {
      return { ok: false, reason: 'not_enemy' };
    }

    let any = false;
    for (const id of unitIds) {
      const unit = this.getUnitById(id);
      if (!unit) continue;
      if (attackerFactionId && unit.factionId !== attackerFactionId) continue;
      unit.command = 'attack';
      unit.target = { kind: target.kind, id: target.id };
      unit.moveTargetX = null;
      unit.moveTargetY = null;
      unit.path = null;
      unit.pathIndex = 0;
      unit._pathGoalKey = null;
      unit._pathRequested = false;
      this._clearAttackGoal(unit);
      unit._attackTargetKey = null;
      any = true;
    }

    return any ? { ok: true, reason: null } : { ok: false, reason: 'no_units' };
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    const units = this.getAllUnits();

    // Okupansi petak dihitung sekali per tick, lalu diperbarui saat tujuan baru dipilih.
    // Tidak memindai seluruh peta.
    const occupancy = this._buildOccupancy(units);
    this._separateIdleUnits(units, occupancy);

    let pathfindBudget = PATHFINDS_PER_TICK;

    for (const unit of units) {
      if (!unit) continue;

      if (unit.command === 'idle') {
        continue;
      }

      if (unit.command === 'attack') {
        const targetInfo = this._resolveTarget(unit.target);
        if (!targetInfo) {
          // Target hilang/hancur -> kembali ke titik jaga terakhir.
          this._beginReturn(unit);
          // lanjut proses return di iterasi ini
        } else {
          // Petak pendekatan hanya dihitung sekali per posisi target agar tidak
          // bolak-balik memilih petak setiap tick.
          const targetTileKey = tileKey(targetInfo.tileX, targetInfo.tileY);
          if (unit._attackTargetKey !== targetTileKey) {
            unit._attackTargetKey = targetTileKey;
            this._clearAttackGoal(unit);
          }

          if (!Number.isInteger(unit._attackGoalX) || !Number.isInteger(unit._attackGoalY)) {
            const goalTile = this._findApproachTile(unit, targetInfo, occupancy);
            if (!goalTile) {
              // Tidak bisa tentukan tujuan -> kembali ke titik jaga.
              this._beginReturn(unit);
            } else {
              unit._attackGoalX = goalTile.x;
              unit._attackGoalY = goalTile.y;
              unit._attackArrived = false;
              unit.path = null;
              unit.pathIndex = 0;
              unit._pathGoalKey = null;
              unit._pathRequested = false;
              this._incrementOccupancy(occupancy, goalTile.x, goalTile.y);
            }
          }

          if (unit.command === 'attack' && Number.isInteger(unit._attackGoalX)) {
            const goalX = unit._attackGoalX;
            const goalY = unit._attackGoalY;
            const atGoal = this._isAtTileCenter(unit, goalX, goalY);

            if (atGoal && this._isInRange(unit, targetInfo)) {
              // Sudah di petak pendekatan sendiri (berbeda per unit): berhenti.
              this._snapToTileCenter(unit, goalX, goalY);
              unit.path = null;
              unit.pathIndex = 0;
              unit._pathRequested = false;
              unit._attackArrived = true;
              continue;
            }

            if (atGoal && unit._attackArrived) {
              // Petak pendekatan sudah tercapai tetapi target di luar jangkauan
              // (mis. semua petak ideal penuh): tunggu di petak berbeda ini.
              continue;
            }

            const goalKey = tileKey(goalX, goalY);
            const needPath = !unit.path || unit._pathGoalKey !== goalKey;
            if (needPath && pathfindBudget > 0) {
              pathfindBudget--;
              unit.path = this._findPathTo(unit, goalX, goalY);
              unit.pathIndex = 0;
              unit._pathGoalKey = goalKey;
              unit._pathRequested = true;
            } else if (needPath) {
              // Budget habis, coba tick berikutnya.
              continue;
            }

            if (unit.path) {
              this._followPath(unit, dt);
              if (!unit.path) {
                unit._attackArrived = true;
                unit._pathRequested = false;
              }
            } else if (unit._pathRequested) {
              // Tidak ada jalur -> kembali ke titik jaga.
              this._beginReturn(unit);
            }
          }
        }
      }

      if (unit.command === 'move') {
        const tx = unit.moveTargetX;
        const ty = unit.moveTargetY;
        if (!Number.isInteger(tx) || !Number.isInteger(ty)) {
          unit.command = 'idle';
          continue;
        }
        const needPath = !unit.path || unit._pathGoalKey !== tileKey(tx, ty);
        if (needPath && pathfindBudget > 0) {
          pathfindBudget--;
          unit.path = this._findPathTo(unit, tx, ty);
          unit.pathIndex = 0;
          unit._pathGoalKey = tileKey(tx, ty);
          unit._pathRequested = true;
        } else if (needPath) {
          continue;
        }

        if (unit.path) {
          this._followPath(unit, dt);
          if (this._isAtTileCenter(unit, tx, ty)) {
            this._snapToTileCenter(unit, tx, ty);
            unit.command = 'idle';
            unit.path = null;
            unit.pathIndex = 0;
            unit.moveTargetX = null;
            unit.moveTargetY = null;
            this._clearAttackGoal(unit);
          }
        } else if (unit._pathRequested) {
          // Tujuan tidak terjangkau: batal perintah pindah, tetap di posisi sekarang.
          // Titik jaga sudah terlanjur diset saat perintah diterima; kembalikan ke posisi sekarang
          // agar tidak "teleport" konsep titik jaga ke tempat yang tak terjangkau.
          this._setGuardToCurrent(unit);
          unit.command = 'idle';
          unit.moveTargetX = null;
          unit.moveTargetY = null;
        }
      }

      if (unit.command === 'return') {
        const gx = unit.guardX;
        const gy = unit.guardY;
        if (!Number.isInteger(gx) || !Number.isInteger(gy)) {
          unit.command = 'idle';
          continue;
        }
        const needPath = !unit.path || unit._pathGoalKey !== `guard:${gx},${gy}`;
        if (needPath && pathfindBudget > 0) {
          pathfindBudget--;
          // Jika titik jaga tidak walkable (harusnya tidak terjadi), cari terdekat.
          const goal = this._resolveWalkableGoal(gx, gy);
          if (goal) {
            unit.path = this._findPathTo(unit, goal.x, goal.y);
            unit._returnGoalX = goal.x;
            unit._returnGoalY = goal.y;
          } else {
            unit.path = null;
          }
          unit.pathIndex = 0;
          unit._pathGoalKey = `guard:${gx},${gy}`;
          unit._pathRequested = true;
        } else if (needPath) {
          continue;
        }

        if (unit.path) {
          this._followPath(unit, dt);
          const rx = Number.isInteger(unit._returnGoalX) ? unit._returnGoalX : gx;
          const ry = Number.isInteger(unit._returnGoalY) ? unit._returnGoalY : gy;
          if (this._isAtTileCenter(unit, rx, ry)) {
            this._snapToTileCenter(unit, rx, ry);
            unit.command = 'idle';
            unit.path = null;
            unit.pathIndex = 0;
            unit.target = null;
            unit.moveTargetX = null;
            unit.moveTargetY = null;
            this._clearAttackGoal(unit);
          }
        } else if (unit._pathRequested) {
          // Tidak bisa pulang: diam di tempat sekarang.
          this._setGuardToCurrent(unit);
          unit.command = 'idle';
          unit.target = null;
          this._clearAttackGoal(unit);
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // Internal
  // --------------------------------------------------------------------------

  _beginReturn(unit) {
    unit.command = 'return';
    unit.target = null;
    unit.moveTargetX = null;
    unit.moveTargetY = null;
    unit.path = null;
    unit.pathIndex = 0;
    unit._pathRequested = false;
    unit._pathGoalKey = null;
    this._clearAttackGoal(unit);
  }

  _clearAttackGoal(unit) {
    unit._attackGoalX = null;
    unit._attackGoalY = null;
    unit._attackArrived = false;
  }

  _setGuard(unit, tileX, tileY) {
    const c = tileCenter(tileX, tileY);
    unit.guardX = tileX;
    unit.guardY = tileY;
    unit.guardPx = c.px;
    unit.guardPy = c.py;
  }

  _setGuardToCurrent(unit) {
    const tx = clamp(Math.floor(unit.px), 0, this.map.width - 1);
    const ty = clamp(Math.floor(unit.py), 0, this.map.height - 1);
    this._setGuard(unit, tx, ty);
  }

  _unitTileKey(unit) {
    const tx = clamp(Math.floor(unit.px), 0, this.map.width - 1);
    const ty = clamp(Math.floor(unit.py), 0, this.map.height - 1);
    return tileKey(tx, ty);
  }

  _incrementOccupancy(occupancy, tileX, tileY) {
    const key = tileKey(tileX, tileY);
    occupancy.set(key, (occupancy.get(key) || 0) + 1);
  }

  _isTileAvailable(tileX, tileY, occupancy, reserved) {
    const key = tileKey(tileX, tileY);
    const used = (occupancy.get(key) || 0) + (reserved?.get(key) || 0);
    return used < this.maxUnitsPerTile;
  }

  /**
   * Okupansi petak saat ini + tujuan yang sedang dituju, agar unit tidak
   * memilih petak yang sama. Dibangun sekali per tick (O(jumlah unit)).
   */
  _buildOccupancy(units) {
    const occupancy = new Map();
    for (const unit of units) {
      if (!unit) continue;
      this._incrementOccupancy(occupancy, Math.floor(unit.px), Math.floor(unit.py));
      if (Number.isInteger(unit.moveTargetX) && Number.isInteger(unit.moveTargetY)) {
        this._incrementOccupancy(occupancy, unit.moveTargetX, unit.moveTargetY);
      }
      if (Number.isInteger(unit._attackGoalX) && Number.isInteger(unit._attackGoalY)) {
        this._incrementOccupancy(occupancy, unit._attackGoalX, unit._attackGoalY);
      }
      if (
        unit.command === 'return' &&
        Number.isInteger(unit.guardX) &&
        Number.isInteger(unit.guardY)
      ) {
        this._incrementOccupancy(occupancy, unit.guardX, unit.guardY);
      }
    }
    return occupancy;
  }

  /**
   * Cari petak kosong terdekat secara melingkar (Chebyshev) dari titik pusat.
   * Ring diperluas sampai goalSearchRadiusTiles.
   */
  _findFreeTileAround(centerPx, centerPy, occupancy, reserved, maxRadius) {
    const centerTileX = Math.floor(centerPx);
    const centerTileY = Math.floor(centerPy);

    for (let radius = 0; radius <= maxRadius; radius++) {
      let best = null;
      let bestDist = Infinity;

      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;

          const x = centerTileX + dx;
          const y = centerTileY + dy;
          if (!this._isTilePassable(x, y)) continue;
          if (this.buildingSystem.getBuildingAtTile(x, y)) continue;
          if (!this._isTileAvailable(x, y, occupancy, reserved)) continue;

          const c = tileCenter(x, y);
          const dist = (c.px - centerPx) ** 2 + (c.py - centerPy) ** 2;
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

  /**
   * Pasukan diam yang berdempetan (lebih dari maxUnitsPerTile di satu petak)
   * digeser halus ke petak kosong terdekat. Ringan: hanya memeriksa petak
   * yang benar-benar bertumpuk.
   */
  _separateIdleUnits(units, occupancy) {
    const idleByTile = new Map();
    for (const unit of units) {
      if (!unit || unit.command !== 'idle') continue;
      const key = this._unitTileKey(unit);
      idleByTile.set(key, (idleByTile.get(key) || 0) + 1);
    }

    for (const unit of units) {
      if (!unit || unit.command !== 'idle') continue;

      const currentKey = this._unitTileKey(unit);
      if ((idleByTile.get(currentKey) || 0) <= this.maxUnitsPerTile) continue;

      const dest = this._findFreeTileAround(
        unit.px,
        unit.py,
        occupancy,
        null,
        this.idleSeparationRadiusTiles
      );
      if (!dest) continue;

      const startX = clamp(Math.floor(unit.px), 0, this.map.width - 1);
      const startY = clamp(Math.floor(unit.py), 0, this.map.height - 1);
      const stepDistance = Math.max(Math.abs(dest.x - startX), Math.abs(dest.y - startY));
      let path = null;
      if (stepDistance <= 1) {
        path = [dest];
      } else {
        path = this._findPathTo(unit, dest.x, dest.y);
        if (!path) continue;
      }

      idleByTile.set(currentKey, Math.max(0, (idleByTile.get(currentKey) || 0) - 1));

      this._setGuard(unit, dest.x, dest.y);
      unit.command = 'move';
      unit.target = null;
      unit.moveTargetX = dest.x;
      unit.moveTargetY = dest.y;
      unit.path = path;
      unit.pathIndex = 0;
      unit._pathGoalKey = tileKey(dest.x, dest.y);
      unit._pathRequested = true;
      this._clearAttackGoal(unit);
      this._incrementOccupancy(occupancy, dest.x, dest.y);
    }
  }

  _isTilePassable(tileX, tileY) {
    if (!Number.isInteger(tileX) || !Number.isInteger(tileY)) return false;
    if (tileX < 0 || tileY < 0 || tileX >= this.map.width || tileY >= this.map.height) return false;
    return isWalkable(this.map.terrain, tileX, tileY, this.map.width, this.map.height);
  }

  _resolveWalkableGoal(tileX, tileY) {
    if (this._isTilePassable(tileX, tileY)) return { x: tileX, y: tileY };
    // Cari petak walkable terdekat (radius kecil).
    for (let r = 1; r <= 4; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = tileX + dx;
          const y = tileY + dy;
          if (this._isTilePassable(x, y)) return { x, y };
        }
      }
    }
    return null;
  }

  _findPathTo(unit, goalX, goalY) {
    const startX = clamp(Math.floor(unit.px), 0, this.map.width - 1);
    const startY = clamp(Math.floor(unit.py), 0, this.map.height - 1);
    if (startX === goalX && startY === goalY) {
      // Sudah di petak tujuan; jika belum tepat di tengah, rapikan posisi.
      const c = tileCenter(goalX, goalY);
      if (distancePxPy(unit.px, unit.py, c.px, c.py) <= 0.02) return [];
      return [{ x: goalX, y: goalY }];
    }
    return findPath(this.map.terrain, this.map.width, this.map.height, startX, startY, goalX, goalY);
  }

  _resolveTarget(target) {
    if (!target || !target.kind) return null;

    if (target.kind === 'building') {
      const building = this.buildingSystem.getBuildingById(target.id);
      if (!building || building.isRuin) return null;
      const cx = (building.x + (building.width || 1) / 2);
      const cy = (building.y + (building.height || 1) / 2);
      return {
        kind: 'building',
        id: building.id,
        factionId: building.ownerId,
        px: cx,
        py: cy,
        x: building.x,
        y: building.y,
        tileX: Math.floor(cx),
        tileY: Math.floor(cy),
        width: building.width || 1,
        height: building.height || 1
      };
    }

    if (target.kind === 'unit') {
      const targetUnit = this.unitProductionSystem.getUnitById(target.id);
      if (!targetUnit) return null;
      return {
        kind: 'unit',
        id: targetUnit.id,
        factionId: targetUnit.factionId,
        px: targetUnit.px,
        py: targetUnit.py,
        x: Math.floor(targetUnit.px),
        y: Math.floor(targetUnit.py),
        tileX: clamp(Math.floor(targetUnit.px), 0, this.map.width - 1),
        tileY: clamp(Math.floor(targetUnit.py), 0, this.map.height - 1),
        width: 1,
        height: 1
      };
    }

    return null;
  }

  _distanceToTarget(px, py, targetInfo) {
    if (targetInfo.kind === 'building') {
      // Jarak ke kotak bangunan (bukan hanya pusat), agar unit besar tidak "menempel aneh".
      const closestX = clamp(px, targetInfo.x, targetInfo.x + (targetInfo.width || 1));
      const closestY = clamp(py, targetInfo.y, targetInfo.y + (targetInfo.height || 1));
      return distancePxPy(px, py, closestX, closestY);
    }
    return distancePxPy(px, py, targetInfo.px, targetInfo.py);
  }

  _isInRange(unit, targetInfo) {
    return this._distanceToTarget(unit.px, unit.py, targetInfo) <= unitRange(unit.unitTypeId) + 0.05;
  }

  /**
   * Petak pendekatan unik per unit:
   * - Unit jarak dekat: mengelilingi target di petak berbeda.
   * - Pemanah/siege: berhenti pada jarak tembak dengan jarak antar-unit.
   * Memakai okupansi tick ini agar tidak memilih petak unit lain.
   */
  _findApproachTile(unit, targetInfo, occupancy) {
    const range = unitRange(unit.unitTypeId);
    const ranged = range > RANGED_RANGE_THRESHOLD;
    const footprint = Math.max(targetInfo.width || 1, targetInfo.height || 1);
    const maxRadius = Math.ceil(range) + Math.ceil(footprint / 2) + 2;

    const minDist = ranged ? Math.max(1.5, range * this.rangedStandoffMinRatio) : 0.35;
    const maxDist = ranged ? range * this.rangedStandoffMaxRatio : range + 0.05;

    const centerTileX = targetInfo.tileX;
    const centerTileY = targetInfo.tileY;
    let best = null;
    let bestScore = Infinity;

    for (let radius = 0; radius <= maxRadius; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;

          const x = centerTileX + dx;
          const y = centerTileY + dy;
          if (!this._isTilePassable(x, y)) continue;
          if (this.buildingSystem.getBuildingAtTile(x, y)) continue;
          if (!this._isTileAvailable(x, y, occupancy, null)) continue;

          const c = tileCenter(x, y);
          const dist = this._distanceToTarget(c.px, c.py, targetInfo);
          if (dist < minDist || dist > maxDist) continue;

          // Pilih petak valid yang paling dekat dengan posisi unit saat ini.
          const score = distancePxPy(unit.px, unit.py, c.px, c.py);
          if (score < bestScore) {
            bestScore = score;
            best = { x, y };
          }
        }
      }
    }

    if (best) return best;

    // Semua petak ideal penuh: cari petak kosong terdekat di sekitar target
    // agar unit tetap mengelilingi target, bukan menumpuk di satu titik.
    return this._findFreeTileAround(
      targetInfo.px,
      targetInfo.py,
      occupancy,
      null,
      maxRadius + 2
    );
  }

  _followPath(unit, dt) {
    if (!unit.path || unit.pathIndex >= unit.path.length) return;

    let remaining = unitSpeed(unit.unitTypeId) * dt;
    let guard = 0;

    while (remaining > 0 && unit.path && unit.pathIndex < unit.path.length && guard < 8) {
      guard++;
      const waypoint = unit.path[unit.pathIndex];
      const target = tileCenter(waypoint.x, waypoint.y);
      const dx = target.px - unit.px;
      const dy = target.py - unit.py;
      const dist = Math.hypot(dx, dy);

      if (dist <= ARRIVE_EPSILON) {
        unit.px = target.px;
        unit.py = target.py;
        unit.x = waypoint.x;
        unit.y = waypoint.y;
        unit.pathIndex++;
        continue;
      }

      if (dist <= remaining) {
        unit.px = target.px;
        unit.py = target.py;
        unit.x = waypoint.x;
        unit.y = waypoint.y;
        unit.pathIndex++;
        remaining -= dist;
        continue;
      }

      const ratio = remaining / dist;
      unit.px += dx * ratio;
      unit.py += dy * ratio;
      unit.x = clamp(Math.floor(unit.px), 0, this.map.width - 1);
      unit.y = clamp(Math.floor(unit.py), 0, this.map.height - 1);
      remaining = 0;
    }

    if (unit.path && unit.pathIndex >= unit.path.length) {
      unit.path = null;
      unit.pathIndex = 0;
    }
  }

  _isAtTileCenter(unit, tileX, tileY) {
    const c = tileCenter(tileX, tileY);
    return distancePxPy(unit.px, unit.py, c.px, c.py) <= 0.15;
  }

  _snapToTileCenter(unit, tileX, tileY) {
    const c = tileCenter(tileX, tileY);
    unit.px = c.px;
    unit.py = c.py;
    unit.x = tileX;
    unit.y = tileY;
  }
}

export default TroopCommandSystem;
