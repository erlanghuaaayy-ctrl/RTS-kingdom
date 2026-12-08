/**
 * Bootstrap aplikasi.
 * Menghubungkan core (state/validasi/setup) dengan render (tampilan).
 */
import { createDefaultSettings, validateSettings, buildGameSetup } from './core/GameSettings.js';
import { MenuView } from './render/MenuView.js';
import { GameScreen } from './render/GameScreen.js';

const root = document.getElementById('app');
let settings = createDefaultSettings();
let activeScreen = null;

function showMenu() {
  if (activeScreen && typeof activeScreen.destroy === 'function') {
    activeScreen.destroy();
  }

  const menu = new MenuView(root, {
    settings,
    onChange(nextSettings) {
      settings = { ...nextSettings };
      // Bersihkan error saat user mengubah pilihan.
      menu.setErrors([]);
    },
    onStart(nextSettings) {
      settings = { ...nextSettings };
      const validation = validateSettings(settings);
      if (!validation.valid) {
        menu.setErrors(validation.errors);
        return;
      }
      const result = buildGameSetup(settings);
      if (!result.ok) {
        menu.setErrors(result.errors);
        return;
      }
      showGame(result.setup);
    },
  });
  activeScreen = menu;
  menu.mount();
}

function showGame(setup) {
  if (activeScreen && typeof activeScreen.destroy === 'function') {
    activeScreen.destroy();
  }

  const screen = new GameScreen(root, {
    setup,
    onBackToMenu() {
      showMenu();
    },
  });
  activeScreen = screen;
  screen.mount();
}

// Mulai dari menu awal.
showMenu();
