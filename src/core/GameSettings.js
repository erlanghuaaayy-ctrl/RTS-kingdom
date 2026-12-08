/**
 * Core: GameSettings
 * Menyimpan dan memvalidasi pilihan menu awal.
 * Tidak bergantung pada DOM/render.
 */
import { GameConfig } from '../config/gameConfig.js';

export const DEFAULT_SETTINGS = {
  kingdomId: GameConfig.kingdoms[0].id,
  aiCount: 2,
  difficulty: 'normal',
  mapSize: 'medium',
};

export function createDefaultSettings() {
  return { ...DEFAULT_SETTINGS };
}

export function getKingdomById(id) {
  return GameConfig.kingdoms.find((k) => k.id === id) || null;
}

export function getDifficultyById(id) {
  return GameConfig.difficulties.find((d) => d.id === id) || null;
}

export function getMapSizeById(id) {
  return GameConfig.mapSizes.find((m) => m.id === id) || null;
}

export function validateSettings(settings) {
  const errors = [];

  const kingdom = getKingdomById(settings.kingdomId);
  if (!kingdom) {
    errors.push('Kerajaan yang dipilih tidak valid.');
  }

  const aiCount = Number(settings.aiCount);
  if (!Number.isInteger(aiCount) || aiCount < GameConfig.minAIPlayers || aiCount > GameConfig.maxAIPlayers) {
    errors.push(`Jumlah lawan harus antara ${GameConfig.minAIPlayers} dan ${GameConfig.maxAIPlayers}.`);
  }

  const difficulty = getDifficultyById(settings.difficulty);
  if (!difficulty) {
    errors.push('Tingkat kesulitan tidak valid.');
  }

  const mapSize = getMapSizeById(settings.mapSize);
  if (!mapSize) {
    errors.push('Ukuran peta tidak valid.');
  }

  // Pastikan jumlah total kerajaan (pemain + AI) tidak melebihi jumlah kerajaan yang tersedia.
  const totalKingdoms = 1 + (Number.isInteger(aiCount) ? aiCount : 0);
  if (totalKingdoms > GameConfig.kingdoms.length) {
    errors.push('Jumlah lawan melebihi jumlah kerajaan yang tersedia.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Membangun konfigurasi permainan awal dari pilihan menu.
 * Ini hanya data setup; peta acak dan state awal layar permainan
 * dibangun terpisah oleh core/GameSession.js.
 */
export function buildGameSetup(settings) {
  const validation = validateSettings(settings);
  if (!validation.valid) {
    return { ok: false, errors: validation.errors };
  }

  const playerKingdom = getKingdomById(settings.kingdomId);
  const difficulty = getDifficultyById(settings.difficulty);
  const mapSize = getMapSizeById(settings.mapSize);
  const aiCount = Number(settings.aiCount);

  // Pilih kerajaan AI secara acak dari sisa kerajaan.
  const remaining = GameConfig.kingdoms.filter((k) => k.id !== playerKingdom.id);
  const shuffled = shuffle([...remaining]);
  const aiKingdoms = shuffled.slice(0, aiCount).map((k) => k.id);

  return {
    ok: true,
    setup: {
      playerKingdomId: playerKingdom.id,
      aiKingdomIds: aiKingdoms,
      aiCount,
      difficulty: difficulty.id,
      mapSize: mapSize.id,
      mapWidth: mapSize.width,
      mapHeight: mapSize.height,
      // Salinan nilai awal agar logika gameplay bisa memakai tanpa menyentuh UI.
      initialResources: { ...GameConfig.initialResources },
      initialPopulation: GameConfig.initialPopulation,
      initialPopulationCap: GameConfig.initialPopulationCap,
      createdAt: Date.now(),
    },
  };
}

// Fisher-Yates shuffle (kecil, deterministik terhadap input array yang sudah disalin)
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
