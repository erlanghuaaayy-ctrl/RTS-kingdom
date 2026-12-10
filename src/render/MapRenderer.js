/**
 * Render: MapRenderer
 * Menggambar peta, wilayah kerajaan, sumber daya, bangunan, reruntuhan,
 * dan warga ke canvas. Logika aturan tetap berada di src/core/.
 *
 * Catatan: seluruh warna dan angka visual diambil dari
 * src/config/gameConfig.js.
 */
import { GameConfig } from '../config/gameConfig.js';

const TERRAIN_COLORS = GameConfig.terrainTypes.map((terrain) => terrain.color);
const TERRAIN_DETAIL_COLORS = GameConfig.terrainTypes.map((terrain) => terrain.detailColor);
const TERRAIN_IDS = GameConfig.terrainTypes.map((terrain) => terrain.id);
const BUILDING_TYPES = new Map(GameConfig.buildings.map((type) => [type.id, type]));
const KINGDOMS_BY_ID = new Map(GameConfig.kingdoms.map((kingdom) => [kingdom.id, kingdom]));

export class MapRenderer {
  constructor(canvas, { map, buildingSystem, factions, workerSystem, unitProductionSystem, combatSystem }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.map = map;
    this.buildingSystem = buildingSystem;
    this.workerSystem = workerSystem;
    this.unitProductionSystem = unitProductionSystem || null;
    this.combatSystem = combatSystem || null;
    this.factions = Array.isArray(factions) ? factions : [];
    this.factionById = new Map(this.factions.map((faction) => [faction.id, faction]));
    this.tileSize = map.tileSize || GameConfig.tileSize;
    this.cssWidth = 1;
    this.cssHeight = 1;
    this.dpr = 1;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width);
    const cssHeight = Math.max(1, rect.height);
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      GameConfig.render.maxDevicePixelRatio
    );
    const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
    const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }

    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.dpr = dpr;

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  draw(camera, preview = null, options = {}) {
    const { selectedUnitIds = null, selectionBox = null } = options;
    const ctx = this.ctx;
    const tile = this.tileSize;
    const map = this.map;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = GameConfig.render.backgroundColor;
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    const view = camera.getVisibleWorldRect();
    const startX = Math.max(0, Math.floor(view.left / tile));
    const endX = Math.min(map.width - 1, Math.ceil(view.right / tile));
    const startY = Math.max(0, Math.floor(view.top / tile));
    const endY = Math.min(map.height - 1, Math.ceil(view.bottom / tile));

    ctx.save();
    ctx.translate(this.cssWidth / 2, this.cssHeight / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    const showDetails = tile * camera.zoom >= GameConfig.render.tileDetailMinPixels;

    for (let y = startY; y <= endY; y++) {
      const row = y * map.width;
      for (let x = startX; x <= endX; x++) {
        const terrainIndex = map.terrain[row + x];
        const px = x * tile;
        const py = y * tile;

        ctx.fillStyle = TERRAIN_COLORS[terrainIndex] || '#000';
        // +0.5 mencegah garis tipis di antara petak saat kamera di-fractional-kan.
        ctx.fillRect(px, py, tile + 0.5, tile + 0.5);

        if (showDetails) {
          ctx.fillStyle = TERRAIN_DETAIL_COLORS[terrainIndex] || '#000';
          drawTerrainDetail(
            ctx,
            TERRAIN_IDS[terrainIndex],
            px,
            py,
            tile,
            hash2(x, y)
          );
        }
      }
    }

    this._drawTerritory(ctx, camera, view);
    this._drawResources(ctx, view);
    this._drawBuildings(ctx, view);
    this._drawWorkers(ctx, view);
    this._drawUnits(ctx, view, selectedUnitIds);
    this._drawHealthBars(ctx, view);

    ctx.strokeStyle = 'rgba(6, 9, 7, 0.7)';
    ctx.lineWidth = Math.max(2, 6 / camera.zoom);
    ctx.strokeRect(0, 0, map.width * tile, map.height * tile);

    if (preview) this._drawPlacementPreview(ctx, preview, camera);

    ctx.restore();

    // Kotak seleksi pasukan (koordinat layar CSS).
    if (selectionBox) {
      this._drawSelectionBox(ctx, selectionBox);
    }
  }

  // -------------------------------------------------------------------------
  // Wilayah kerajaan
  // -------------------------------------------------------------------------

  _drawTerritory(ctx, camera, view) {
    const system = this.buildingSystem;
    if (!system || !system.territory) return;

    const map = this.map;
    const territory = system.territory;
    const tile = this.tileSize;
    const startX = Math.max(0, Math.floor(view.left / tile));
    const endX = Math.min(map.width - 1, Math.ceil(view.right / tile));
    const startY = Math.max(0, Math.floor(view.top / tile));
    const endY = Math.min(map.height - 1, Math.ceil(view.bottom / tile));

    const tintColors = this.factions.map((faction) =>
      hexToRgba(faction.color, GameConfig.render.territoryTintAlpha)
    );
    const borderColors = this.factions.map((faction) =>
      hexToRgba(faction.color, GameConfig.render.territoryBorderAlpha)
    );

    // Tint wilayah agar batas kerajaan terlihat jelas di atas medan.
    for (let y = startY; y <= endY; y++) {
      const row = y * map.width;
      for (let x = startX; x <= endX; x++) {
        const owner = territory[row + x];
        if (owner < 0) continue;
        ctx.fillStyle = tintColors[owner] || 'rgba(255,255,255,0.12)';
        ctx.fillRect(x * tile, y * tile, tile + 0.5, tile + 0.5);
      }
    }

    ctx.save();
    ctx.lineWidth = Math.max(
      1,
      GameConfig.render.territoryBorderWidth / Math.max(0.1, camera.zoom)
    );

    // Garis batas hanya digambar pada sisi yang berbatasan dengan pemilik lain.
    for (let y = startY; y <= endY; y++) {
      const row = y * map.width;
      for (let x = startX; x <= endX; x++) {
        const index = row + x;
        const owner = territory[index];
        if (owner < 0) continue;

        const px = x * tile;
        const py = y * tile;
        let hasEdge = false;

        ctx.beginPath();
        if (x === 0 || territory[index - 1] !== owner) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + tile);
          hasEdge = true;
        }
        if (x === map.width - 1 || territory[index + 1] !== owner) {
          ctx.moveTo(px + tile, py);
          ctx.lineTo(px + tile, py + tile);
          hasEdge = true;
        }
        if (y === 0 || territory[index - map.width] !== owner) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + tile, py);
          hasEdge = true;
        }
        if (y === map.height - 1 || territory[index + map.width] !== owner) {
          ctx.moveTo(px, py + tile);
          ctx.lineTo(px + tile, py + tile);
          hasEdge = true;
        }

        if (hasEdge) {
          ctx.strokeStyle = borderColors[owner] || 'rgba(255,255,255,0.5)';
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Sumber daya alam
  // -------------------------------------------------------------------------

  _drawResources(ctx, view) {
    const tile = this.tileSize;
    const margin = tile * 2.5;

    for (const resource of this.map.resources) {
      if (resource.remaining <= 0) continue;

      const px = resource.x * tile;
      const py = resource.y * tile;
      if (
        px + tile < view.left - margin ||
        px > view.right + margin ||
        py + tile < view.top - margin ||
        py > view.bottom + margin
      ) {
        continue;
      }

      drawResource(ctx, resource, px, py, tile, hash2(resource.x, resource.y));
    }
  }

  // -------------------------------------------------------------------------
  // Bangunan & reruntuhan
  // -------------------------------------------------------------------------

  _drawBuildings(ctx, view) {
    const system = this.buildingSystem;
    if (!system) return;

    const tile = this.tileSize;
    const margin = tile * 4;

    for (const building of system.buildings) {
      const px = building.x * tile;
      const py = building.y * tile;
      const pw = building.width * tile;
      const ph = building.height * tile;

      if (
        px + pw < view.left - margin ||
        px > view.right + margin ||
        py + ph < view.top - margin ||
        py > view.bottom + margin
      ) {
        continue;
      }

      if (building.isRuin) {
        drawRuin(ctx, px, py, pw, ph, hash2(building.x, building.y));
        continue;
      }

      const faction = building.ownerId ? this.factionById.get(building.ownerId) : null;
      const color = faction?.color || '#888888';
      const type = BUILDING_TYPES.get(building.typeId);

      switch (building.typeId) {
        case 'castle':
          drawCastle(ctx, color, Boolean(faction?.isPlayer), px, py, pw, ph);
          break;
        case 'house':
          drawHouse(ctx, px, py, pw, ph, color);
          break;
        case 'woodcutterHut':
          drawResourceHut(ctx, px, py, pw, ph, color, 'wood');
          break;
        case 'stoneMinerHut':
          drawResourceHut(ctx, px, py, pw, ph, color, 'stone');
          break;
        case 'goldMinerHut':
          drawResourceHut(ctx, px, py, pw, ph, color, 'gold');
          break;
        case 'ironMinerHut':
          drawResourceHut(ctx, px, py, pw, ph, color, 'iron');
          break;
        case 'archerBarrack':
          drawBarrack(ctx, px, py, pw, ph, color, 'archer');
          break;
        case 'swordsmanBarrack':
          drawBarrack(ctx, px, py, pw, ph, color, 'swordsman');
          break;
        case 'cavalryBarrack':
          drawBarrack(ctx, px, py, pw, ph, color, 'cavalry');
          break;
        case 'specialBarrack':
          drawBarrack(ctx, px, py, pw, ph, color, 'special');
          break;
        case 'statue': {
          const kingdom = KINGDOMS_BY_ID.get(faction?.kingdomId);
          drawStatue(ctx, px, py, pw, ph, color, kingdom?.statueStyle || 'fist');
          break;
        }
        case 'warehouse':
          drawWarehouse(ctx, px, py, pw, ph, color);
          break;
        case 'farm':
          drawFarm(ctx, px, py, pw, ph, color);
          break;
        case 'watchtower':
          drawWatchtower(ctx, px, py, pw, ph, color);
          break;
        default:
          drawGenericBuilding(ctx, px, py, pw, ph, color, type?.name || '?');
      }
    }
  }

  _drawWorkers(ctx, view) {
    const tile = this.tileSize;
    const margin = tile * 4;

    if (!this.workerSystem) return;

    for (const faction of this.factions) {
      const workers = this.workerSystem.getWorkers(faction.id);
      if (!workers || workers.length === 0) continue;

      for (const worker of workers) {
        // Gunakan posisi visual (px, py) untuk interpolasi halus
        const wx = worker.px * tile;
        const wy = worker.py * tile;
        if (
          wx + tile >= view.left - margin &&
          wx <= view.right + margin &&
          wy + tile >= view.top - margin &&
          wy <= view.bottom + margin
        ) {
          drawWorker(ctx, faction.color, wx, wy, tile);
        }
      }
    }
  }

  _drawUnits(ctx, view, selectedUnitIds = null) {
    const tile = this.tileSize;
    const margin = tile * 4;

    if (!this.unitProductionSystem) return;

    for (const faction of this.factions) {
      const units = this.unitProductionSystem.getUnits(faction.id);
      if (!units || units.length === 0) continue;

      for (const unit of units) {
        const ux = unit.px * tile;
        const uy = unit.py * tile;
        if (
          ux + tile >= view.left - margin &&
          ux <= view.right + margin &&
          uy + tile >= view.top - margin &&
          uy <= view.bottom + margin
        ) {
          const selected = Boolean(selectedUnitIds && selectedUnitIds.has(unit.id));
          drawUnit(ctx, unit.unitTypeId, faction.color, ux, uy, tile, selected);
        }
      }
    }
  }

  _drawSelectionBox(ctx, box) {
    if (!box) return;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = 'rgba(80, 200, 120, 0.12)';
    ctx.strokeStyle = 'rgba(120, 255, 160, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(box.x, box.y, box.width, box.height);
    ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.width, box.height);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Pratinjau penempatan
  // -------------------------------------------------------------------------

  _drawPlacementPreview(ctx, preview, camera) {
    const tile = this.tileSize;
    const px = preview.x * tile;
    const py = preview.y * tile;
    const pw = preview.width * tile;
    const ph = preview.height * tile;
    const valid = Boolean(preview.valid);

    ctx.save();
    ctx.fillStyle = valid
      ? GameConfig.render.placementValidFill
      : GameConfig.render.placementInvalidFill;
    ctx.fillRect(px, py, pw, ph);

    ctx.strokeStyle = valid
      ? GameConfig.render.placementValidStroke
      : GameConfig.render.placementInvalidStroke;
    ctx.lineWidth = Math.max(1.5, 2 / Math.max(0.1, camera.zoom));
    ctx.setLineDash([6 / Math.max(0.1, camera.zoom), 4 / Math.max(0.1, camera.zoom)]);
    ctx.strokeRect(px, py, pw, ph);

    const claimRadius = Number(preview.claimRadius) || 0;
    if (claimRadius > 0) {
      const centerX = (Number(preview.anchorX) + 0.5) * tile;
      const centerY = (Number(preview.anchorY) + 0.5) * tile;
      ctx.beginPath();
      ctx.arc(centerX, centerY, claimRadius * tile, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawHealthBars(ctx, view) {
    if (!this.combatSystem) return;

    const tile = this.tileSize;
    const margin = tile * 4;

    const bars = this.combatSystem.getHealthBars();
    if (!bars || bars.length === 0) return;

    for (const bar of bars) {
      const wx = bar.px * tile;
      const wy = bar.py * tile;

      // Culling
      if (
        wx + tile < view.left - margin ||
        wx > view.right + margin ||
        wy + tile < view.top - margin ||
        wy > view.bottom + margin
      ) {
        continue;
      }

      const ratio = bar.maxHp > 0 ? Math.min(1, Math.max(0, bar.hp / bar.maxHp)) : 0;
      if (ratio >= 1) continue; // HP penuh tidak ditampilkan

      // Bar HP tipis di atas unit/bangunan.
      const barWidth = tile * 0.8;
      const barHeight = Math.max(2, tile * 0.08);
      const barX = wx + (tile - barWidth) / 2;
      const barY = wy - barHeight - 2;

      // Background
      ctx.fillStyle = GameConfig.ui.healthBarBg || '#2C2C2C';
      ctx.fillRect(barX, barY, barWidth, barHeight);

      // Foreground (merah untuk musuh, hijau untuk sendiri - kita pakai merah untuk semua terluka)
      ctx.fillStyle = GameConfig.ui.healthBarFg || '#E74C3C';
      ctx.fillRect(barX, barY, barWidth * ratio, barHeight);

      // Border tipis
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(barX + 0.5, barY + 0.5, barWidth - 1, barHeight - 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Gambar medan
// ---------------------------------------------------------------------------

function drawTerrainDetail(ctx, terrainId, px, py, tile, h) {
  if (terrainId === 'grass') {
    if (h < 0.76) return;
    const size = Math.max(1, tile * 0.055);
    ctx.fillRect(px + tile * (0.22 + h * 0.5), py + tile * (0.3 + h * 0.35), size, size * 2);
    if (h > 0.9) {
      ctx.fillRect(px + tile * 0.32, py + tile * 0.68, size * 1.5, size);
    }
    return;
  }

  if (terrainId === 'forest') {
    const size = tile * 0.24;
    ctx.fillRect(px + tile * 0.18, py + tile * 0.28, size, size * 1.3);
    ctx.fillRect(px + tile * 0.52, py + tile * 0.46, size * 0.85, size);
    return;
  }

  if (terrainId === 'swamp') {
    ctx.fillRect(px + tile * 0.14, py + tile * (0.3 + h * 0.25), tile * 0.72, Math.max(1, tile * 0.055));
    ctx.fillRect(px + tile * 0.32, py + tile * (0.64 + h * 0.12), tile * 0.42, Math.max(1, tile * 0.045));
    return;
  }

  if (terrainId === 'mountain') {
    ctx.beginPath();
    ctx.moveTo(px + tile * 0.5, py + tile * 0.12);
    ctx.lineTo(px + tile * (0.78 + h * 0.08), py + tile * 0.84);
    ctx.lineTo(px + tile * (0.16 + h * 0.08), py + tile * 0.84);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (terrainId === 'rock_pile') {
    const size = tile * 0.22;
    ctx.fillRect(px + tile * 0.18, py + tile * 0.5, size * 1.4, size);
    ctx.fillRect(px + tile * 0.5, py + tile * (0.34 + h * 0.12), size, size * 1.2);
  }
}

// ---------------------------------------------------------------------------
// Gambar sumber daya
// ---------------------------------------------------------------------------

function drawResource(ctx, resource, px, py, tile, h) {
  if (resource.type === 'tree') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fillRect(px + tile * 0.24, py + tile * 0.78, tile * 0.5, tile * 0.12);

    ctx.fillStyle = '#51301a';
    ctx.fillRect(px + tile * 0.45, py + tile * 0.55, tile * 0.12, tile * 0.26);

    ctx.fillStyle = '#2f6b2d';
    ctx.beginPath();
    ctx.moveTo(px + tile * 0.5, py + tile * 0.06);
    ctx.lineTo(px + tile * 0.85, py + tile * 0.66);
    ctx.lineTo(px + tile * 0.15, py + tile * 0.66);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#438a39';
    ctx.beginPath();
    ctx.moveTo(px + tile * 0.5, py + tile * 0.16);
    ctx.lineTo(px + tile * (0.62 + h * 0.08), py + tile * 0.52);
    ctx.lineTo(px + tile * 0.38, py + tile * 0.52);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (resource.type === 'stone') {
    drawRockCluster(ctx, px, py, tile, '#8f9696', '#c1c6c4', h);
    return;
  }

  if (resource.type === 'iron') {
    drawRockCluster(ctx, px, py, tile, '#62696d', '#8d9598', h);
    ctx.fillStyle = '#d4863a';
    ctx.fillRect(px + tile * 0.5, py + tile * 0.42, tile * 0.26, tile * 0.08);
    ctx.fillStyle = '#b26a27';
    ctx.fillRect(px + tile * 0.42, py + tile * 0.58, tile * 0.2, tile * 0.07);
    return;
  }

  if (resource.type === 'gold') {
    drawRockCluster(ctx, px, py, tile, '#8a762d', '#d7bd4e', h);
    ctx.fillStyle = '#f5d95c';
    drawCircle(ctx, px + tile * 0.4, py + tile * 0.45, tile * 0.09);
    drawCircle(ctx, px + tile * 0.62, py + tile * 0.58, tile * 0.07);
    ctx.fillStyle = '#fff3b0';
    drawCircle(ctx, px + tile * 0.5, py + tile * 0.35, tile * 0.035);
  }
}

function drawRockCluster(ctx, px, py, tile, dark, light, h) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fillRect(px + tile * 0.2, py + tile * 0.78, tile * 0.6, tile * 0.1);

  ctx.fillStyle = dark;
  drawCircle(ctx, px + tile * (0.34 + h * 0.05), py + tile * 0.62, tile * 0.22);
  drawCircle(ctx, px + tile * 0.66, py + tile * (0.54 + h * 0.08), tile * 0.18);

  ctx.fillStyle = light;
  drawCircle(ctx, px + tile * 0.32, py + tile * 0.54, tile * 0.08);
  drawCircle(ctx, px + tile * 0.63, py + tile * 0.47, tile * 0.06);
}

// ---------------------------------------------------------------------------
// Gambar kastil & warga
// ---------------------------------------------------------------------------

function drawCastle(ctx, color, isPlayer, px, py, pw, ph) {
  const wallDark = shade(color, -0.5);
  const wallMid = shade(color, -0.3);
  const wallLight = shade(color, 0.12);
  const trim = '#e0c176';

  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(px + pw * 0.06, py + ph * 0.14, pw * 0.9, ph * 0.82);

  // Dinding luar
  ctx.fillStyle = wallDark;
  ctx.fillRect(px + pw * 0.08, py + ph * 0.2, pw * 0.84, ph * 0.72);
  ctx.fillStyle = wallMid;
  ctx.fillRect(px + pw * 0.14, py + ph * 0.28, pw * 0.72, ph * 0.56);

  // Menara sudut
  ctx.fillStyle = wallLight;
  const tower = pw * 0.2;
  ctx.fillRect(px + pw * 0.04, py + ph * 0.14, tower, tower);
  ctx.fillRect(px + pw - pw * 0.04 - tower, py + ph * 0.14, tower, tower);
  ctx.fillRect(px + pw * 0.04, py + ph * 0.76, tower, tower * 0.8);
  ctx.fillRect(px + pw - pw * 0.04 - tower, py + ph * 0.76, tower, tower * 0.8);

  // Gerbang
  ctx.fillStyle = '#2a2018';
  ctx.fillRect(px + pw * 0.42, py + ph * 0.58, pw * 0.16, ph * 0.34);

  // Bendera
  ctx.fillStyle = trim;
  ctx.fillRect(px + pw * 0.49, py + ph * 0.02, Math.max(1, pw * 0.02), ph * 0.28);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.51, py + ph * 0.03);
  ctx.lineTo(px + pw * 0.72, py + ph * 0.1);
  ctx.lineTo(px + pw * 0.51, py + ph * 0.17);
  ctx.closePath();
  ctx.fill();

  if (isPlayer) {
    ctx.strokeStyle = 'rgba(255, 240, 190, 0.85)';
    ctx.lineWidth = Math.max(1, pw * 0.025);
    ctx.strokeRect(px + pw * 0.04, py + ph * 0.12, pw * 0.92, ph * 0.82);
  }
}

function drawWorker(ctx, color, px, py, tile) {
  const cx = px + tile * 0.5;
  const cy = py + tile * 0.54;
  const body = tile * 0.26;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + body * 0.72, body * 0.75, body * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = shade(color, -0.35);
  ctx.fillRect(cx - body / 2, cy, body, body * 0.9);
  ctx.fillStyle = shade(color, 0.2);
  ctx.fillRect(cx - body * 0.36, cy - body * 0.08, body * 0.72, body * 0.5);

  ctx.fillStyle = '#f0d3a5';
  drawCircle(ctx, cx, cy - body * 0.38, body * 0.3);
}

function drawUnit(ctx, unitTypeId, factionColor, px, py, tile, selected = false) {
  const visual = GameConfig.unitVisuals?.[unitTypeId] || {};
  const color = visual.color || factionColor;
  const shape = visual.shape || 'melee';
  // px/py sudah berupa titik tengah petak (unit.px/unit.py * tile).
  // Jangan tambah setengah petak lagi agar sprite sejajar dengan posisi logis
  // dan ketukan pada sprite memilih unit yang benar.
  const cx = px;
  const cy = py + tile * 0.04;
  const size = tile * 0.24;

  if (selected) {
    ctx.save();
    ctx.strokeStyle = 'rgba(140, 255, 170, 0.98)';
    ctx.lineWidth = Math.max(1.2, tile * 0.05);
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.85, size * 1.35, size * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(120, 255, 160, 0.12)';
    ctx.fill();
    ctx.restore();
  }

  // Bayangan dan cincin warna kerajaan agar pemilik mudah dikenali.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.85, size * 0.9, size * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = factionColor;
  ctx.lineWidth = Math.max(1, tile * 0.045);
  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.85, size * 0.95, size * 0.42, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (shape === 'cavalry' || shape === 'beast') {
    // Tubuh tunggangan/rakasa (lebih besar), lalu penunggang di atasnya.
    const bodyW = shape === 'beast' ? size * 1.1 : size * 1.2;
    ctx.fillStyle = shade(color, -0.3);
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.1, bodyW, size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    if (shape === 'beast') {
      // Tanduk sederhana.
      ctx.fillStyle = '#f0e6d2';
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.55, cy - size * 0.32);
      ctx.lineTo(cx - size * 0.8, cy - size * 0.85);
      ctx.lineTo(cx - size * 0.3, cy - size * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + size * 0.55, cy - size * 0.32);
      ctx.lineTo(cx + size * 0.8, cy - size * 0.85);
      ctx.lineTo(cx + size * 0.3, cy - size * 0.5);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = color;
    drawCircle(ctx, cx, cy - size * 0.5, size * 0.34);
    ctx.fillStyle = '#f0d3a5';
    drawCircle(ctx, cx, cy - size * 0.6, size * 0.2);
    return;
  }

  if (shape === 'siege') {
    ctx.fillStyle = shade(color, -0.35);
    ctx.fillRect(cx - size * 0.7, cy - size * 0.15, size * 1.4, size * 0.7);
    ctx.fillStyle = color;
    ctx.fillRect(cx - size * 0.45, cy - size * 0.7, size * 0.9, size * 0.6);
    ctx.strokeStyle = '#2a2018';
    ctx.lineWidth = Math.max(1, tile * 0.035);
    ctx.beginPath();
    ctx.arc(cx - size * 0.45, cy + size * 0.6, size * 0.25, 0, Math.PI * 2);
    ctx.moveTo(cx + size * 0.7, cy + size * 0.6);
    ctx.arc(cx + size * 0.45, cy + size * 0.6, size * 0.25, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  // Pemanah, ksatria, dan unit jarak dekat: badan + kepala.
  ctx.fillStyle = shade(color, -0.25);
  ctx.fillRect(cx - size * 0.42, cy - size * 0.2, size * 0.84, size * 0.85);
  ctx.fillStyle = color;
  ctx.fillRect(cx - size * 0.34, cy - size * 0.32, size * 0.68, size * 0.5);
  ctx.fillStyle = '#f0d3a5';
  drawCircle(ctx, cx, cy - size * 0.55, size * 0.26);

  if (shape === 'ranged') {
    // Bus sederhana.
    ctx.strokeStyle = '#f1c40f';
    ctx.lineWidth = Math.max(1, tile * 0.035);
    ctx.beginPath();
    ctx.arc(cx + size * 0.5, cy - size * 0.05, size * 0.4, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  } else {
    // Pedang/ tombak sederhana.
    ctx.strokeStyle = '#d9d9d9';
    ctx.lineWidth = Math.max(1, tile * 0.035);
    ctx.beginPath();
    ctx.moveTo(cx + size * 0.42, cy + size * 0.35);
    ctx.lineTo(cx + size * 0.78, cy - size * 0.55);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// Gambar bangunan
// ---------------------------------------------------------------------------

function drawHouse(ctx, px, py, pw, ph, color) {
  const baseY = py + ph * 0.48;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.fillRect(px + pw * 0.16, py + ph * 0.82, pw * 0.68, ph * 0.1);

  // Dinding
  ctx.fillStyle = shade(color, -0.55);
  ctx.fillRect(px + pw * 0.22, baseY, pw * 0.56, ph * 0.36);
  ctx.fillStyle = shade(color, -0.38);
  ctx.fillRect(px + pw * 0.27, baseY + ph * 0.04, pw * 0.46, ph * 0.28);

  // Atap
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.1, baseY + ph * 0.04);
  ctx.lineTo(px + pw * 0.5, py + ph * 0.12);
  ctx.lineTo(px + pw * 0.9, baseY + ph * 0.04);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(color, 0.2);
  ctx.fillRect(px + pw * 0.46, py + ph * 0.13, pw * 0.08, ph * 0.1);

  // Pintu & jendela
  ctx.fillStyle = '#2a2018';
  ctx.fillRect(px + pw * 0.44, py + ph * 0.62, pw * 0.12, ph * 0.22);
  ctx.fillStyle = '#f1c40f';
  ctx.fillRect(px + pw * 0.3, py + ph * 0.56, pw * 0.08, ph * 0.08);
  ctx.fillRect(px + pw * 0.62, py + ph * 0.56, pw * 0.08, ph * 0.08);
}

function drawResourceHut(ctx, px, py, pw, ph, color, resourceKind) {
  drawHutBase(ctx, px, py, pw, ph, color);

  const cx = px + pw * 0.5;
  const cy = py + ph * 0.42;
  const size = Math.min(pw, ph) * 0.14;

  if (resourceKind === 'wood') {
    ctx.fillStyle = '#8b5a2b';
    ctx.fillRect(cx - size * 1.4, cy, size * 2.8, size * 0.7);
    ctx.fillRect(cx - size * 1.1, cy - size * 0.8, size * 2.2, size * 0.7);
    ctx.fillStyle = '#c98b4b';
    ctx.fillRect(cx - size * 0.8, cy + size * 0.12, size * 0.35, size * 0.35);
  } else if (resourceKind === 'stone') {
    ctx.fillStyle = '#9aa1a3';
    drawCircle(ctx, cx - size * 0.5, cy + size * 0.2, size * 0.65);
    ctx.fillStyle = '#c8cdcb';
    drawCircle(ctx, cx + size * 0.6, cy - size * 0.1, size * 0.5);
  } else if (resourceKind === 'gold') {
    ctx.fillStyle = '#f1c40f';
    drawCircle(ctx, cx - size * 0.4, cy + size * 0.2, size * 0.55);
    drawCircle(ctx, cx + size * 0.5, cy - size * 0.1, size * 0.45);
    ctx.fillStyle = '#fff3b0';
    drawCircle(ctx, cx - size * 0.4, cy + size * 0.05, size * 0.18);
  } else {
    ctx.fillStyle = '#8d9598';
    ctx.fillRect(cx - size * 1.2, cy, size * 2.4, size * 0.8);
    ctx.fillStyle = '#d4863a';
    ctx.fillRect(cx - size * 0.8, cy + size * 0.16, size * 1.6, size * 0.18);
  }
}

function drawHutBase(ctx, px, py, pw, ph, color) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.fillRect(px + pw * 0.16, py + ph * 0.82, pw * 0.68, ph * 0.1);

  ctx.fillStyle = shade(color, -0.55);
  ctx.fillRect(px + pw * 0.22, py + ph * 0.55, pw * 0.56, ph * 0.3);
  ctx.fillStyle = shade(color, -0.35);
  ctx.fillRect(px + pw * 0.27, py + ph * 0.59, pw * 0.46, ph * 0.22);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.1, py + ph * 0.58);
  ctx.lineTo(px + pw * 0.5, py + ph * 0.16);
  ctx.lineTo(px + pw * 0.9, py + ph * 0.58);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#2a2018';
  ctx.fillRect(px + pw * 0.45, py + ph * 0.66, pw * 0.1, ph * 0.19);
}

function drawBarrack(ctx, px, py, pw, ph, color, kind) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(px + pw * 0.12, py + ph * 0.82, pw * 0.76, ph * 0.1);

  // Bangunan panjang
  ctx.fillStyle = shade(color, -0.55);
  ctx.fillRect(px + pw * 0.16, py + ph * 0.52, pw * 0.68, ph * 0.32);
  ctx.fillStyle = shade(color, -0.35);
  ctx.fillRect(px + pw * 0.2, py + ph * 0.56, pw * 0.6, ph * 0.24);

  // Atap
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.06, py + ph * 0.55);
  ctx.lineTo(px + pw * 0.5, py + ph * 0.16);
  ctx.lineTo(px + pw * 0.94, py + ph * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(color, 0.22);
  ctx.fillRect(px + pw * 0.46, py + ph * 0.18, pw * 0.08, ph * 0.12);

  // Bendera
  ctx.fillStyle = '#e0c176';
  ctx.fillRect(px + pw * 0.22, py + ph * 0.12, Math.max(1, pw * 0.025), ph * 0.26);
  ctx.fillStyle = color;
  ctx.fillRect(px + pw * 0.235, py + ph * 0.12, pw * 0.15, ph * 0.09);

  drawBarrackEmblem(ctx, px + pw * 0.5, py + ph * 0.7, Math.min(pw, ph) * 0.2, kind);
}

function drawBarrackEmblem(ctx, cx, cy, size, kind) {
  ctx.save();
  ctx.strokeStyle = '#f0e2bc';
  ctx.fillStyle = '#f0e2bc';
  ctx.lineWidth = Math.max(1, size * 0.16);

  if (kind === 'archer') {
    ctx.beginPath();
    ctx.arc(cx + size * 0.15, cy, size, Math.PI * 0.65, Math.PI * 1.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.75, cy - size * 0.95);
    ctx.lineTo(cx - size * 0.75, cy + size * 0.95);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - size * 1.05, cy);
    ctx.lineTo(cx + size * 0.55, cy);
    ctx.stroke();
  } else if (kind === 'swordsman') {
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.8, cy + size * 0.9);
    ctx.lineTo(cx + size * 0.8, cy - size * 0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.2, cy + size * 0.1);
    ctx.lineTo(cx + size * 0.25, cy + size * 0.55);
    ctx.stroke();
  } else if (kind === 'cavalry') {
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.8, cy + size * 0.8);
    ctx.lineTo(cx + size * 0.1, cy - size * 0.1);
    ctx.lineTo(cx + size * 0.8, cy + size * 0.2);
    ctx.lineTo(cx + size * 0.2, cy + size * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + size * 0.1, cy - size * 0.1);
    ctx.lineTo(cx + size * 0.55, cy - size * 0.9);
    ctx.lineTo(cx + size * 0.65, cy - size * 0.2);
    ctx.closePath();
    ctx.fill();
  } else {
    drawStar(ctx, cx, cy, size, 5);
  }

  ctx.restore();
}

function drawStatue(ctx, px, py, pw, ph, color, style) {
  const cx = px + pw * 0.5;
  const baseY = py + ph * 0.82;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(px + pw * 0.14, py + ph * 0.86, pw * 0.72, ph * 0.1);

  // Alas patung besar
  ctx.fillStyle = '#736c60';
  ctx.fillRect(px + pw * 0.16, baseY - ph * 0.08, pw * 0.68, ph * 0.14);
  ctx.fillStyle = '#9a9284';
  ctx.fillRect(px + pw * 0.22, baseY - ph * 0.14, pw * 0.56, ph * 0.08);
  ctx.fillStyle = color;
  ctx.fillRect(px + pw * 0.16, baseY - ph * 0.02, pw * 0.68, Math.max(1, ph * 0.025));

  if (style === 'bull') {
    ctx.fillStyle = shade(color, -0.05);
    ctx.fillRect(cx - pw * 0.16, py + ph * 0.26, pw * 0.32, ph * 0.34);
    ctx.beginPath();
    ctx.arc(cx, py + ph * 0.34, pw * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f5e6c8';
    ctx.beginPath();
    ctx.moveTo(cx - pw * 0.13, py + ph * 0.27);
    ctx.lineTo(cx - pw * 0.34, py + ph * 0.12);
    ctx.lineTo(cx - pw * 0.16, py + ph * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + pw * 0.13, py + ph * 0.27);
    ctx.lineTo(cx + pw * 0.34, py + ph * 0.12);
    ctx.lineTo(cx + pw * 0.16, py + ph * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a2018';
    drawCircle(ctx, cx - pw * 0.06, py + ph * 0.33, pw * 0.022);
    drawCircle(ctx, cx + pw * 0.06, py + ph * 0.33, pw * 0.022);
    ctx.fillRect(cx - pw * 0.07, py + ph * 0.44, pw * 0.14, ph * 0.03);
  } else if (style === 'palm') {
    ctx.fillStyle = '#7a4c22';
    ctx.fillRect(cx - pw * 0.045, py + ph * 0.26, pw * 0.09, ph * 0.46);
    ctx.fillStyle = '#2f6b2d';
    const leafY = py + ph * 0.24;
    drawCircle(ctx, cx - pw * 0.15, leafY, pw * 0.13);
    drawCircle(ctx, cx + pw * 0.15, leafY, pw * 0.13);
    drawCircle(ctx, cx, leafY - ph * 0.07, pw * 0.14);
    drawCircle(ctx, cx - pw * 0.2, leafY + ph * 0.07, pw * 0.1);
    drawCircle(ctx, cx + pw * 0.2, leafY + ph * 0.07, pw * 0.1);
    ctx.fillStyle = '#51301a';
    drawCircle(ctx, cx - pw * 0.09, py + ph * 0.33, pw * 0.035);
    drawCircle(ctx, cx + pw * 0.09, py + ph * 0.33, pw * 0.035);
  } else if (style === 'solo') {
    ctx.fillStyle = '#6b4423';
    ctx.fillRect(px + pw * 0.2, py + ph * 0.24, pw * 0.6, ph * 0.42);
    ctx.fillStyle = '#9a7040';
    ctx.fillRect(px + pw * 0.24, py + ph * 0.28, pw * 0.52, ph * 0.34);
    ctx.save();
    ctx.fillStyle = '#f4e3b2';
    ctx.font = `700 ${Math.max(9, pw * 0.2)}px 'Cinzel', 'Times New Roman', serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SOLO', cx, py + ph * 0.46);
    ctx.restore();
  } else if (style === 'rat') {
    ctx.fillStyle = '#8d8d92';
    ctx.beginPath();
    ctx.arc(cx, py + ph * 0.38, pw * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b0b0b5';
    drawCircle(ctx, cx - pw * 0.17, py + ph * 0.23, pw * 0.09);
    drawCircle(ctx, cx + pw * 0.17, py + ph * 0.23, pw * 0.09);
    ctx.fillStyle = '#2a2018';
    drawCircle(ctx, cx - pw * 0.07, py + ph * 0.35, pw * 0.025);
    drawCircle(ctx, cx + pw * 0.07, py + ph * 0.35, pw * 0.025);
    drawCircle(ctx, cx, py + ph * 0.43, pw * 0.035);
    // Dasi
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.moveTo(cx, py + ph * 0.48);
    ctx.lineTo(cx - pw * 0.08, py + ph * 0.55);
    ctx.lineTo(cx + pw * 0.08, py + ph * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - pw * 0.02, py + ph * 0.54, pw * 0.04, ph * 0.08);
  } else {
    // Kepalan tangan
    ctx.fillStyle = '#d9a066';
    ctx.fillRect(cx - pw * 0.09, py + ph * 0.42, pw * 0.18, ph * 0.3);
    ctx.fillRect(cx - pw * 0.16, py + ph * 0.26, pw * 0.32, ph * 0.2);
    ctx.fillStyle = '#c78b52';
    ctx.fillRect(cx - pw * 0.16, py + ph * 0.28, pw * 0.32, ph * 0.03);
    ctx.fillRect(cx - pw * 0.1, py + ph * 0.33, pw * 0.2, ph * 0.03);
    ctx.fillStyle = '#d9a066';
    ctx.fillRect(cx - pw * 0.22, py + ph * 0.32, pw * 0.07, ph * 0.1);
  }
}

function drawWarehouse(ctx, px, py, pw, ph, color) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(px + pw * 0.12, py + ph * 0.82, pw * 0.76, ph * 0.1);

  ctx.fillStyle = shade(color, -0.55);
  ctx.fillRect(px + pw * 0.14, py + ph * 0.48, pw * 0.72, ph * 0.34);
  ctx.fillStyle = shade(color, -0.3);
  ctx.fillRect(px + pw * 0.18, py + ph * 0.54, pw * 0.64, ph * 0.24);

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.08, py + ph * 0.5);
  ctx.lineTo(px + pw * 0.5, py + ph * 0.18);
  ctx.lineTo(px + pw * 0.92, py + ph * 0.5);
  ctx.closePath();
  ctx.fill();

  // Peti
  ctx.fillStyle = '#8b5a2b';
  ctx.fillRect(px + pw * 0.24, py + ph * 0.58, pw * 0.16, ph * 0.16);
  ctx.fillRect(px + pw * 0.6, py + ph * 0.58, pw * 0.16, ph * 0.16);
  ctx.fillStyle = '#c98b4b';
  ctx.fillRect(px + pw * 0.26, py + ph * 0.6, pw * 0.12, ph * 0.04);
  ctx.fillRect(px + pw * 0.62, py + ph * 0.6, pw * 0.12, ph * 0.04);
  ctx.fillStyle = '#2a2018';
  ctx.fillRect(px + pw * 0.45, py + ph * 0.66, pw * 0.1, ph * 0.16);
}

function drawFarm(ctx, px, py, pw, ph, color) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fillRect(px + pw * 0.12, py + ph * 0.82, pw * 0.76, ph * 0.1);

  ctx.fillStyle = '#7a6336';
  ctx.fillRect(px + pw * 0.14, py + ph * 0.3, pw * 0.72, ph * 0.54);

  ctx.fillStyle = '#d9b44a';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(px + pw * (0.2 + i * 0.15), py + ph * 0.36, pw * 0.07, ph * 0.42);
  }

  ctx.fillStyle = '#6aa842';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(px + pw * (0.27 + i * 0.15), py + ph * 0.38, pw * 0.04, ph * 0.35);
  }

  ctx.fillStyle = color;
  ctx.fillRect(px + pw * 0.14, py + ph * 0.3, pw * 0.72, Math.max(1, ph * 0.03));
}

function drawWatchtower(ctx, px, py, pw, ph, color) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(px + pw * 0.26, py + ph * 0.84, pw * 0.48, ph * 0.08);

  // Kaki menara
  ctx.fillStyle = shade(color, -0.5);
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.3, py + ph * 0.84);
  ctx.lineTo(px + pw * 0.38, py + ph * 0.38);
  ctx.lineTo(px + pw * 0.62, py + ph * 0.38);
  ctx.lineTo(px + pw * 0.7, py + ph * 0.84);
  ctx.closePath();
  ctx.fill();

  // Platform
  ctx.fillStyle = shade(color, -0.22);
  ctx.fillRect(px + pw * 0.24, py + ph * 0.32, pw * 0.52, ph * 0.14);
  ctx.fillStyle = color;
  ctx.fillRect(px + pw * 0.2, py + ph * 0.28, pw * 0.6, ph * 0.06);

  // Atap
  ctx.fillStyle = shade(color, 0.2);
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.16, py + ph * 0.28);
  ctx.lineTo(px + pw * 0.5, py + ph * 0.1);
  ctx.lineTo(px + pw * 0.84, py + ph * 0.28);
  ctx.closePath();
  ctx.fill();

  // Bendera
  ctx.fillStyle = '#e0c176';
  ctx.fillRect(px + pw * 0.49, py + ph * 0.03, Math.max(1, pw * 0.02), ph * 0.12);
}

function drawRuin(ctx, px, py, pw, ph, seed) {
  const color = GameConfig.render.ruinColor;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.fillRect(px + pw * 0.12, py + ph * 0.8, pw * 0.76, ph * 0.12);

  // Pondasi rusak
  ctx.fillStyle = shade(color, -0.42);
  ctx.fillRect(px + pw * 0.18, py + ph * 0.58, pw * 0.64, ph * 0.26);
  ctx.fillStyle = shade(color, -0.2);
  ctx.fillRect(px + pw * 0.22, py + ph * 0.52, pw * 0.24, ph * 0.3);
  ctx.fillRect(px + pw * 0.56, py + ph * 0.5, pw * 0.2, ph * 0.32);

  // Puing
  ctx.fillStyle = shade(color, 0.18);
  drawCircle(ctx, px + pw * (0.3 + seed * 0.08), py + ph * 0.72, Math.min(pw, ph) * 0.08);
  drawCircle(ctx, px + pw * 0.7, py + ph * (0.66 + seed * 0.08), Math.min(pw, ph) * 0.07);
  ctx.fillStyle = shade(color, -0.35);
  ctx.fillRect(px + pw * 0.38, py + ph * 0.64, pw * 0.14, ph * 0.06);
  ctx.fillRect(px + pw * 0.48, py + ph * 0.74, pw * 0.18, ph * 0.05);

  // Balok patah
  ctx.strokeStyle = '#4b3b2c';
  ctx.lineWidth = Math.max(1, pw * 0.035);
  ctx.beginPath();
  ctx.moveTo(px + pw * 0.34, py + ph * 0.58);
  ctx.lineTo(px + pw * 0.48, py + ph * 0.38);
  ctx.stroke();
}

function drawGenericBuilding(ctx, px, py, pw, ph, color, label) {
  ctx.fillStyle = shade(color, -0.45);
  ctx.fillRect(px + pw * 0.2, py + ph * 0.3, pw * 0.6, ph * 0.52);
  ctx.fillStyle = color;
  ctx.fillRect(px + pw * 0.16, py + ph * 0.24, pw * 0.68, ph * 0.08);
  if (label) {
    ctx.save();
    ctx.fillStyle = '#f4ecd8';
    ctx.font = `700 ${Math.max(8, pw * 0.18)}px 'Source Sans 3', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 2), px + pw * 0.5, py + ph * 0.58);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Utilitas visual
// ---------------------------------------------------------------------------

function drawCircle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawStar(ctx, cx, cy, radius, points) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? radius : radius * 0.45;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function hash2(x, y) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function shade(hex, amount) {
  const rgb = parseHex(hex);
  const adjust = amount < 0
    ? (channel) => Math.round(channel * (1 + amount))
    : (channel) => Math.round(channel + (255 - channel) * amount);
  return `rgb(${adjust(rgb[0])}, ${adjust(rgb[1])}, ${adjust(rgb[2])})`;
}

function hexToRgba(hex, alpha) {
  const rgb = parseHex(hex);
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function parseHex(hex) {
  const value = String(hex || '#888888').replace('#', '');
  const full = value.length === 3
    ? value.split('').map((char) => char + char).join('')
    : value.padEnd(6, '0').slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0
  ];
}
