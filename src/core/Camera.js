/**
 * Core: Camera
 * Matematika kamera 2D: posisi pusat, zoom, dan batas dunia.
 * Tidak bergantung pada DOM; renderer hanya membaca nilai kamera.
 */
export class Camera {
  constructor({
    worldWidth,
    worldHeight,
    viewportWidth = 1,
    viewportHeight = 1,
    minZoom = 0.5,
    maxZoom = 2.5,
    zoom = 1,
    x = 0,
    y = 0
  }) {
    this.worldWidth = Math.max(1, worldWidth);
    this.worldHeight = Math.max(1, worldHeight);
    this.viewportWidth = Math.max(1, viewportWidth);
    this.viewportHeight = Math.max(1, viewportHeight);
    this.minZoom = minZoom;
    this.maxZoom = maxZoom;
    this.zoom = clamp(zoom, minZoom, maxZoom);
    this.x = x;
    this.y = y;
    this.clampPosition();
  }

  setViewport(width, height) {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
    this.clampPosition();
  }

  centerOn(x, y) {
    this.x = x;
    this.y = y;
    this.clampPosition();
  }

  /** dx/dy adalah gerakan kamera dalam piksel layar. */
  panByScreen(dx, dy) {
    this.x += dx / this.zoom;
    this.y += dy / this.zoom;
    this.clampPosition();
  }

  /**
   * Zoom dengan menjaga titik dunia di bawah (screenX, screenY) tetap di tempat.
   * @param {number} factor faktor zoom (contoh 1.1 = memperbesar)
   */
  zoomAt(factor, screenX, screenY) {
    if (!Number.isFinite(factor) || factor <= 0) return;

    const anchor = this.screenToWorld(screenX, screenY);
    const nextZoom = clamp(this.zoom * factor, this.minZoom, this.maxZoom);
    if (nextZoom === this.zoom) return;

    this.zoom = nextZoom;
    this.x = anchor.x - (screenX - this.viewportWidth / 2) / this.zoom;
    this.y = anchor.y - (screenY - this.viewportHeight / 2) / this.zoom;
    this.clampPosition();
  }

  screenToWorld(screenX, screenY) {
    return {
      x: this.x + (screenX - this.viewportWidth / 2) / this.zoom,
      y: this.y + (screenY - this.viewportHeight / 2) / this.zoom
    };
  }

  worldToScreen(worldX, worldY) {
    return {
      x: (worldX - this.x) * this.zoom + this.viewportWidth / 2,
      y: (worldY - this.y) * this.zoom + this.viewportHeight / 2
    };
  }

  getVisibleWorldRect() {
    const halfWidth = this.viewportWidth / (2 * this.zoom);
    const halfHeight = this.viewportHeight / (2 * this.zoom);
    return {
      left: this.x - halfWidth,
      top: this.y - halfHeight,
      right: this.x + halfWidth,
      bottom: this.y + halfHeight
    };
  }

  clampPosition() {
    const halfWidth = this.viewportWidth / (2 * this.zoom);
    const halfHeight = this.viewportHeight / (2 * this.zoom);

    if (this.worldWidth <= halfWidth * 2) {
      this.x = this.worldWidth / 2;
    } else {
      this.x = clamp(this.x, halfWidth, this.worldWidth - halfWidth);
    }

    if (this.worldHeight <= halfHeight * 2) {
      this.y = this.worldHeight / 2;
    } else {
      this.y = clamp(this.y, halfHeight, this.worldHeight - halfHeight);
    }
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
