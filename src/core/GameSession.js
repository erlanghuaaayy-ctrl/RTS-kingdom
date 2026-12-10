/**
 * Core: GameSession
 * Menyusun state awal permainan dari setup menu: kerajaan, sumber daya,
 * populasi, dan peta acak. Tidak bergantung pada DOM.
 */
import { GameConfig } from '../config/gameConfig.js';
import { BuildingSystem } from './BuildingSystem.js';
import { StorageSystem } from './StorageSystem.js';
import { WorkerSystem } from './WorkerSystem.js';
import { CitizenProductionSystem } from './CitizenProductionSystem.js';
import { UnitProductionSystem } from './UnitProductionSystem.js';
import { TroopCommandSystem } from './TroopCommandSystem.js';
import { CombatSystem } from './CombatSystem.js';
import { generateGameMap } from './MapGenerator.js';

export function createGameSession(setup) {
  const playerKingdom = getKingdom(setup.playerKingdomId);
  if (!playerKingdom) {
    throw new Error('Kerajaan pemain tidak ditemukan.');
  }

  const playerFaction = makeFaction({
    id: 'player',
    isPlayer: true,
    kingdom: playerKingdom,
    initialResources: setup.initialResources,
    initialPopulation: setup.initialPopulation,
    initialPopulationCap: setup.initialPopulationCap
  });

  const aiFactions = (setup.aiKingdomIds || [])
    .map((id) => getKingdom(id))
    .filter(Boolean)
    .map((kingdom, index) =>
      makeFaction({
        id: `ai-${index + 1}`,
        isPlayer: false,
        kingdom,
        initialResources: setup.initialResources,
        initialPopulation: setup.initialPopulation,
        initialPopulationCap: setup.initialPopulationCap
      })
    );

  const factions = [playerFaction, ...aiFactions];

  const map = generateGameMap({
    width: setup.mapWidth,
    height: setup.mapHeight,
    factions
  });

  // Kastil awal didaftarkan sebagai bangunan yang mengklaim wilayah.
  const buildingSystem = new BuildingSystem({ map, factions });

  // Sistem penyimpanan per kerajaan (kastil + gudang).
  const storageSystem = new StorageSystem({ factions, buildingSystem });
  buildingSystem.storageSystem = storageSystem;

  // Daftarkan kastil awal dan masukkan stok awal ke kastil.
  for (const faction of factions) {
    const castle = buildingSystem.buildings.find(
      (b) => b.ownerId === faction.id && b.typeId === 'castle' && !b.isRuin
    );
    if (castle) {
      storageSystem.registerBuilding(castle, { initialContents: faction.resources });
    } else {
      // Defensif: tetap sinkronkan resource agregat.
      storageSystem.syncFactionResources(faction.id);
    }
  }

  // Sistem warga/pekerja. Callback dipasang setelah WorkerSystem dibuat.
  const workerSystem = new WorkerSystem({ map, buildingSystem, factions, storageSystem });

  // Produksi warga di kastil (antrean, biaya, dan waktu dari config).
  const citizenProductionSystem = new CitizenProductionSystem({
    factions,
    buildingSystem,
    workerSystem,
    storageSystem
  });

  // Produksi pasukan per barak (antrean sendiri-sendiri).
  const unitProductionSystem = new UnitProductionSystem({
    factions,
    buildingSystem,
    storageSystem
  });

  // Perintah/gerak pasukan (seleksi & perintah dipicu UI, logika di sini).
  const troopCommandSystem = new TroopCommandSystem({
    map,
    buildingSystem,
    unitProductionSystem
  });

  // Sistem pertempuran (HP, damage, kematian).
  const combatSystem = new CombatSystem({
    buildingSystem,
    unitProductionSystem,
    workerSystem,
    storageSystem
  });

  buildingSystem.onBuildingDestroyed = (buildingId) => {
    storageSystem.onBuildingDestroyed(buildingId);
    workerSystem.onBuildingDestroyed(buildingId);
    unitProductionSystem.onBuildingDestroyed(buildingId);
    combatSystem.onBuildingDestroyed(buildingId);
  };

  return {
    setup,
    factions,
    player: playerFaction,
    ai: aiFactions,
    map,
    buildingSystem,
    storageSystem,
    workerSystem,
    citizenProductionSystem,
    unitProductionSystem,
    troopCommandSystem,
    combatSystem
  };
}

function makeFaction({
  id,
  isPlayer,
  kingdom,
  initialResources,
  initialPopulation,
  initialPopulationCap
}) {
  return {
    id,
    isPlayer,
    kingdomId: kingdom.id,
    kingdomName: kingdom.name,
    leaderName: kingdom.leaderName,
    color: kingdom.color,
    crest: kingdom.id,
    resources: { ...initialResources },
    population: initialPopulation,
    populationCap: initialPopulationCap
  };
}

function getKingdom(id) {
  return GameConfig.kingdoms.find((kingdom) => kingdom.id === id) || null;
}
