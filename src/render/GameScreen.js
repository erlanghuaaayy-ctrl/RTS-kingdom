/**
 * Render: GameScreen
 * Layar permainan: kanvas peta, HUD, kontrol kamera, panel pembangunan,
 * dan interaksi penempatan/reruntuhan.
 * Peta dan state gameplay dibuat oleh core (GameSession + BuildingSystem).
 */
import { GameConfig } from '../config/gameConfig.js';
import { Camera } from '../core/Camera.js';
import { createGameSession } from '../core/GameSession.js';
import { createGameLoop } from '../core/GameLoop.js';
import { CameraController } from './CameraController.js';
import { MapRenderer } from './MapRenderer.js';
import { CombatSystem } from '../core/CombatSystem.js';

const RESOURCE_ORDER = [
  { key: 'wood', label: 'Kayu' },
  { key: 'food', label: 'Makanan' },
  { key: 'stone', label: 'Batu' },
  { key: 'iron', label: 'Besi' },
  { key: 'gold', label: 'Emas' }
];

const RESOURCE_LABELS = {
  wood: 'kayu',
  food: 'makanan',
  stone: 'batu',
  iron: 'besi',
  gold: 'emas'
};

const RESOURCE_NEAR_LABELS = {
  tree: 'hutan/pohon',
  stone: 'deposit batu',
  gold: 'deposit emas',
  iron: 'deposit besi'
};

const HOUSE_MIN_DISTANCE = Math.max(
  1,
  Number(
    GameConfig.buildings.find((building) => building.id === 'house')
      ?.minDistanceFromSameTypeTiles
  ) || 5
);

const BARRACK_TYPE_IDS = new Set(
  GameConfig.buildings
    .filter((building) => building.category === 'barak')
    .map((building) => building.id)
);

const BASIC_UNIT_NAMES = {
  archer: 'Pemanah',
  swordsman: 'Ksatria',
  cavalry: 'Kavaleri'
};

export class GameScreen {
  constructor(root, { setup, onBackToMenu }) {
    this.root = root;
    this.setup = setup;
    this.onBackToMenu = onBackToMenu;
    this.session = null;
    this.map = null;
    this.player = null;
    this.buildingSystem = null;
    this.renderer = null;
    this.camera = null;
    this.controller = null;
    this.gameLoop = null;
    this.resizeObserver = null;
    this.frameId = null;
    this.destroyed = false;

    this.selectedBuildingType = null;
    this.selectedRuinId = null;
    this.selectedCastleId = null;
    this.selectedBarrackId = null;
    this.barrackQuantity = 1;
    this.preview = null;
    this.buildPanelOpen = false;
    this.buildButtons = new Map();
    this.toastTimer = null;
    this.tickCounterElement = null;

    // Seleksi pasukan pemain (GDD Bagian 15).
    this.selectedUnitIds = new Set();
    this.selectionBox = null; // {x,y,width,height} px layar (saat drag kotak)
    this.troopCommandSystem = null;

    this._onWindowResize = () => this._handleResize();
  }

  mount() {
    this.session = createGameSession(this.setup);
    const {
      map,
      player,
      factions,
      buildingSystem,
      workerSystem,
      citizenProductionSystem,
      unitProductionSystem,
      troopCommandSystem,
      combatSystem
    } = this.session;
    this.map = map;
    this.player = player;
    this.buildingSystem = buildingSystem;
    this.workerSystem = workerSystem;
    this.citizenProductionSystem = citizenProductionSystem;
    this.unitProductionSystem = unitProductionSystem;
    this.troopCommandSystem = troopCommandSystem;
    this.combatSystem = combatSystem;

    this.root.innerHTML = '';
    this.root.className = 'app';
    document.documentElement.classList.add('game-active');
    document.body.classList.add('game-active');

    const page = document.createElement('div');
    page.className = 'game-page game-page--play';
    page.innerHTML = this._buildMarkup(player, map);

    this.root.appendChild(page);
    this.page = page;
    this.canvas = page.querySelector('#game-canvas');

    this.renderer = new MapRenderer(this.canvas, {
      map,
      factions,
      buildingSystem,
      workerSystem,
      unitProductionSystem
    });
    this.camera = new Camera({
      worldWidth: map.width * map.tileSize,
      worldHeight: map.height * map.tileSize,
      viewportWidth: this.renderer.cssWidth,
      viewportHeight: this.renderer.cssHeight,
      minZoom: GameConfig.camera.minZoom,
      maxZoom: GameConfig.camera.maxZoom,
      zoom: GameConfig.camera.defaultZoom
    });

    const playerSpawn = map.spawns.find((spawn) => spawn.factionId === player.id);
    if (playerSpawn) {
      this.camera.centerOn(
        playerSpawn.castle.centerX * map.tileSize,
        playerSpawn.castle.centerY * map.tileSize
      );
    }

    this.controller = new CameraController({
      canvas: this.canvas,
      camera: this.camera,
      onChange: () => this._requestRender(),
      onTap: (point) => this._handleMapTap(point),
      onBoxSelectStart: (rect) => {
        this.selectionBox = rect;
        this._requestRender();
      },
      onBoxSelectChange: (rect) => {
        this.selectionBox = rect;
        this._requestRender();
      },
      onBoxSelectEnd: (rect) => {
        this.selectionBox = null;
        this._applySelectionBox(rect);
        this._requestRender();
      }
    });
    this.controller.attach();

    // Initialize and start game loop
    this.gameLoop = createGameLoop();
    this.gameLoop.registerUpdate((dt) => this._onGameTick(dt));
    // Register worker system update. Warga bergerak tiap tick, jadi peta
    // perlu digambar ulang; tanpa ini posisi warga hanya terlihat berubah
    // saat ada interaksi lain yang memicu render.
    this._hudRefreshAcc = 0;
    if (this.workerSystem) {
      this.gameLoop.registerUpdate((dt) => {
        // Respawn sumber daya (timer ringan, hanya antrian pending) - GDD Bagian 7.
        if (this.buildingSystem && typeof this.buildingSystem.update === 'function') {
          this.buildingSystem.update(dt);
        }
        if (this.citizenProductionSystem) {
          this.citizenProductionSystem.update(dt);
        }
        if (this.unitProductionSystem) {
          this.unitProductionSystem.update(dt);
        }
        if (this.troopCommandSystem) {
          this.troopCommandSystem.update(dt);
        }
        if (this.combatSystem) {
          this.combatSystem.update(dt);
        }
        this.workerSystem.update(dt);
        this._requestRender();
        // Sumber daya/populasi/progres berubah saat tick; throttle agar ringan di HP.
        this._hudRefreshAcc += dt;
        if (this._hudRefreshAcc >= 0.25) {
          this._hudRefreshAcc = 0;
          this._refreshHud();
        }
      });
    }
    this.gameLoop.start();

    // Setup tick counter display
    this._setupTickCounter();

    this._buildBuildPanel();
    this._bindControls();
    this._refreshBuildPanel();
    this._watchResize();
    this._requestRender();
  }

  destroy() {
    this.destroyed = true;

    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.gameLoop) {
      this.gameLoop.destroy();
      this.gameLoop = null;
    }
    if (this.controller) this.controller.destroy();
    if (this.resizeObserver) this.resizeObserver.disconnect();
    window.removeEventListener('resize', this._onWindowResize);
    document.documentElement.classList.remove('game-active');
    document.body.classList.remove('game-active');

    this.controller = null;
    this.renderer = null;
    this.camera = null;
    this.workerSystem = null;
    this.citizenProductionSystem = null;
    this.unitProductionSystem = null;
    this.troopCommandSystem = null;
    this.combatSystem = null;
    this.selectedUnitIds = new Set();
    this.selectionBox = null;
    this.session = null;
    this.root.innerHTML = '';
  }

  _buildMarkup(player, map) {
    const resourceHtml = RESOURCE_ORDER
      .map((entry) => {
        const color = GameConfig.ui.resourceColors[entry.key] || '#888';
        const value = player.resources[entry.key] ?? 0;
        return `
          <span class="hud-resource" title="${esc(entry.label)}">
            <span class="hud-res-dot" style="--res:${esc(color)}"></span>
            <span class="hud-res-label">${esc(entry.label)}</span>
            <span class="hud-res-value" data-resource-value="${esc(entry.key)}">${value}</span>
          </span>
        `;
      })
      .join('');

    return `
      <canvas
        id="game-canvas"
        class="game-canvas"
        aria-label="Peta permainan ${esc(map.width)} kali ${esc(map.height)} petak"
      ></canvas>

      <header class="game-hud">
        <div class="hud-faction" style="--kingdom-color:${esc(player.color)}">
          <span class="hud-crest" aria-hidden="true">${crest(player.kingdomId)}</span>
          <div class="hud-faction-text">
            <div class="hud-kingdom">${esc(player.kingdomName)}</div>
            <div class="hud-leader">Pemimpin: <strong>${esc(player.leaderName)}</strong></div>
          </div>
        </div>

        <div class="hud-resources" aria-label="Sumber daya awal">
          ${resourceHtml}
        </div>

        <div class="hud-pop" title="Populasi saat ini / batas populasi">
          <span class="hud-pop-label">Populasi</span>
          <span class="hud-pop-value" id="hud-pop-value">${player.population} / ${player.populationCap}</span>
        </div>

        <button type="button" class="hud-menu-button" id="btn-back-menu" aria-label="Kembali ke menu">
          <span aria-hidden="true">☰</span> Menu
        </button>
      </header>

      <div class="game-zoom-controls" aria-label="Kontrol zoom kamera">
        <button type="button" class="zoom-button" data-zoom="in" aria-label="Perbesar kamera">+</button>
        <button type="button" class="zoom-button" data-zoom="out" aria-label="Perkecil kamera">−</button>
      </div>

      <div class="game-build-ui">
        <button
          type="button"
          class="build-toggle-button"
          id="btn-open-build"
          aria-expanded="false"
          aria-controls="build-panel"
        >
          <span aria-hidden="true">🏗️</span> Bangun
        </button>
      </div>

      <section class="build-panel" id="build-panel" aria-label="Panel pembangunan" hidden>
        <div class="build-panel-head">
          <div>
            <div class="build-panel-title">Pembangunan</div>
            <div class="build-panel-sub">Pilih bangunan, lalu ketuk petak peta yang valid.</div>
          </div>
          <button type="button" class="build-close-button" id="btn-close-build" aria-label="Tutup panel pembangunan">✕</button>
        </div>
        <div class="build-grid" id="build-grid"></div>
      </section>

      <div class="placement-bar" id="placement-bar" hidden>
        <div class="placement-info">
          <span class="placement-title" id="placement-title"></span>
          <span class="placement-sub" id="placement-sub"></span>
        </div>
        <button type="button" class="placement-cancel-button" id="btn-cancel-placement">Batal</button>
      </div>

      <div class="ruin-bar" id="ruin-bar" hidden>
        <div class="placement-info">
          <span class="placement-title" id="ruin-title"></span>
          <span class="placement-sub" id="ruin-sub"></span>
        </div>
        <button type="button" class="repair-button" id="btn-repair-ruin"></button>
        <button type="button" class="build-close-button" id="btn-close-ruin" aria-label="Tutup panel reruntuhan">✕</button>
      </div>

      <section class="castle-panel" id="castle-panel" aria-label="Panel kastil" hidden>
        <div class="castle-panel-head">
          <div>
            <div class="castle-panel-title">🏰 Kastil</div>
            <div class="castle-panel-sub" id="castle-panel-sub"></div>
          </div>
          <button type="button" class="build-close-button" id="btn-close-castle" aria-label="Tutup panel kastil">✕</button>
        </div>
        <div class="castle-panel-body">
          <button type="button" class="castle-train-button" id="btn-train-worker">Warga</button>
          <div class="castle-queue-info">
            <span class="castle-queue-count" id="castle-queue-count">Antrean 0 / 5</span>
            <div
              class="castle-progress"
              id="castle-progress"
              role="progressbar"
              aria-label="Progres produksi warga"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow="0"
            >
              <span class="castle-progress-fill" id="castle-progress-fill"></span>
            </div>
          </div>
        </div>
      </section>

      <section class="castle-panel barrack-panel" id="barrack-panel" aria-label="Panel barak" hidden>
        <div class="castle-panel-head">
          <div>
            <div class="castle-panel-title" id="barrack-panel-title">Barak</div>
            <div class="castle-panel-sub" id="barrack-panel-sub"></div>
          </div>
          <button type="button" class="build-close-button" id="btn-close-barrack" aria-label="Tutup panel barak">✕</button>
        </div>
        <div class="barrack-panel-body">
          <div class="barrack-stepper" aria-label="Jumlah unit">
            <button type="button" class="barrack-step-button" id="btn-barrack-minus" aria-label="Kurangi jumlah unit">−</button>
            <span class="barrack-quantity" id="barrack-quantity">1</span>
            <button type="button" class="barrack-step-button" id="btn-barrack-plus" aria-label="Tambah jumlah unit">+</button>
          </div>
          <button type="button" class="castle-train-button" id="btn-barrack-confirm">Konfirmasi</button>
        </div>
        <div class="castle-queue-info">
          <span class="castle-queue-count" id="barrack-queue-count">Antrean 0</span>
          <div
            class="castle-progress"
            id="barrack-progress"
            role="progressbar"
            aria-label="Progres pelatihan unit"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow="0"
          >
            <span class="castle-progress-fill" id="barrack-progress-fill"></span>
          </div>
        </div>
      </section>

      <div class="selection-bar" id="selection-bar" hidden>
        <span class="selection-count" id="selection-count">0 pasukan dipilih</span>
        <button type="button" class="selection-cancel-button" id="btn-clear-selection" aria-label="Batal pilih pasukan">✕</button>
      </div>

      <div class="game-toast" id="game-toast" role="status" aria-live="polite" hidden></div>

      <div class="game-control-hint" aria-hidden="true">
        Geser untuk kamera · Tahan lalu seret untuk kotak seleksi pasukan · Ketuk pasukan/bangunan untuk perintah
      </div>
    `;
  }

  _buildBuildPanel() {
    const grid = this.page.querySelector('#build-grid');
    if (!grid) return;

    grid.innerHTML = '';
    this.buildButtons.clear();

    for (const type of GameConfig.buildings) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'build-card';
      button.dataset.buildingType = type.id;
      button.innerHTML = `
        <span class="build-card-icon" aria-hidden="true">${esc(type.icon || '🏗️')}</span>
        <span class="build-card-body">
          <span class="build-card-name">${esc(type.name)}</span>
          <span class="build-card-cost">${esc(this._formatCost(type.cost))}</span>
          <span class="build-card-meta"></span>
        </span>
      `;
      button.addEventListener('click', () => this._selectBuilding(type.id));
      grid.appendChild(button);
      this.buildButtons.set(type.id, button);
    }
  }

  _bindControls() {
    this.page.querySelector('#btn-back-menu').addEventListener('click', () => {
      if (this.onBackToMenu) this.onBackToMenu();
    });

    const zoomIn = this.page.querySelector('[data-zoom="in"]');
    const zoomOut = this.page.querySelector('[data-zoom="out"]');
    const step = GameConfig.camera.zoomStep;

    zoomIn.addEventListener('click', () => {
      this.controller.zoomBy(1 + step);
    });
    zoomOut.addEventListener('click', () => {
      this.controller.zoomBy(1 / (1 + step));
    });

    this.page.querySelector('#btn-open-build').addEventListener('click', () => {
      this._setBuildPanelOpen(true);
    });
    this.page.querySelector('#btn-close-build').addEventListener('click', () => {
      this._setBuildPanelOpen(false);
    });
    this.page.querySelector('#btn-cancel-placement').addEventListener('click', () => {
      this._cancelPlacement();
    });

    this.page.querySelector('#btn-clear-selection').addEventListener('click', () => {
      this._clearSelection();
    });
    this.page.querySelector('#btn-close-ruin').addEventListener('click', () => {
      this._hideRuinBar();
      this._requestRender();
    });
    this.page.querySelector('#btn-repair-ruin').addEventListener('click', () => {
      this._repairSelectedRuin();
    });
    this.page.querySelector('#btn-close-castle').addEventListener('click', () => {
      this._hideCastlePanel();
      this._requestRender();
    });
    this.page.querySelector('#btn-train-worker').addEventListener('click', () => {
      this._trainCitizen();
    });
    this.page.querySelector('#btn-close-barrack').addEventListener('click', () => {
      this._hideBarrackPanel();
      this._requestRender();
    });
    this.page.querySelector('#btn-barrack-minus').addEventListener('click', () => {
      this._changeBarrackQuantity(-1);
    });
    this.page.querySelector('#btn-barrack-plus').addEventListener('click', () => {
      this._changeBarrackQuantity(1);
    });
    this.page.querySelector('#btn-barrack-confirm').addEventListener('click', () => {
      this._confirmBarrackTraining();
    });
  }

  _setBuildPanelOpen(open) {
    this.buildPanelOpen = Boolean(open);

    if (open && this.selectedBuildingType) {
      this._cancelPlacement();
    }
    if (open) {
      this._hideRuinBar();
      this._hideCastlePanel();
      this._hideBarrackPanel();
    }

    const panel = this.page?.querySelector('#build-panel');
    const toggle = this.page?.querySelector('#btn-open-build');
    if (panel) panel.hidden = !open;
    if (toggle) {
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.classList.toggle('is-open', open);
    }

    if (open) this._refreshBuildPanel();
  }

  _refreshBuildPanel() {
    if (!this.page || !this.buildingSystem || !this.player) return;

    for (const type of GameConfig.buildings) {
      const button = this.buildButtons.get(type.id);
      if (!button) continue;

      const count = this.buildingSystem.getBuildingCount(this.player.id, type.id);
      const limitReached =
        type.maxPerKingdom != null && count >= type.maxPerKingdom;
      const affordable = this.buildingSystem.canAfford(this.player.id, type.cost);

      button.disabled = !type.buildable || limitReached;
      button.classList.toggle('is-unaffordable', type.buildable && !limitReached && !affordable);
      button.classList.toggle('is-selected', this.selectedBuildingType === type.id);

      const meta = button.querySelector('.build-card-meta');
      if (meta) {
        if (!type.buildable) {
          meta.textContent = 'Bangunan utama';
        } else if (type.maxPerKingdom == null) {
          meta.textContent = `${count} dibangun · Klaim ${type.claimRadius}`;
        } else {
          meta.textContent = `${count}/${type.maxPerKingdom} · Klaim ${type.claimRadius}`;
        }
      }

      const limitText =
        type.maxPerKingdom == null ? 'tanpa batas' : `maks ${type.maxPerKingdom}`;
      button.title = `${type.name} — ${this._formatCost(type.cost)} — ${limitText}`;
    }
  }

  _selectBuilding(typeId) {
    const type = this.buildingSystem.getBuildingType(typeId);
    if (!type || !type.buildable) return;

    this.selectedBuildingType = typeId;
    this.selectedRuinId = null;
    this.preview = null;
    this._hideRuinBar();
    this._hideCastlePanel();
    this._hideBarrackPanel();
    this._setBuildPanelOpen(false);
    this._updatePlacementBar();
    this._refreshBuildPanel();
    this._requestRender();
  }

  _cancelPlacement() {
    this.selectedBuildingType = null;
    this.preview = null;
    this._updatePlacementBar();
    this._refreshBuildPanel();
    this._requestRender();
  }

  _updatePlacementBar() {
    if (!this.page) return;

    const bar = this.page.querySelector('#placement-bar');
    const toggle = this.page.querySelector('#btn-open-build');
    if (!bar) return;

    if (!this.selectedBuildingType) {
      bar.hidden = true;
      if (toggle) toggle.hidden = false;
      return;
    }

    const type = this.buildingSystem.getBuildingType(this.selectedBuildingType);
    if (!type) {
      this.selectedBuildingType = null;
      bar.hidden = true;
      if (toggle) toggle.hidden = false;
      return;
    }

    const count = this.buildingSystem.getBuildingCount(this.player.id, type.id);
    const limitText =
      type.maxPerKingdom == null
        ? `${count} dibangun`
        : `${count}/${type.maxPerKingdom} dibangun`;

    bar.hidden = false;
    if (toggle) toggle.hidden = true;

    const title = this.page.querySelector('#placement-title');
    const sub = this.page.querySelector('#placement-sub');
    if (title) title.textContent = `Bangun ${type.name}`;
    if (sub) {
      sub.textContent = `Ketuk petak valid · Klaim ${type.claimRadius} petak · ${limitText}`;
    }
  }

  _handleMapTap(point) {
    if (this.destroyed || !this.camera || !this.map) return;

    const world = this.camera.screenToWorld(point.x, point.y);
    const tileX = Math.floor(world.x / this.map.tileSize);
    const tileY = Math.floor(world.y / this.map.tileSize);

    if (tileX < 0 || tileY < 0 || tileX >= this.map.width || tileY >= this.map.height) {
      return;
    }

    if (this.buildPanelOpen) {
      this._setBuildPanelOpen(false);
    }

    if (this.selectedBuildingType) {
      this._tryPlaceAt(tileX, tileY);
      return;
    }

    // 1) Ketuk pasukan milik pemain -> pilih / toggle batal pilih.
    const ownUnit = this._findPlayerUnitAtWorld(world.x, world.y);
    if (ownUnit) {
      this._hideRuinBar();
      this._hideCastlePanel();
      this._hideBarrackPanel();
      if (this.selectedUnitIds.has(ownUnit.id) && this.selectedUnitIds.size === 1) {
        this.selectedUnitIds.delete(ownUnit.id);
      } else if (this.selectedUnitIds.has(ownUnit.id)) {
        // Jika bagian dari seleksi banyak, ketuk lagi = batalkan pilihan unit ini.
        this.selectedUnitIds.delete(ownUnit.id);
      } else {
        // Pilih satu pasukan ini (seleksi tunggal).
        this.selectedUnitIds.clear();
        this.selectedUnitIds.add(ownUnit.id);
      }
      this._syncSelectionBar();
      this._requestRender();
      return;
    }

    // 2) Jika ada pasukan terpilih, ketuk target musuh => perintah serang.
    if (this.selectedUnitIds.size > 0) {
      const enemyTarget = this._findEnemyTargetAtTile(tileX, tileY);
      if (enemyTarget) {
        const result = this.troopCommandSystem.commandAttack(
          Array.from(this.selectedUnitIds),
          enemyTarget,
          this.player.id
        );
        if (!result.ok) {
          this._toast(troopCommandReasonText(result.reason));
        }
        this._requestRender();
        return;
      }

      // 3) Tanah kosong bisa dilalui => perintah pindah.
      if (this._isPassableTile(tileX, tileY) && !this.buildingSystem.getBuildingAtTile(tileX, tileY)) {
        const result = this.troopCommandSystem.commandMove(
          Array.from(this.selectedUnitIds),
          tileX,
          tileY
        );
        if (!result.ok) {
          this._toast(troopCommandReasonText(result.reason));
        }
        this._requestRender();
        return;
      }

      // Petak tidak bisa dilalui / bukan target valid.
      this._toast(troopCommandReasonText('not_passable'));
      return;
    }

    // 4) Tidak ada seleksi pasukan: perilaku lama (pilih bangunan/reruntuhan).
    this._selectBuildingAt(tileX, tileY);
  }

  _findPlayerUnitAtWorld(worldX, worldY) {
    if (!this.unitProductionSystem || !this.map) return null;
    const units = this.unitProductionSystem.getUnits(this.player.id) || [];
    const tileSize = this.map.tileSize;
    // Radius pilih sedikit longgar agar mudah di HP.
    const pickRadius = Math.max(10, tileSize * 0.45) / tileSize; // dalam satuan tile world
    let best = null;
    let bestDist = Infinity;

    for (const unit of units) {
      const dx = worldX / tileSize - unit.px;
      const dy = worldY / tileSize - unit.py;
      const dist = Math.hypot(dx, dy);
      if (dist <= pickRadius && dist < bestDist) {
        bestDist = dist;
        best = unit;
      }
    }
    return best;
  }

  _findEnemyTargetAtTile(tileX, tileY) {
    // Prioritas: unit musuh di petak, lalu bangunan musuh di petak.
    if (this.unitProductionSystem) {
      const all = this.unitProductionSystem.getAllUnits();
      let best = null;
      let bestDist = Infinity;
      for (const unit of all) {
        if (!unit || unit.factionId === this.player.id) continue;
        const ux = Math.floor(unit.px);
        const uy = Math.floor(unit.py);
        if (ux === tileX && uy === tileY) return { kind: 'unit', id: unit.id };
        const d = Math.hypot(unit.px - (tileX + 0.5), unit.py - (tileY + 0.5));
        if (d < 0.8 && d < bestDist) {
          bestDist = d;
          best = { kind: 'unit', id: unit.id };
        }
      }
      if (best) return best;
    }

    const building = this.buildingSystem.getBuildingAtTile(tileX, tileY);
    if (building && !building.isRuin && building.ownerId !== this.player.id) {
      return { kind: 'building', id: building.id };
    }
    return null;
  }

  _isPassableTile(tileX, tileY) {
    if (!this.map) return false;
    if (tileX < 0 || tileY < 0 || tileX >= this.map.width || tileY >= this.map.height) return false;
    const terrain = this.map.terrain[tileY * this.map.width + tileX];
    const def = GameConfig.terrainTypes[terrain];
    return Boolean(def && def.walkable);
  }

  _applySelectionBox(rect) {
    if (!rect || !this.map || !this.camera || !this.unitProductionSystem) return;
    // Kotak terlalu kecil dianggap tidak sengaja.
    if (rect.width < 6 && rect.height < 6) return;
    this._hideRuinBar();
    this._hideCastlePanel();
    this._hideBarrackPanel();

    const left = rect.x;
    const right = rect.x + rect.width;
    const top = rect.y;
    const bottom = rect.y + rect.height;

    const units = this.unitProductionSystem.getUnits(this.player.id) || [];
    const picked = [];
    for (const unit of units) {
      const screen = this.camera.worldToScreen(unit.px * this.map.tileSize, unit.py * this.map.tileSize);
      if (screen.x >= left && screen.x <= right && screen.y >= top && screen.y <= bottom) {
        picked.push(unit.id);
      }
    }

    if (picked.length > 0) {
      this.selectedUnitIds = new Set(picked);
      this._syncSelectionBar();
    }
  }

  _clearSelection() {
    if (this.selectedUnitIds.size === 0) return;
    this.selectedUnitIds.clear();
    this._syncSelectionBar();
    this._requestRender();
  }

  _syncSelectionBar() {
    const bar = this.page?.querySelector('#selection-bar');
    const count = this.page?.querySelector('#selection-count');
    const n = this.selectedUnitIds.size;
    if (bar) bar.hidden = n === 0;
    if (count) count.textContent = `${n} pasukan dipilih`;
  }

  _tryPlaceAt(tileX, tileY) {
    const typeId = this.selectedBuildingType;
    const status = this.buildingSystem.getPlacementStatus(
      this.player.id,
      typeId,
      tileX,
      tileY
    );

    if (!status.anchor) return;

    this.preview = {
      x: status.anchor.x,
      y: status.anchor.y,
      width: status.anchor.width,
      height: status.anchor.height,
      anchorX: status.anchor.anchorX,
      anchorY: status.anchor.anchorY,
      claimRadius: status.type?.claimRadius || 0,
      valid: status.ok && status.affordable
    };
    this._requestRender();

    if (!status.ok) {
      this._toast(reasonText(status.reason, status));
      return;
    }
    if (!status.affordable) {
      this._toast(reasonText('insufficient_resources', status));
      return;
    }

    const result = this.buildingSystem.placeBuilding(
      this.player.id,
      typeId,
      tileX,
      tileY
    );

    if (!result.ok) {
      this.preview.valid = false;
      this._requestRender();
      this._toast(reasonText(result.reason, result));
      return;
    }

    const type = this.buildingSystem.getBuildingType(result.building.typeId);
    this.preview = null;
    this._refreshHud();
    this._refreshBuildPanel();

    const count = type
      ? this.buildingSystem.getBuildingCount(this.player.id, type.id)
      : 0;
    const limitReached =
      type && type.maxPerKingdom != null && count >= type.maxPerKingdom;

    if (limitReached) {
      this._cancelPlacement();
      this._toast(`${type.name} dibangun. Batas jumlah tercapai.`);
    } else {
      this._updatePlacementBar();
      this._toast(`${type?.name || 'Bangunan'} dibangun.`);
    }

    this._requestRender();
  }

  _selectBuildingAt(tileX, tileY) {
    const building = this.buildingSystem.getBuildingAtTile(tileX, tileY);

    if (
      building &&
      !building.isRuin &&
      building.typeId === 'castle' &&
      building.ownerId === this.player.id
    ) {
      this._hideRuinBar();
      this._hideBarrackPanel();
      this.preview = null;
      this._showCastlePanel(building);
      this._requestRender();
      return;
    }

    if (
      building &&
      !building.isRuin &&
      BARRACK_TYPE_IDS.has(building.typeId) &&
      building.ownerId === this.player.id
    ) {
      this._hideRuinBar();
      this._hideCastlePanel();
      this.preview = null;
      this._showBarrackPanel(building);
      this._requestRender();
      return;
    }

    if (building && building.isRuin) {
      const status = this.buildingSystem.getRepairStatus(building.id, this.player.id);
      this.selectedRuinId = building.id;
      this.preview = null;
      this._hideCastlePanel();
      this._hideBarrackPanel();
      this._showRuinBar(building, status);
      this._requestRender();
      return;
    }

    this._hideRuinBar();
    this._hideCastlePanel();
    this._hideBarrackPanel();
    this.preview = null;
    this._requestRender();
  }

  _showCastlePanel(building) {
    if (!this.page) return;

    const panel = this.page.querySelector('#castle-panel');
    if (!panel) return;

    this.selectedCastleId = building.id;
    panel.hidden = false;
    this._refreshCastlePanel();
  }

  _hideCastlePanel() {
    this.selectedCastleId = null;
    const panel = this.page?.querySelector('#castle-panel');
    if (panel) panel.hidden = true;
  }

  _refreshCastlePanel() {
    if (!this.page || !this.citizenProductionSystem) return;
    if (this.selectedCastleId == null) return;

    const panel = this.page.querySelector('#castle-panel');
    if (!panel || panel.hidden) return;

    const castle = this.buildingSystem.getBuildingById(this.selectedCastleId);
    if (
      !castle ||
      castle.isRuin ||
      castle.typeId !== 'castle' ||
      castle.ownerId !== this.player.id
    ) {
      this._hideCastlePanel();
      return;
    }

    const queueLength = this.citizenProductionSystem.getQueueLength(this.player.id);
    const progress = this.citizenProductionSystem.getProgress(this.player.id);
    const maxQueue = Math.max(1, Number(GameConfig.citizenQueueMax) || 5);
    const cost = Number(GameConfig.citizenCost?.food) || 30;
    const seconds = Number(GameConfig.productionTimes?.citizen) || 10;
    const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);

    const sub = this.page.querySelector('#castle-panel-sub');
    if (sub) sub.textContent = `Warga · ${cost} makanan · ${seconds} detik`;

    const count = this.page.querySelector('#castle-queue-count');
    if (count) count.textContent = `Antrean ${queueLength} / ${maxQueue}`;

    const bar = this.page.querySelector('#castle-progress');
    if (bar) bar.setAttribute('aria-valuenow', String(percent));

    const fill = this.page.querySelector('#castle-progress-fill');
    if (fill) fill.style.width = `${percent}%`;
  }

  _trainCitizen() {
    if (!this.citizenProductionSystem) return;

    const result = this.citizenProductionSystem.enqueue(this.player.id);
    if (!result.ok) {
      this._toast(citizenReasonText(result.reason));
      return;
    }

    this._refreshHud();
    this._refreshCastlePanel();
    this._toast('Warga masuk antrean.');
  }

  _showBarrackPanel(building) {
    if (!this.page) return;

    const panel = this.page.querySelector('#barrack-panel');
    if (!panel) return;

    this.selectedBarrackId = building.id;
    this.barrackQuantity = 1;
    panel.hidden = false;
    this._refreshBarrackPanel();
  }

  _hideBarrackPanel() {
    this.selectedBarrackId = null;
    this.barrackQuantity = 1;
    const panel = this.page?.querySelector('#barrack-panel');
    if (panel) panel.hidden = true;
  }

  _refreshBarrackPanel() {
    if (!this.page || !this.unitProductionSystem) return;
    if (this.selectedBarrackId == null) return;

    const panel = this.page.querySelector('#barrack-panel');
    if (!panel || panel.hidden) return;

    const building = this.buildingSystem.getBuildingById(this.selectedBarrackId);
    if (
      !building ||
      building.isRuin ||
      !BARRACK_TYPE_IDS.has(building.typeId) ||
      building.ownerId !== this.player.id
    ) {
      this._hideBarrackPanel();
      return;
    }

    const type = this.buildingSystem.getBuildingType(building.typeId);
    const training = this.unitProductionSystem.getTrainingInfo(
      this.player.id,
      building.id
    );
    const queueLength = this.unitProductionSystem.getQueueLength(building.id);
    const progress = this.unitProductionSystem.getProgress(building.id);
    const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
    const unitName = this._unitName(training);
    const costText = training ? this._formatCost(training.cost) : '-';
    const seconds = training ? training.duration : 0;

    const title = this.page.querySelector('#barrack-panel-title');
    if (title) {
      title.textContent = `${type?.icon || ''} ${type?.name || 'Barak'}`.trim();
    }

    const sub = this.page.querySelector('#barrack-panel-sub');
    if (sub) {
      sub.textContent = `${unitName} · ${costText} · ${seconds} detik`;
    }

    const quantity = this.page.querySelector('#barrack-quantity');
    if (quantity) quantity.textContent = String(this.barrackQuantity);

    const count = this.page.querySelector('#barrack-queue-count');
    if (count) count.textContent = `Antrean ${queueLength}`;

    const bar = this.page.querySelector('#barrack-progress');
    if (bar) bar.setAttribute('aria-valuenow', String(percent));

    const fill = this.page.querySelector('#barrack-progress-fill');
    if (fill) fill.style.width = `${percent}%`;

    const minus = this.page.querySelector('#btn-barrack-minus');
    if (minus) minus.disabled = this.barrackQuantity <= 1;
  }

  _changeBarrackQuantity(delta) {
    if (this.selectedBarrackId == null) return;
    const next = Math.floor(this.barrackQuantity + delta);
    this.barrackQuantity = Math.min(999, Math.max(1, next));
    this._refreshBarrackPanel();
  }

  _confirmBarrackTraining() {
    if (!this.unitProductionSystem || this.selectedBarrackId == null) return;

    const quantity = this.barrackQuantity;
    const result = this.unitProductionSystem.enqueue(
      this.player.id,
      this.selectedBarrackId,
      quantity
    );

    if (!result.ok) {
      this._toast(barrackReasonText(result.reason));
      return;
    }

    const training = this.unitProductionSystem.getTrainingInfo(
      this.player.id,
      this.selectedBarrackId
    );
    const unitName = this._unitName(training);
    this.barrackQuantity = 1;
    this._refreshHud();
    this._toast(`${quantity} ${unitName} masuk antrean.`);
  }

  _unitName(training) {
    if (!training) return 'Unit';
    const fixed = BASIC_UNIT_NAMES[training.unitTypeId];
    if (fixed) return fixed;

    const kingdom = GameConfig.kingdoms.find(
      (entry) => entry.id === this.player?.kingdomId
    );
    if (
      kingdom &&
      kingdom.specialUnit === training.unitTypeId &&
      kingdom.specialUnitName
    ) {
      return kingdom.specialUnitName;
    }
    return 'Unit khusus';
  }

  _showRuinBar(building, status) {
    if (!this.page) return;

    const bar = this.page.querySelector('#ruin-bar');
    const title = this.page.querySelector('#ruin-title');
    const sub = this.page.querySelector('#ruin-sub');
    const repairButton = this.page.querySelector('#btn-repair-ruin');
    if (!bar || !title || !sub || !repairButton) return;

    const type = status.type;
    const costText = this._formatCost(status.cost);

    bar.hidden = false;
    title.textContent = `Reruntuhan ${type?.name || 'Bangunan'}`;

    if (!status.ok) {
      sub.textContent = reasonText(status.reason, status);
      repairButton.disabled = true;
    } else if (!status.affordable) {
      sub.textContent = `Biaya perbaikan: ${costText}. Sumber daya belum cukup.`;
      repairButton.disabled = true;
    } else {
      sub.textContent = `Perbaiki / ambil alih dengan biaya 50%: ${costText}`;
      repairButton.disabled = false;
    }

    repairButton.textContent = `Perbaiki · ${costText}`;
  }

  _repairSelectedRuin() {
    if (this.selectedRuinId == null) return;

    const result = this.buildingSystem.repairRuin(
      this.selectedRuinId,
      this.player.id
    );

    if (!result.ok) {
      this._toast(reasonText(result.reason, result));
      return;
    }

    const type = this.buildingSystem.getBuildingType(result.building.typeId);
    this._hideRuinBar();
    this._refreshHud();
    this._refreshBuildPanel();
    this._requestRender();
    this._toast(`${type?.name || 'Bangunan'} berhasil diperbaiki.`);
  }

  _hideRuinBar() {
    this.selectedRuinId = null;
    const bar = this.page?.querySelector('#ruin-bar');
    if (bar) bar.hidden = true;
  }

  _refreshHud() {
    if (!this.page || !this.player) return;

    for (const element of this.page.querySelectorAll('[data-resource-value]')) {
      const resource = element.dataset.resourceValue;
      if (!resource) continue;
      element.textContent = this.player.resources[resource] ?? 0;
    }

    const pop = this.page.querySelector('#hud-pop-value');
    if (pop) {
      pop.textContent = `${this.player.population} / ${this.player.populationCap}`;
    }

    this._refreshCastlePanel();
    this._refreshBarrackPanel();
  }

  _formatCost(cost) {
    const entries = Object.entries(cost || {})
      .filter(([, amount]) => Number(amount) > 0)
      .map(([resource, amount]) => `${amount} ${RESOURCE_LABELS[resource] || resource}`);

    return entries.length > 0 ? entries.join(', ') : 'Gratis';
  }

  _toast(message) {
    if (!this.page || !message) return;

    const toast = this.page.querySelector('#game-toast');
    if (!toast) return;

    toast.textContent = message;
    toast.hidden = false;

    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastTimer = null;
      if (!this.destroyed && toast) toast.hidden = true;
    }, 2200);
  }

  _watchResize() {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this._handleResize());
      this.resizeObserver.observe(this.canvas);
    }
    window.addEventListener('resize', this._onWindowResize);
  }

  _handleResize() {
    if (this.destroyed || !this.renderer || !this.camera) return;
    this.renderer.resize();
    this.camera.setViewport(this.renderer.cssWidth, this.renderer.cssHeight);
    this._requestRender();
  }

  _onGameTick(dt) {
    // Hook untuk logika game per tick (ekonomi, AI, pasukan, dll.)
    // Saat ini kosong - sistem lain akan mendaftarkan update via gameLoop.registerUpdate()
    // dt dalam detik (fixed timestep)
  }

  _setupTickCounter() {
    if (!GameConfig.gameLoop?.showTickCounter) return;
    if (!this.page) return;

    const counter = document.createElement('div');
    counter.id = 'tick-counter';
    counter.className = 'tick-counter';
    counter.setAttribute('aria-live', 'polite');
    counter.textContent = 'Tick: 0 | TPS: 0/20';
    this.page.appendChild(counter);
    this.tickCounterElement = counter;

    // Update counter setiap frame render (bukan setiap tick)
    this._updateTickCounter();
  }

  _updateTickCounter() {
    if (!this.tickCounterElement || !this.gameLoop) return;

    const stats = this.gameLoop.getStats();
    this.tickCounterElement.textContent = `Tick: ${stats.tickCount} | TPS: ${stats.currentTPS}/${stats.targetTPS}`;

    if (!this.destroyed) {
      requestAnimationFrame(() => this._updateTickCounter());
    }
  }

  _requestRender() {
    if (this.destroyed || this.frameId !== null) return;
    this.frameId = requestAnimationFrame(() => {
      this.frameId = null;
      if (!this.destroyed && this.renderer && this.camera) {
        this.renderer.draw(this.camera, this.preview, {
          selectedUnitIds: this.selectedUnitIds,
          selectionBox: this.selectionBox
        });
      }
    });
  }
}

function reasonText(reason, info = {}) {
  switch (reason) {
    case 'unknown_building':
      return 'Jenis bangunan tidak dikenal.';
    case 'unknown_faction':
      return 'Kerajaan pemilik bangunan tidak ditemukan.';
    case 'not_buildable':
      return 'Bangunan ini tidak dapat dibangun.';
    case 'limit_reached':
      return 'Batas jumlah bangunan ini sudah tercapai.';
    case 'map_edge':
      return 'Terlalu dekat dengan batas peta.';
    case 'blocked_terrain':
      return 'Tidak dapat dibangun di Gunung atau Tumpukan Batu Besar.';
    case 'occupied':
      return 'Petak sudah ditempati bangunan lain.';
    case 'resource_occupied':
      return 'Petak berisi sumber daya alam.';
    case 'enemy_territory':
      return 'Tidak boleh dibangun di wilayah kerajaan musuh.';
    case 'need_own_territory':
      return 'Bangunan ini wajib dibangun di wilayah kerajaan sendiri.';
    case 'house_too_close':
      return `Rumah harus berjarak minimal ${HOUSE_MIN_DISTANCE} petak dari rumah lain.`;
    case 'need_swamp':
      return 'Pertanian harus dibangun dekat rawa.';
    case 'need_near_terrain':
      return 'Medan di sekitar tidak memenuhi syarat bangunan ini.';
    case 'need_near_resource':
      return `Bangunan ini harus dekat ${RESOURCE_NEAR_LABELS[info.resourceType] || 'sumber daya yang sesuai'}.`;
    case 'insufficient_resources':
      return 'Sumber daya tidak cukup untuk membangun atau memperbaiki.';
    case 'not_ruin':
      return 'Bangunan ini bukan reruntuhan.';
    case 'already_ruin':
      return 'Bangunan ini sudah menjadi reruntuhan.';
    case 'not_found':
      return 'Bangunan tidak ditemukan.';
    default:
      return 'Tidak dapat dilakukan di lokasi ini.';
  }
}

function citizenReasonText(reason) {
  const cost = Number(GameConfig.citizenCost?.food) || 30;
  const maxQueue = Math.max(1, Number(GameConfig.citizenQueueMax) || 5);

  switch (reason) {
    case 'population_cap':
      return 'Batas populasi tercapai (termasuk antrean).';
    case 'queue_full':
      return `Antrean warga penuh (maksimal ${maxQueue}).`;
    case 'insufficient_food':
      return `Makanan tidak cukup (butuh ${cost}).`;
    case 'no_castle':
      return 'Kastil tidak ditemukan.';
    default:
      return 'Warga belum dapat dipesan.';
  }
}

function barrackReasonText(reason) {
  switch (reason) {
    case 'population_cap':
      return 'Batas populasi penuh (termasuk antrean).';
    case 'insufficient_resources':
      return 'Makanan/bahan tidak cukup.';
    case 'not_found':
      return 'Barak tidak ditemukan.';
    case 'not_owner':
      return 'Barak ini bukan milikmu.';
    case 'unknown_unit':
      return 'Jenis unit barak tidak dikenal.';
    case 'invalid_count':
      return 'Jumlah unit tidak valid.';
    default:
      return 'Unit belum dapat dipesan.';
  }
}

function troopCommandReasonText(reason) {
  switch (reason) {
    case 'not_passable':
      return 'Tujuan tidak bisa dilalui.';
    case 'not_reachable':
      return 'Tujuan tidak terjangkau.';
    case 'target_missing':
      return 'Target tidak ada.';
    case 'not_enemy':
      return 'Target bukan musuh.';
    case 'no_units':
      return 'Tidak ada pasukan yang dipilih.';
    default:
      return 'Perintah tidak dapat dilakukan.';
  }
}

function crest(id) {
  const map = { banteng: '🐂', sawit: '🌴', solo: '🪵', dpr: '🐀', unity: '✊' };
  return map[id] || '⚑';
}

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
