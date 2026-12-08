/**
 * Render/DOM: CameraController
 * Menghubungkan pointer, pinch, scroll, dan tombol zoom ke core Camera.
 * Tidak mengubah state gameplay apa pun.
 */
import { GameConfig } from '../config/gameConfig.js';

export class CameraController {
  constructor({ canvas, camera, onChange, onTap }) {
    this.canvas = canvas;
    this.camera = camera;
    this.onChange = onChange;
    this.onTap = onTap;
    this.pointers = new Map();
    this.panPoint = null;
    this.pinch = null;
    this.tapStart = null;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._preventDefault = (event) => {
      if (event.cancelable) event.preventDefault();
    };
  }

  attach() {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', this._onPointerDown);
    canvas.addEventListener('pointermove', this._onPointerMove);
    canvas.addEventListener('pointerup', this._onPointerUp);
    canvas.addEventListener('pointercancel', this._onPointerUp);
    canvas.addEventListener('wheel', this._onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this._preventDefault);
    canvas.addEventListener('touchmove', this._preventDefault, { passive: false });
    canvas.addEventListener('gesturestart', this._preventDefault, { passive: false });
    canvas.addEventListener('gesturechange', this._preventDefault, { passive: false });
    canvas.addEventListener('gestureend', this._preventDefault, { passive: false });
  }

  destroy() {
    const canvas = this.canvas;
    canvas.removeEventListener('pointerdown', this._onPointerDown);
    canvas.removeEventListener('pointermove', this._onPointerMove);
    canvas.removeEventListener('pointerup', this._onPointerUp);
    canvas.removeEventListener('pointercancel', this._onPointerUp);
    canvas.removeEventListener('wheel', this._onWheel);
    canvas.removeEventListener('contextmenu', this._preventDefault);
    canvas.removeEventListener('touchmove', this._preventDefault);
    canvas.removeEventListener('gesturestart', this._preventDefault);
    canvas.removeEventListener('gesturechange', this._preventDefault);
    canvas.removeEventListener('gestureend', this._preventDefault);
    this.pointers.clear();
  }

  zoomBy(factor) {
    this.camera.zoomAt(factor, this.camera.viewportWidth / 2, this.camera.viewportHeight / 2);
    this._emitChange();
  }

  _handlePointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.cancelable) event.preventDefault();

    this.canvas.setPointerCapture?.(event.pointerId);
    const point = this._localPoint(event);
    this.pointers.set(event.pointerId, point);

    if (this.pointers.size === 1) {
      this.panPoint = point;
      this.pinch = null;
      this.tapStart = {
        x: point.x,
        y: point.y,
        time: Date.now(),
        pointerId: event.pointerId
      };
    } else if (this.pointers.size === 2) {
      this.pinch = this._readPinch();
      this.panPoint = null;
      this.tapStart = null;
    } else {
      this.tapStart = null;
    }
  }

  _handlePointerMove(event) {
    if (!this.pointers.has(event.pointerId)) return;
    if (event.cancelable) event.preventDefault();

    const point = this._localPoint(event);
    this.pointers.set(event.pointerId, point);

    if (this.pointers.size >= 2) {
      this.tapStart = null;
      const state = this._readPinch();
      if (!state) return;

      if (this.pinch) {
        const factor = state.distance / Math.max(1, this.pinch.distance);
        this.camera.zoomAt(factor, state.midX, state.midY);
        this.camera.panByScreen(
          -(state.midX - this.pinch.midX),
          -(state.midY - this.pinch.midY)
        );
        this._emitChange();
      }

      this.pinch = state;
      return;
    }

    if (this.pointers.size === 1) {
      if (this.tapStart && this.tapStart.pointerId === event.pointerId) {
        const dx = point.x - this.tapStart.x;
        const dy = point.y - this.tapStart.y;
        const maxDistance = GameConfig.camera.tapMaxDistancePx;
        if (dx * dx + dy * dy > maxDistance * maxDistance) {
          this.tapStart = null;
        }
      }

      if (this.panPoint) {
        this.camera.panByScreen(
          -(point.x - this.panPoint.x),
          -(point.y - this.panPoint.y)
        );
        this._emitChange();
      }
      this.panPoint = point;
      this.pinch = null;
    }
  }

  _handlePointerUp(event) {
    const point = this._localPoint(event);
    const tapStart = this.tapStart;
    const wasSinglePointer = this.pointers.size === 1;
    const canTap = event.type === 'pointerup' && wasSinglePointer && Boolean(tapStart);

    this.canvas.releasePointerCapture?.(event.pointerId);
    this.pointers.delete(event.pointerId);

    if (canTap && this.onTap) {
      const dx = point.x - tapStart.x;
      const dy = point.y - tapStart.y;
      const maxDistance = GameConfig.camera.tapMaxDistancePx;
      const duration = Date.now() - tapStart.time;
      const isTap =
        dx * dx + dy * dy <= maxDistance * maxDistance &&
        duration <= GameConfig.camera.tapMaxDurationMs;

      if (isTap) this.onTap(point);
    }

    if (this.pointers.size === 1) {
      this.panPoint = Array.from(this.pointers.values())[0];
      this.pinch = null;
      this.tapStart = null;
    } else if (this.pointers.size === 0) {
      this.panPoint = null;
      this.pinch = null;
      this.tapStart = null;
    } else {
      this.pinch = this._readPinch();
      this.tapStart = null;
    }
  }

  _handleWheel(event) {
    if (event.cancelable) event.preventDefault();

    const point = this._localPoint(event);
    const sensitivity = GameConfig.camera.wheelZoomSensitivity;
    this.camera.zoomAt(
      Math.exp(-event.deltaY * sensitivity),
      point.x,
      point.y
    );
    this._emitChange();
  }

  _readPinch() {
    const points = Array.from(this.pointers.values());
    if (points.length < 2) return null;

    const first = points[0];
    const second = points[1];
    const dx = second.x - first.x;
    const dy = second.y - first.y;
    return {
      distance: Math.hypot(dx, dy),
      midX: (first.x + second.x) / 2,
      midY: (first.y + second.y) / 2
    };
  }

  _localPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };
  }

  _emitChange() {
    if (this.onChange) this.onChange();
  }
}
