/**
 * Core: CombatSystem
 * Menangani pertempuran dasar: HP, damage, serangan, kematian unit/bangunan.
 * Tidak bergantung pada DOM/canvas.
 *
 * Aturan (GDD Bagian 16, 19, tugas 05 bagian A & B):
 * - Unit yang tiba di petak pendekatan (attack goal) menyerang target tiap jeda serang.
 * - Damage, HP, jangkauan, jeda serang dari GameConfig.unitStats (bagian 19 usulan).
 * - Target: warga, pasukan, bangunan. Jangkauan sama untuk semua jenis target.
 * - Pemanah (range > 1.5) menyerang dari jarak; jarak dekat menempel.
 * - Unit HP 0 -> mati, hilang, populasi berkurang. Warga mati -> lepas pekerjaan.
 * - Bangunan HP 0 -> hancur (ditangani BuildingSystem via callback onBuildingDestroyed).
 * - Bar HP tipis di atas unit/bangunan terluka; hilang jika penuh.
 *
 * TIDAK menangani: deteksi musuh otomatis, serangan balik otomatis, pertahanan
 * kastil/menara, AI, perlindungan warga.
 */

import { GameConfig } from '../config/gameConfig.js';

const RANGED_RANGE_THRESHOLD = 1.5;
const DEFAULT_ATTACK_COOLDOWN = 1.5;

function distancePxPy(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.hypot(dx, dy);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export class CombatSystem {
  /**
   * @param {Object} params
   * @param {import('./BuildingSystem.js').BuildingSystem} params.buildingSystem
   * @param {import('./UnitProductionSystem.js').UnitProductionSystem} params.unitProductionSystem
   * @param {import('./WorkerSystem.js').WorkerSystem} params.workerSystem
   * @param {import('./StorageSystem.js').StorageSystem} [params.storageSystem]
   */
  constructor({ buildingSystem, unitProductionSystem, workerSystem, storageSystem = null }) {
    if (!buildingSystem || !unitProductionSystem || !workerSystem) {
      throw new Error('CombatSystem membutuhkan buildingSystem, unitProductionSystem, dan workerSystem.');
    }
    this.buildingSystem = buildingSystem;
    this.unitProductionSystem = unitProductionSystem;
    this.workerSystem = workerSystem;
    this.storageSystem = storageSystem;
  }

  /**
   * Update utama; dipanggil setiap tick GameLoop dengan dt dalam detik.
   * Memproses serangan dari unit yang sudah sampai di attack goal.
   */
  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    // Kurangi cooldown serangan untuk semua unit.
    this._updateAttackCooldowns(dt);

    // Proses serangan untuk unit yang command='attack' dan sudah di attack goal.
    this._processAttacks(dt);
  }

  _updateAttackCooldowns(dt) {
    const units = this.unitProductionSystem.getAllUnits();
    for (const unit of units) {
      if (unit.attackCooldown > 0) {
        unit.attackCooldown = Math.max(0, unit.attackCooldown - dt);
      }
    }

    // Juga untuk warga (meski tidak menyerang, HP mereka bisa dikurangi).
    // Tidak perlu update cooldown untuk warga.
  }

  _processAttacks(dt) {
    const units = this.unitProductionSystem.getAllUnits();

    for (const unit of units) {
      // Hanya unit dengan command 'attack' yang sudah sampai di attack goal (_attackArrived=true)
      // dan cooldown siap yang bisa menyerang.
      if (unit.command !== 'attack') continue;
      if (!unit._attackArrived) continue;
      if (unit.attackCooldown > 0) continue;

      const targetInfo = this._resolveTarget(unit.target);
      if (!targetInfo) {
        // Target hilang -> TroopCommandSystem akan handle kembali ke titik jaga.
        continue;
      }

      // Cek apakah target masih dalam jangkauan (aman, seharusnya sudah di attack goal).
      if (!this._isInRange(unit, targetInfo)) {
        // Keluar jangkauan (mis. target bergerak) -> biarkan TroopCommandSystem handle.
        continue;
      }

      // Serang!
      this._performAttack(unit, targetInfo);

      // Set cooldown untuk serangan berikutnya.
      const cooldown = this._getAttackCooldown(unit.unitTypeId);
      unit.attackCooldown = cooldown;
    }
  }

  _resolveTarget(target) {
    if (!target || !target.kind) return null;

    if (target.kind === 'building') {
      const building = this.buildingSystem.getBuildingById(target.id);
      if (!building || building.isRuin) return null;
      const cx = building.x + (building.width || 1) / 2;
      const cy = building.y + (building.height || 1) / 2;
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
        height: building.height || 1,
        // Referensi langsung ke objek bangunan untuk modifikasi HP.
        _ref: building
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
        tileX: clamp(Math.floor(targetUnit.px), 0, this.buildingSystem.map.width - 1),
        tileY: clamp(Math.floor(targetUnit.py), 0, this.buildingSystem.map.height - 1),
        width: 1,
        height: 1,
        _ref: targetUnit
      };
    }

    // Target bisa juga warga (worker).
    if (target.kind === 'worker') {
      const worker = this.workerSystem.getWorkerById(target.id);
      if (!worker) return null;
      return {
        kind: 'worker',
        id: worker.id,
        factionId: worker.factionId,
        px: worker.px,
        py: worker.py,
        x: worker.x,
        y: worker.y,
        tileX: clamp(worker.x, 0, this.buildingSystem.map.width - 1),
        tileY: clamp(worker.y, 0, this.buildingSystem.map.height - 1),
        width: 1,
        height: 1,
        _ref: worker
      };
    }

    return null;
  }

  _isInRange(unit, targetInfo) {
    const range = this._getUnitRange(unit.unitTypeId);
    const dist = this._distanceToTarget(unit.px, unit.py, targetInfo);
    return dist <= range + 0.05;
  }

  _distanceToTarget(px, py, targetInfo) {
    if (targetInfo.kind === 'building') {
      // Jarak ke kotak bangunan (bukan hanya pusat).
      const closestX = clamp(px, targetInfo.x, targetInfo.x + (targetInfo.width || 1));
      const closestY = clamp(py, targetInfo.y, targetInfo.y + (targetInfo.height || 1));
      return distancePxPy(px, py, closestX, closestY);
    }
    return distancePxPy(px, py, targetInfo.px, targetInfo.py);
  }

  _getUnitRange(unitTypeId) {
    const stats = GameConfig.unitStats?.[unitTypeId];
    const range = Number(stats?.range);
    return Number.isFinite(range) && range > 0 ? range : 1.2;
  }

  _getAttackCooldown(unitTypeId) {
    const stats = GameConfig.unitStats?.[unitTypeId];
    const cd = Number(stats?.attackCooldown);
    return Number.isFinite(cd) && cd > 0 ? cd : DEFAULT_ATTACK_COOLDOWN;
  }

  _getUnitDamage(unitTypeId, attackerFactionId, targetInfo) {
    const stats = GameConfig.unitStats?.[unitTypeId];
    let damage = Number(stats?.damage) || 10;

    // Bonus target favorit (GDD Bagian 19 usulan).
    if (attackerFactionId) {
      const kingdom = GameConfig.kingdoms?.find((k) => k.id === attackerFactionId);
      if (kingdom && kingdom.favoriteTarget) {
        const fav = kingdom.favoriteTarget;
        const isFavorite =
          (fav === 'all_enemy_soldiers' && targetInfo.kind === 'unit') ||
          (fav === 'enemy_civilians' && targetInfo.kind === 'worker') ||
          (fav === 'enemy_buildings' && targetInfo.kind === 'building') ||
          (fav === 'enemy_warehouses' && targetInfo.kind === 'building' && targetInfo._ref?.typeId === 'warehouse') ||
          (fav === 'all_enemy'); // Semua musuh

        if (isFavorite) {
          damage += GameConfig.favoriteTargetDamageBonus || 10;
        }
      }
    }

    return damage;
  }

  _performAttack(unit, targetInfo) {
    const damage = this._getUnitDamage(unit.unitTypeId, unit.factionId, targetInfo);

    if (targetInfo.kind === 'building') {
      this._damageBuilding(targetInfo._ref, damage);
    } else if (targetInfo.kind === 'unit') {
      this._damageUnit(targetInfo._ref, damage);
    } else if (targetInfo.kind === 'worker') {
      this._damageWorker(targetInfo._ref, damage);
    }
  }

  _damageBuilding(building, damage) {
    if (!building || building.isRuin) return;
    building.hp = Math.max(0, (Number(building.hp) || 0) - damage);

    // Cek hancur.
    if (building.hp <= 0) {
      // BuildingSystem.destroyBuilding handle reruntuhan, klaim, populasi, storage.
      // Kita panggil callback onBuildingDestroyed yang sudah di-set di GameSession.
      if (this.buildingSystem.onBuildingDestroyed) {
        this.buildingSystem.onBuildingDestroyed(building.id);
      }
      this.buildingSystem.destroyBuilding(building.id);
    }
  }

  _damageUnit(targetUnit, damage) {
    if (!targetUnit) return;
    targetUnit.hp = Math.max(0, (Number(targetUnit.hp) || 0) - damage);

    if (targetUnit.hp <= 0) {
      this._killUnit(targetUnit);
    }
  }

  _damageWorker(worker, damage) {
    if (!worker) return;
    worker.hp = Math.max(0, (Number(worker.hp) || 0) - damage);

    if (worker.hp <= 0) {
      this._killWorker(worker);
    }
  }

  _killUnit(unit) {
    const factionId = unit.factionId;
    const unitId = unit.id;

    // Hapus dari UnitProductionSystem.
    this.unitProductionSystem.removeUnit(unitId);

    // Kurangi populasi kerajaannya.
    const faction = this.unitProductionSystem.factionById?.get(factionId);
    if (faction) {
      faction.population = Math.max(0, (Number(faction.population) || 0) - 1);
    }
  }

  _killWorker(worker) {
    const factionId = worker.factionId;
    const workerId = worker.id;

    // Jika warga sedang bekerja, lepas pekerjaannya (WorkerSystem.onBuildingDestroyed
    // handle ini, tapi kita panggil manual karena bangunan tidak hancur).
    if (worker.jobBuildingId && worker.state !== this.workerSystem.constructor?.WORKER_STATE?.IDLE) {
      // WorkerSystem akan handle lepas pekerjaan via onBuildingDestroyed callback.
      // Tapi di sini bangunan tidak hancur, jadi kita set state ke IDLE dan hapus jobBuildingId.
      worker.jobBuildingId = null;
    }

    // Hapus dari WorkerSystem.
    this.workerSystem.removeWorker(workerId);

    // Kurangi populasi kerajaannya.
    const faction = this.workerSystem.factionById?.get(factionId);
    if (faction) {
      faction.population = Math.max(0, (Number(faction.population) || 0) - 1);
    }
  }

  /**
   * Dipanggil BuildingSystem saat bangunan hancur.
   * Unit yang sedang menyerang bangunan ini perlu diberitahu (TroopCommandSystem handle).
   * Di sini kita hanya perlu memastikan referensi target tidak stale.
   */
  onBuildingDestroyed(buildingId) {
    // TroopCommandSystem._resolveTarget sudah cek building.isRuin dan return null.
    // Unit akan otomatis kembali ke titik jaga di update berikutnya.
  }

  /**
   * Mendapatkan info HP untuk rendering HP bar.
   * @returns {Array<{kind: 'unit'|'building'|'worker', id, px, py, hp, maxHp, factionColor}>}
   */
  getHealthBars() {
    const bars = [];

    // Unit pasukan.
    for (const unit of this.unitProductionSystem.getAllUnits()) {
      if (unit.hp < unit.maxHp && unit.hp > 0) {
        const faction = this.unitProductionSystem.factionById?.get(unit.factionId);
        bars.push({
          kind: 'unit',
          id: unit.id,
          px: unit.px,
          py: unit.py,
          hp: unit.hp,
          maxHp: unit.maxHp,
          factionColor: faction?.color || '#888888'
        });
      }
    }

    // Warga.
    for (const faction of this.workerSystem.factions) {
      for (const worker of this.workerSystem.getWorkers(faction.id)) {
        if (worker.hp < worker.maxHp && worker.hp > 0) {
          bars.push({
            kind: 'worker',
            id: worker.id,
            px: worker.px,
            py: worker.py,
            hp: worker.hp,
            maxHp: worker.maxHp,
            factionColor: faction.color
          });
        }
      }
    }

    // Bangunan.
    for (const building of this.buildingSystem.buildings) {
      if (building.isRuin) continue;
      if (building.hp < building.maxHp && building.hp > 0) {
        const faction = this.buildingSystem.getFaction(building.ownerId);
        const cx = building.x + (building.width || 1) / 2;
        const cy = building.y + (building.height || 1) / 2;
        bars.push({
          kind: 'building',
          id: building.id,
          px: cx,
          py: cy,
          hp: building.hp,
          maxHp: building.maxHp,
          factionColor: faction?.color || '#888888'
        });
      }
    }

    return bars;
  }
}

export default CombatSystem;