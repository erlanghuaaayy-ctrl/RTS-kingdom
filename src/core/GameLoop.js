/**
 * Core: GameLoop
 * Fixed-timestep game loop, terpisah dari render/DOM.
 * - Tick rate dari GameConfig.gameLoop.ticksPerSecond
 * - Sistem lain mendaftarkan fungsi update via registerUpdate(fn)
 * - Berhenti saat tab disembunyikan, tanpa mengejar waktu terlewat (no catch-up)
 * - Tidak bergantung pada DOM/canvas
 */
import { GameConfig } from '../config/gameConfig.js';

/**
 * Membuat instance game loop baru.
 * @returns {Object} API game loop: start, stop, registerUpdate, unregisterUpdate, getStats
 */
export function createGameLoop() {
  const config = GameConfig.gameLoop || {};
  const ticksPerSecond = config.ticksPerSecond ?? 20;
  const showTickCounter = config.showTickCounter ?? false;

  const tickIntervalMs = 1000 / ticksPerSecond;

  // Daftar fungsi update yang terdaftar
  const updateCallbacks = new Set();

  // State loop
  let running = false;
  let lastTickTime = 0;
  let accumulator = 0;
  let animationFrameId = null;
  let tickCount = 0;
  let lastSecondTickCount = 0;
  let lastSecondTime = 0;
  let currentTPS = 0;

  // Visibility handling
  let wasRunningBeforeHidden = false;

  function handleVisibilityChange() {
    if (document.hidden) {
      if (running) {
        wasRunningBeforeHidden = true;
        stop();
      }
    } else if (wasRunningBeforeHidden) {
      wasRunningBeforeHidden = false;
      start();
    }
  }

  // Pasang listener visibility sekali saja
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  function loop(timestamp) {
    if (!running) return;

    // Hitung delta time dalam ms
    const delta = timestamp - lastTickTime;
    lastTickTime = timestamp;

    // Accumulator untuk fixed timestep
    accumulator += delta;

    // Proses tick tetap (fixed timestep)
    while (accumulator >= tickIntervalMs) {
      tick(tickIntervalMs);
      accumulator -= tickIntervalMs;
    }

    // Request frame berikutnya
    animationFrameId = requestAnimationFrame(loop);
  }

  function tick(dtMs) {
    tickCount++;

    // Update TPS counter setiap detik
    const now = performance.now();
    if (now - lastSecondTime >= 1000) {
      currentTPS = tickCount - lastSecondTickCount;
      lastSecondTickCount = tickCount;
      lastSecondTime = now;
    }

    // Jalankan semua callback update
    for (const fn of updateCallbacks) {
      try {
        fn(dtMs / 1000); // kirim dt dalam detik
      } catch (err) {
        console.error('GameLoop update error:', err);
      }
    }
  }

  function start() {
    if (running) return;
    running = true;
    lastTickTime = performance.now();
    accumulator = 0;
    tickCount = 0;
    lastSecondTickCount = 0;
    lastSecondTime = lastTickTime;
    currentTPS = 0;
    animationFrameId = requestAnimationFrame(loop);
  }

  function stop() {
    if (!running) return;
    running = false;
    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
  }

  function registerUpdate(fn) {
    if (typeof fn === 'function') {
      updateCallbacks.add(fn);
    }
  }

  function unregisterUpdate(fn) {
    updateCallbacks.delete(fn);
  }

  function getStats() {
    return {
      running,
      tickCount,
      currentTPS,
      targetTPS: ticksPerSecond,
      showTickCounter
    };
  }

  function destroy() {
    stop();
    updateCallbacks.clear();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  }

  return {
    start,
    stop,
    registerUpdate,
    unregisterUpdate,
    getStats,
    destroy,
    // Expose config untuk debugging
    _config: { ticksPerSecond, tickIntervalMs, showTickCounter }
  };
}

export default createGameLoop;