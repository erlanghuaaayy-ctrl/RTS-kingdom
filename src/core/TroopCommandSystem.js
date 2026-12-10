/**
 * Core: TroopCommandSystem
 * Perintah dan pergerakan pasukan pemain/umum.
 * Tidak bergantung pada DOM/canvas.
 *
 * Aturan (GDD Bagian 15-16, 19):
 * - Dua perintah: Serang target, atau Pindah ke petak kosong yang bisa dilalui.
 * - Pindah: posisi tujuan menjadi titik jaga baru pasukan.
 * - Pasukan baru memakai area sekitar barak sebagai titik jaga (di-set saat spawn).
 * - Setelah target hancur/tidak ada, pasukan kembali ke titik jaga terakhir lalu diam.
 * - Pencarian jalur 8 arah, hutan/rawa melambat, gunung/batu besar tidak bisa dilewati.
 * - Berhenti saat target dalam jangkauan serang (jarak dekat menempel, pemanah jarak tembak).
 * - Pencarian jalur dibatasi per tick untuk banyak unit.
 *
 * Tidak menangani: damage, HP, kematian, deteksi musuh otomatis, AI, pertahanan bangunan.
 */

import { GameConfig } from '../config/gameConfig.js';
import { findPath, isWalkable } from './WorkerSystem.js';

const BASE_SPEED_TILES_PER_SECOND = 2.0; // sementara, sebanding dengan kecepatan warga
const PATHFINDS_PER_TICK = 4; // batas agar ringan di HP
const ARRIVE_EPSILON = 0.08;

function tileCenter(tileX, tileY) {
  return { px: tileX + 0.5, py: tileY + 0.5 };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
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
   * Posisi tujuan menjadi titik jaga baru.
   */
  commandMove(unitIds, tileX, tileY) {
    if (!Array.isArray(unitIds) || unitIds.length === 0) {
      return { ok: false, reason: 'no_units' };
    }
    if (!this._isTilePassable(tileX, tileY)) {
      return { ok: false, reason: 'not_passable' };
    }

    const goal = tileCenter(tileX, tileY);
    let any = false;
    let anyReachable = false;
    for (const id of unitIds) {
      const unit = this.getUnitById(id);
      if (!unit) continue;
      any = true;

      const startX = clamp(Math.floor(unit.px), 0, this.map.width - 1);
      const startY = clamp(Math.floor(unit.py), 0, this.map.height - 1);
      if (startX === tileX && startY === tileY) {
        // Sudah di tujuan: jadikan titik jaga dan diam.
        unit.guardX = tileX;
        unit.guardY = tileY;
        unit.guardPx = goal.px;
        unit.guardPy = goal.py;
        unit.command = 'idle';
        unit.target = null;
        unit.moveTargetX = null;
        unit.moveTargetY = null;
        unit.path = null;
        unit.pathIndex = 0;
        unit._pathGoalKey = null;
        this._snapToTileCenter(unit, tileX, tileY);
        anyReachable = true;
        continue;
      }

      const path = findPath(this.map.terrain, this.map.width, this.map.height, startX, startY, tileX, tileY);
      if (!path) {
        // Tidak terjangkau untuk unit ini: abaikan (jangan ubah titik jaga/perintah).
        continue;
      }

      unit.guardX = tileX;
      unit.guardY = tileY;
      unit.guardPx = goal.px;
      unit.guardPy = goal.py;
      unit.command = 'move';
      unit.target = null;
      unit.moveTargetX = tileX;
      unit.moveTargetY = tileY;
      unit.path = path;
      unit.pathIndex = 0;
      unit._pathGoalKey = `${tileX},${tileY}`;
      unit._pathRequested = true;
      anyReachable = true;
    }

    if (!any) return { ok: false, reason: 'no_units' };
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
      unit._pathRequested = false;
      any = true;
    }

    return any ? { ok: true, reason: null } : { ok: false, reason: 'no_units' };
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    const units = this.getAllUnits();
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
        } else if (this._isInRange(unit, targetInfo)) {
          // Dalam jangkauan: berhenti (tidak menempel lebih jauh).
          unit.path = null;
          unit.pathIndex = 0;
          unit._pathRequested = false;
          continue;
        } else {
          // Perlu bergerak mendekati target.
          const goalTile = this._targetApproachTile(unit, targetInfo);
          if (!goalTile) {
            // Tidak bisa tentukan tujuan -> kembali ke titik jaga.
            this._beginReturn(unit);
          } else {
            const needPath = !unit.path || unit._pathGoalKey !== `${goalTile.x},${goalTile.y}`;
            if (needPath && pathfindBudget > 0) {
              pathfindBudget--;
              unit.path = this._findPathTo(unit, goalTile.x, goalTile.y);
              unit.pathIndex = 0;
              unit._pathGoalKey = `${goalTile.x},${goalTile.y}`;
              unit._pathRequested = true;
            } else if (needPath) {
              // Budget habis, coba tick berikutnya.
              continue;
            }

            if (unit.path) {
              this._followPath(unit, dt);
              // Setelah bergerak, cek jangkauan lagi secara ringan.
              const after = this._resolveTarget(unit.target);
              if (after && this._isInRange(unit, after)) {
                unit.path = null;
                unit.pathIndex = 0;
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
        const needPath = !unit.path || unit._pathGoalKey !== `${tx},${ty}`;
        if (needPath && pathfindBudget > 0) {
          pathfindBudget--;
          unit.path = this._findPathTo(unit, tx, ty);
          unit.pathIndex = 0;
          unit._pathGoalKey = `${tx},${ty}`;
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
          }
        } else if (unit._pathRequested) {
          // Tidak bisa pulang: diam di tempat sekarang.
          this._setGuardToCurrent(unit);
          unit.command = 'idle';
          unit.target = null;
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
  }

  _setGuardToCurrent(unit) {
    const tx = clamp(Math.floor(unit.px), 0, this.map.width - 1);
    const ty = clamp(Math.floor(unit.py), 0, this.map.height - 1);
    unit.guardX = tx;
    unit.guardY = ty;
    const c = tileCenter(tx, ty);
    unit.guardPx = c.px;
    unit.guardPy = c.py;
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
    if (startX === goalX && startY === goalY) return [];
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
        tileX: clamp(Math.floor(targetUnit.px), 0, this.map.width - 1),
        tileY: clamp(Math.floor(targetUnit.py), 0, this.map.height - 1),
        width: 1,
        height: 1
      };
    }

    return null;
  }

  _isInRange(unit, targetInfo) {
    const range = unitRange(unit.unitTypeId);
    if (targetInfo.kind === 'building') {
      // Jarak ke kotak bangunan (bukan hanya pusat), agar unit besar tidak "menempel aneh".
      const b = this.buildingSystem.getBuildingById(targetInfo.id);
      if (!b) return false;
      const closestX = clamp(unit.px, b.x, b.x + (b.width || 1));
      const closestY = clamp(unit.py, b.y, b.y + (b.height || 1));
      return distancePxPy(unit.px, unit.py, closestX, closestY) <= range + 0.05;
    }
    return distancePxPy(unit.px, unit.py, targetInfo.px, targetInfo.py) <= range + 0.05;
  }

  _targetApproachTile(unit, targetInfo) {
    // Untuk target, cari petak walkable yang membuat unit dalam jangkauan.
    // Sederhana: arahkan ke petak target terdekat; untuk bangunan gunakan tepi terdekat.
    if (targetInfo.kind === 'building') {
      const b = this.buildingSystem.getBuildingById(targetInfo.id);
      if (!b) return null;
      const closestX = clamp(unit.px, b.x, b.x + (b.width || 1));
      const closestY = clamp(unit.py, b.y, b.y + (b.height || 1));
      // Titik tepat di luar bangunan menuju unit
      let tx = Math.floor(closestX);
      let ty = Math.floor(closestY);
      tx = clamp(tx, 0, this.map.width - 1);
      ty = clamp(ty, 0, this.map.height - 1);
      // Jika titik itu di dalam bangunan, cari petak di sekitar bangunan.
      if (this._isTileInsideBuilding(tx, ty, b) || !this._isTilePassable(tx, ty)) {
        const around = this._findNearestWalkableAroundBuilding(b, unit.px, unit.py);
        if (around) return around;
      }
      return this._resolveWalkableGoal(tx, ty);
    }

    // Unit target: menuju petak target.
    const tx = clamp(Math.floor(targetInfo.px), 0, this.map.width - 1);
    const ty = clamp(Math.floor(targetInfo.py), 0, this.map.height - 1);
    return this._resolveWalkableGoal(tx, ty);
  }

  _isTileInsideBuilding(tileX, tileY, building) {
    return (
      tileX >= building.x &&
      tileY >= building.y &&
      tileX < building.x + (building.width || 1) &&
      tileY < building.y + (building.height || 1)
    );
  }

  _findNearestWalkableAroundBuilding(building, fromPx, fromPy) {
    let best = null;
    let bestDist = Infinity;
    const minX = building.x - 1;
    const maxX = building.x + (building.width || 1);
    const minY = building.y - 1;
    const maxY = building.y + (building.height || 1);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const onEdge = x === minX || x === maxX || y === minY || y === maxY;
        if (!onEdge) continue;
        if (!this._isTilePassable(x, y)) continue;
        const c = tileCenter(x, y);
        const d = distancePxPy(fromPx, fromPy, c.px, c.py);
        if (d < bestDist) {
          bestDist = d;
          best = { x, y };
        }
      }
    }
    return best;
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
