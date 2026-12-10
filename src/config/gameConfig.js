/**
 * Game Configuration - Initial Test Values
 * Angka di bawah ini hanya usulan awal untuk diuji. BUKAN keputusan final.
 * Sesuai GDD Bagian 19 & 21.
 */

export const GameConfig = {
  // ============================================================
  // KERAJAAN (5 Kingdom) - GDD Bagian 3
  // ============================================================
  kingdoms: [
    {
      id: 'banteng',
      name: 'Kerajaan Banteng',
      leaderName: 'Ratu Wati',
      personality: 'aggressive',
      specialUnit: 'red_bull_rider',
      specialUnitName: 'Penunggang Banteng Merah',
      favoriteTarget: 'all_enemy_soldiers',
      statueName: 'Patung Banteng Merah',
      statueStyle: 'bull',
      color: '#C0392B', // Merah tua
      description: 'Agresif. Sering menyerang saat sumber daya dan pasukan mencukupi.'
    },
    {
      id: 'sawit',
      name: 'Kerajaan Sawit',
      leaderName: 'Raja Owo',
      personality: 'expansionist',
      specialUnit: 'palm_thrower',
      specialUnitName: 'Pelempar Sawit',
      favoriteTarget: 'enemy_civilians',
      statueName: 'Patung Pohon Sawit',
      statueStyle: 'palm',
      color: '#27AE60', // Hijau
      description: 'Mengutamakan perluasan wilayah. Sesekali serangan kecil untuk mengganggu.'
    },
    {
      id: 'solo',
      name: 'Dinasti Solo',
      leaderName: 'Sultan Owi',
      personality: 'defensive_economic',
      specialUnit: 'wood_trebuchet',
      specialUnitName: 'Trebuchet Kayu',
      favoriteTarget: 'enemy_buildings',
      statueName: 'Patung Ukiran "SOLO"',
      statueStyle: 'solo',
      color: '#8E44AD', // Ungu
      description: 'Santai, mengutamakan pertahanan dan ekonomi. Serangan jarang tapi bisa besar.'
    },
    {
      id: 'dpr',
      name: 'Serikat DPR',
      leaderName: 'Ratu Puan',
      personality: 'special_unit_focus',
      specialUnit: 'giant_rat',
      specialUnitName: 'Tikus Raksasa',
      favoriteTarget: 'enemy_warehouses',
      statueName: 'Patung Tikus Raksasa Berdasi',
      statueStyle: 'rat',
      color: '#E67E22', // Oranye
      description: 'Sering memproduksi Tikus Raksasa. Serangan kecil dengan unit khusus.'
    },
    {
      id: 'unity',
      name: 'Rakyat Unity',
      leaderName: 'Anti Buzzer',
      personality: 'balanced',
      specialUnit: 'barbarian_horde',
      specialUnitName: 'Gerombolan Barbar',
      favoriteTarget: 'all_enemy',
      statueName: 'Patung Ukiran Kepalan Tangan',
      statueStyle: 'fist',
      color: '#2980B9', // Biru
      description: 'Seimbang: menyerang, bertahan, ekonomi, ekspansi.'
    }
  ],

  // ============================================================
  // TINGKAT KESULITAN - GDD Bagian 3 & 5
  // ============================================================
  difficulties: [
    {
      id: 'easy',
      name: 'Easy',
      description: 'Persiapan AI lebih lambat. Serangan jarang.',
      aiPreparationMultiplier: 1.5, // Lebih lambat
      aiAttackFrequencyMultiplier: 0.5, // Lebih jarang
      aiResourceBonus: 0.0,
      aiPopulationBonus: 0
    },
    {
      id: 'normal',
      name: 'Normal',
      description: 'AI menyerang setelah persiapan cukup. Standar.',
      aiPreparationMultiplier: 1.0,
      aiAttackFrequencyMultiplier: 1.0,
      aiResourceBonus: 0.0,
      aiPopulationBonus: 0
    },
    {
      id: 'hard',
      name: 'Hard',
      description: 'AI bisa mulai menyerang dalam beberapa menit. Cepat & agresif.',
      aiPreparationMultiplier: 0.7, // Lebih cepat
      aiAttackFrequencyMultiplier: 1.5 // Lebih sering
    }
  ],

  // ============================================================
  // UKURAN PETA - GDD Bagian 2 & 5
  // ============================================================
  mapSizes: [
    {
      id: 'small',
      name: 'Kecil',
      width: 120, // dalam tile
      height: 120,
      description: 'Peta kecil - permainan cepat, pertemuan lebih awal',
      recommendedPlayers: '2-3',
      resourceDensity: 1.2
    },
    {
      id: 'medium',
      name: 'Sedang',
      width: 200,
      height: 200,
      description: 'Peta sedang - keseimbangan eksplorasi dan pertempuran',
      recommendedPlayers: '3-4',
      resourceDensity: 1.0
    },
    {
      id: 'large',
      name: 'Besar',
      width: 300,
      height: 300,
      description: 'Peta besar - permainan lama, lebih banyak ruang ekspansi',
      recommendedPlayers: '4-5',
      resourceDensity: 0.8
    }
  ],

  // ============================================================
  // GENERATOR PETA - GDD Bagian 6 & 7 (Usulan Pengujian)
  // ============================================================
  mapGeneration: {
    // Titik awal (kastil & warga) tidak boleh menempel pada batas tepi peta.
    spawnSafeMarginTiles: 6,
    castleFootprintTiles: 3,
    spawnClearRadiusTiles: 5,
    spawnRingRadiusRatio: 0.32,
    spawnAngleJitter: 0.5,
    spawnRingRadiusJitter: 0.3,
    minKingdomDistanceRatio: 0.18,
    spawnSearchRadiusTiles: 14,
    spawnAttempts: 80,

    // Sumber daya boleh dekat tepi, tetapi tidak tepat di petak batas.
    resourceEdgeMarginTiles: 1,

    // Proporsi luas peta yang ditutup tiap jenis medan (usulan awal).
    terrainCoverage: {
      forest: 0.24,
      swamp: 0.09,
      mountain: 0.06,
      rock_pile: 0.025
    },
    terrainBlobRadius: {
      forest: { min: 3, max: 9 },
      swamp: { min: 2, max: 6 },
      mountain: { min: 2, max: 7 },
      rock_pile: { min: 1, max: 3 }
    },
    // Bagian tepi blob yang dibuat tidak rata agar medan tidak berbentuk lingkaran.
    terrainBlobEdgeStart: 0.72,
    terrainBlobEdgeHoleChance: 0.28,

    // Peluang satu petak hutan memiliki pohon (sumber kayu).
    treeChanceInForest: 0.10,

    // Jumlah deposit per 10.000 petak. Kapasitas ore masih usulan pengujian.
    oreDepositsPer10000Tiles: {
      stone: 6,
      iron: 5,
      gold: 3
    },
    resourcePlacementAttemptsPerDeposit: 250,
    resourcePlacementAttemptsMin: 500,

    // Posisi warga awal di sekitar kastil.
    workerSpawnMinRadiusTiles: 2,
    workerSpawnMaxRadiusExtraTiles: 2,
    workerFallbackOffsetTiles: 2,

    // Jaring pengaman jika pencarian posisi awal gagal.
    fallbackSpawnCenters: [
      { x: 0.30, y: 0.30 },
      { x: 0.70, y: 0.30 },
      { x: 0.30, y: 0.70 },
      { x: 0.70, y: 0.70 },
      { x: 0.50, y: 0.50 }
    ]
  },

  // ============================================================
  // JENIS MEDAN - GDD Bagian 6
  // Urutan array dipakai sebagai indeks data peta (core).
  // ============================================================
  terrainTypes: [
    {
      id: 'grass',
      name: 'Tanah Biasa',
      color: '#5c7a3d',
      detailColor: '#4e6a33',
      walkable: true,
      speedMultiplier: 1.00
    },
    {
      id: 'forest',
      name: 'Hutan',
      color: '#345a32',
      detailColor: '#274727',
      walkable: true,
      speedMultiplier: 0.80
    },
    {
      id: 'swamp',
      name: 'Rawa',
      color: '#4a5740',
      detailColor: '#38452f',
      walkable: true,
      speedMultiplier: 0.70
    },
    {
      id: 'mountain',
      name: 'Gunung',
      color: '#6d6a69',
      detailColor: '#514f51',
      walkable: false,
      speedMultiplier: 0
    },
    {
      id: 'rock_pile',
      name: 'Tumpukan Batu Besar',
      color: '#756b61',
      detailColor: '#5b524a',
      walkable: false,
      speedMultiplier: 0
    }
  ],

  // ============================================================
  // JENIS SUMBER DAYA ALAM - GDD Bagian 7
  // Kapasitas pohon mengikuti contoh GDD. Kapasitas ore masih
  // usulan pengujian dan belum final.
  // ============================================================
  resourceTypes: {
    tree: {
      id: 'tree',
      name: 'Pohon',
      resource: 'wood',
      capacity: 1000,
      respawnSeconds: 180,
      color: '#2f6b2d'
    },
    stone: {
      id: 'stone',
      name: 'Deposit Batu',
      resource: 'stone',
      capacity: 800,
      respawnSeconds: 480,
      color: '#95A5A6'
    },
    iron: {
      id: 'iron',
      name: 'Deposit Besi',
      resource: 'iron',
      capacity: 600,
      respawnSeconds: 600,
      color: '#7F8C8D'
    },
    gold: {
      id: 'gold',
      name: 'Deposit Emas',
      resource: 'gold',
      capacity: 400,
      respawnSeconds: 600,
      color: '#F1C40F'
    }
  },

  // ============================================================
  // JUMLAH LAWAN AI - GDD Bagian 2
  // ============================================================
  maxAIPlayers: 4,
  minAIPlayers: 1,

  // ============================================================
  // NILAI AWAL PERMAINAN - GDD Bagian 11
  // ============================================================
  initialResources: {
    wood: 300,
    food: 300,
    stone: 300,
    iron: 300,
    gold: 300
  },

  initialPopulation: 3,
  initialPopulationCap: 10, // Dari kastil

  // ============================================================
  // UNIT STATS - GDD Bagian 19 (Usulan Pengujian)
  // ============================================================
  unitStats: {
    archer: { hp: 75, damage: 12, range: 5.5, speed: 1.00, attackCooldown: 1.25 },
    swordsman: { hp: 165, damage: 25, range: 1.2, speed: 1.05, attackCooldown: 1.35 },
    cavalry: { hp: 140, damage: 21, range: 1.3, speed: 1.45, attackCooldown: 1.45 },
    red_bull_rider: { hp: 210, damage: 28, range: 1.4, speed: 1.15, attackCooldown: 1.50 },
    palm_thrower: { hp: 95, damage: 17, range: 4.5, speed: 0.95, attackCooldown: 1.60 },
    wood_trebuchet: { hp: 120, damage: 34, range: 6.0, speed: 0.65, attackCooldown: 2.60 },
    giant_rat: { hp: 155, damage: 23, range: 1.4, speed: 1.20, attackCooldown: 1.45 },
    barbarian_horde: { hp: 175, damage: 22, range: 1.5, speed: 1.00, attackCooldown: 1.40 }
  },

  favoriteTargetDamageBonus: 10, // GDD Bagian 19

  // ============================================================
  // PERGERAKAN & SEBARAN PASUKAN - GDD Bagian 15-16 (Usulan Pengujian)
  // Nilai sementara, belum final.
  // ============================================================
  troopMovement: {
    // Satu petak maksimal satu pasukan (nilai sementara).
    maxUnitsPerTile: 1,
    // Radius maksimum pencarian petak kosong di sekitar titik perintah (petak).
    goalSearchRadiusTiles: 12,
    // Pemanah/siege berhenti pada jarak ini dari target, sebagai fraksi jangkauan.
    rangedStandoffMinRatio: 0.55,
    rangedStandoffMaxRatio: 0.95,
    // Radius geser halus saat pasukan diam berdempetan (petak).
    idleSeparationRadiusTiles: 4
  },

  // ============================================================
  // VISUAL UNIT - pemisahan logika dari aset (GDD Bagian 21)
  // Bentuk/warna sederhana; dapat diganti tanpa mengubah core.
  // ============================================================
  unitVisuals: {
    archer: { color: '#7FBF5A', shape: 'ranged' },
    swordsman: { color: '#4A90D9', shape: 'melee' },
    cavalry: { color: '#B07CD8', shape: 'cavalry' },
    red_bull_rider: { color: '#D9534F', shape: 'beast' },
    palm_thrower: { color: '#5FAF6A', shape: 'ranged' },
    wood_trebuchet: { color: '#A0785A', shape: 'siege' },
    giant_rat: { color: '#D98A3D', shape: 'beast' },
    barbarian_horde: { color: '#5B9BD5', shape: 'melee' }
  },

  // ============================================================
  // PRODUCTION TIMES - GDD Bagian 11 & 14 (Usulan)
  // Waktu pelatihan pasukan masih sementara, belum final.
  // ============================================================
  productionTimes: {
    citizen: 10, // detik (sementara, GDD Bagian 11)
    archer: 8, // pemanah (sementara, GDD Bagian 14)
    swordsman: 10, // ksatria (sementara, GDD Bagian 14)
    cavalry: 12, // kavaleri (sementara, GDD Bagian 14)
    specialUnit: 40 // unit khusus (sementara, GDD Bagian 14)
  },

  citizenCost: { food: 30 }, // biaya per warga (sementara, GDD Bagian 11)

  // Biaya pasukan (nilai sementara, GDD Bagian 14). Dibayar saat konfirmasi:
  // kastil dulu, lalu gudang paling penuh (StorageSystem.spend).
  // Setiap unit menghabiskan 1 populasi.
  unitCosts: {
    archer: { food: 50, wood: 40 },
    swordsman: { food: 60, iron: 40 },
    cavalry: { food: 80, iron: 50, gold: 30 },
    // Unit khusus memakai biaya yang sama untuk semua kerajaan sampai
    // angka per kerajaan ditentukan. Contoh yang diuji: Penunggang Banteng.
    specialUnit: { food: 150, iron: 100, gold: 100 }
  },

  // Antrean produksi warga di kastil (nilai sementara, GDD Bagian 11).
  citizenQueueMax: 5,

  // ============================================================
  // TERRAIN SPEED MULTIPLIERS - GDD Bagian 19
  // ============================================================
  terrainSpeedMultipliers: {
    grass: 1.00,
    forest: 0.80,
    swamp: 0.70,
    mountain: 0, // Tidak dapat dilewati
    rock_pile: 0 // Tidak dapat dilewati
  },

  // ============================================================
  // RESOURCE REGENERATION - GDD Bagian 7
  // ============================================================
  resourceRegeneration: {
    tree: 180, // 3 menit dalam detik
    stone: 480, // 8 menit
    gold: 600, // 10 menit
    iron: 600 // 10 menit
  },

  // ============================================================
  // STORAGE - GDD Bagian 13
  // ============================================================
  totalStorageCapacity: 99999,
  castleStoragePercent: 0.20,
  warehouseStoragePercent: 0.80,
  maxWarehouses: 3,

  // ============================================================
  // ATURAN PENEMPATAN - GDD Bagian 8, 9, 10
  // ============================================================
  placement: {
    edgeMarginTiles: 1, // Tidak menempel tepat pada batas peta.
    ruinRepairCostPercent: 0.5 // 50% biaya awal untuk memperbaiki reruntuhan.
  },

  // ============================================================
  // 14 JENIS BANGUNAN - GDD Bagian 9
  // Semua angka biaya, HP, ukuran, radius klaim, dan jarak adalah
  // nilai awal pengujian dan belum final.
  // ============================================================
  buildings: [
    {
      id: 'castle',
      name: 'Kastil',
      icon: '🏰',
      category: 'utama',
      description: 'Bangunan utama kerajaan. Menghasilkan warga dan menyimpan 20% sumber daya.',
      buildable: false, // Kastil awal sudah disediakan oleh generator peta.
      maxPerKingdom: 1,
      claimRadius: 8,
      width: 3,
      height: 3,
      hp: 5000,
      populationBonus: 0,
      cost: {},
      requiresOwnTerritory: false,
      leavesRuin: false
    },
    {
      id: 'house',
      name: 'Rumah',
      icon: '🏠',
      category: 'populasi',
      description: 'Menambah batas populasi +10. Harus berjarak dari rumah lain.',
      buildable: true,
      maxPerKingdom: null,
      claimRadius: 6,
      width: 1,
      height: 1,
      hp: 800,
      populationBonus: 10,
      minDistanceFromSameTypeTiles: 5,
      cost: { wood: 50, stone: 30 },
      requiresOwnTerritory: true,
      leavesRuin: false
    },
    {
      id: 'woodcutterHut',
      name: 'Pondok Penebang Kayu',
      icon: '🪓',
      category: 'sumber_daya',
      description: 'Harus dekat hutan/pohon. Mengumpulkan kayu.',
      buildable: true,
      maxPerKingdom: null,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 500,
      populationBonus: 0,
      requiresNearResource: 'tree',
      nearRadiusTiles: 3,
      cost: { wood: 30 },
      requiresOwnTerritory: false,
      leavesRuin: true
    },
    {
      id: 'stoneMinerHut',
      name: 'Pondok Penambang Batu',
      icon: '⛏️',
      category: 'sumber_daya',
      description: 'Harus dekat deposit batu. Mengumpulkan batu.',
      buildable: true,
      maxPerKingdom: null,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 500,
      populationBonus: 0,
      requiresNearResource: 'stone',
      nearRadiusTiles: 3,
      cost: { wood: 40, stone: 20 },
      requiresOwnTerritory: false,
      leavesRuin: true
    },
    {
      id: 'goldMinerHut',
      name: 'Pondok Penambang Emas',
      icon: '🪙',
      category: 'sumber_daya',
      description: 'Harus dekat deposit emas. Mengumpulkan emas.',
      buildable: true,
      maxPerKingdom: null,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 500,
      populationBonus: 0,
      requiresNearResource: 'gold',
      nearRadiusTiles: 3,
      cost: { wood: 40, stone: 30 },
      requiresOwnTerritory: false,
      leavesRuin: true
    },
    {
      id: 'ironMinerHut',
      name: 'Pondok Penambang Besi',
      icon: '⚙️',
      category: 'sumber_daya',
      description: 'Harus dekat deposit besi. Mengumpulkan besi.',
      buildable: true,
      maxPerKingdom: null,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 500,
      populationBonus: 0,
      requiresNearResource: 'iron',
      nearRadiusTiles: 3,
      cost: { wood: 40, stone: 30 },
      requiresOwnTerritory: false,
      leavesRuin: true
    },
    {
      id: 'archerBarrack',
      name: 'Barak Pemanah',
      icon: '🏹',
      category: 'barak',
      description: 'Melatih unit pemanah. Maksimal 3 per kerajaan.',
      buildable: true,
      maxPerKingdom: 3,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 1200,
      populationBonus: 0,
      cost: { wood: 80, stone: 50 },
      requiresOwnTerritory: true,
      leavesRuin: false
    },
    {
      id: 'swordsmanBarrack',
      name: 'Barak Ksatria',
      icon: '⚔️',
      category: 'barak',
      description: 'Melatih unit ksatria. Maksimal 3 per kerajaan.',
      buildable: true,
      maxPerKingdom: 3,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 1300,
      populationBonus: 0,
      cost: { wood: 90, stone: 60, iron: 20 },
      requiresOwnTerritory: true,
      leavesRuin: false
    },
    {
      id: 'cavalryBarrack',
      name: 'Barak Kavaleri',
      icon: '🐎',
      category: 'barak',
      description: 'Melatih unit kavaleri. Maksimal 3 per kerajaan.',
      buildable: true,
      maxPerKingdom: 3,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 1300,
      populationBonus: 0,
      cost: { wood: 90, stone: 50, iron: 30 },
      requiresOwnTerritory: true,
      leavesRuin: false
    },
    {
      id: 'specialBarrack',
      name: 'Barak Khusus',
      icon: '⭐',
      category: 'barak',
      description: 'Melatih unit khusus kerajaan. Maksimal 1 per kerajaan.',
      buildable: true,
      maxPerKingdom: 1,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 1500,
      populationBonus: 0,
      cost: { wood: 100, stone: 80, gold: 50 },
      requiresOwnTerritory: true,
      leavesRuin: false
    },
    {
      id: 'statue',
      name: 'Patung',
      icon: '🗿',
      category: 'khusus',
      description: 'Ukuran besar, desain berbeda tiap kerajaan. Tidak mengklaim wilayah.',
      buildable: true,
      maxPerKingdom: null,
      claimRadius: 0,
      width: 2,
      height: 2,
      hp: 1500,
      populationBonus: 0,
      cost: { wood: 50, stone: 80, gold: 30 },
      requiresOwnTerritory: true,
      leavesRuin: false
    },
    {
      id: 'warehouse',
      name: 'Gudang Sumber Daya',
      icon: '📦',
      category: 'ekonomi',
      description: 'Menyimpan sumber daya. Maksimal 3 per kerajaan.',
      buildable: true,
      maxPerKingdom: 3,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 1000,
      populationBonus: 0,
      cost: { wood: 80, stone: 60 },
      requiresOwnTerritory: true,
      leavesRuin: false
    },
    {
      id: 'farm',
      name: 'Pertanian',
      icon: '🌾',
      category: 'sumber_daya',
      description: 'Harus dekat rawa. Menghasilkan makanan.',
      buildable: true,
      maxPerKingdom: null,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 400,
      populationBonus: 0,
      requiresNearTerrain: 'swamp',
      nearRadiusTiles: 3,
      cost: { wood: 40, stone: 20 },
      requiresOwnTerritory: false,
      leavesRuin: true
    },
    {
      id: 'watchtower',
      name: 'Menara Pengawas',
      icon: '🗼',
      category: 'pertahanan',
      description: 'Menyerang pasukan musuh. Wajib di wilayah sendiri.',
      buildable: true,
      maxPerKingdom: null,
      claimRadius: 2,
      width: 1,
      height: 1,
      hp: 900,
      populationBonus: 0,
      cost: { wood: 60, stone: 80 },
      requiresOwnTerritory: true,
      leavesRuin: false
    }
  ],

  // ============================================================
  // CAMERA & RENDER SETTINGS
  // ============================================================
  tileSize: 32, // pixel per tile
  camera: {
    minZoom: 0.5,
    maxZoom: 2.5,
    defaultZoom: 1.0,
    zoomStep: 0.25,
    wheelZoomSensitivity: 0.0015,
    panSpeed: 15, // Disimpan untuk pengembangan keyboard/nanti.
    // Ambang ketukan agar tap untuk menempatkan bangunan tidak dianggap geser kamera.
    tapMaxDistancePx: 10,
    tapMaxDurationMs: 500
  },
  render: {
    maxDevicePixelRatio: 2, // Batasi beban render di HP resolusi tinggi.
    tileDetailMinPixels: 9, // Detail medan digambar saat petak cukup besar.
    backgroundColor: '#0d1310',
    // Visual wilayah kerajaan & pratinjau penempatan.
    territoryTintAlpha: 0.2,
    territoryBorderAlpha: 0.85,
    territoryBorderWidth: 2,
    placementValidFill: 'rgba(46, 204, 113, 0.34)',
    placementInvalidFill: 'rgba(231, 76, 60, 0.4)',
    placementValidStroke: '#2ECC71',
    placementInvalidStroke: '#E74C3C',
    ruinColor: '#6f665c'
  },

  // ============================================================
  // WORKER SETTINGS - GDD Bagian 11, 6, 10
  // ============================================================
  worker: {
    // Kecepatan warga dasar (tile per detik). Nilai sementara.
    speedTilesPerSecond: 2.0
  },

  // ============================================================
  // PENGUMPULAN SUMBER DAYA - GDD Bagian 7, 9, 11, 13 (Usulan Pengujian)
  // Semua angka di bawah ini sementara untuk pengujian, belum final.
  // ============================================================
  resourceGathering: {
    // Jarak cari sumber daya dari posisi pondok (petak Chebyshev). Sementara.
    searchRadiusTiles: 8,
    // Jeda (detik) sebelum pekerja mencari sumber daya lagi jika tidak ketemu. Sementara.
    searchRetrySeconds: 2.0,
    // Waktu mengambil/memanen di sumber daya (detik). Sementara.
    gatherDurationSeconds: 1.5,
    // Jumlah bawaan per perjalanan dari pondok ke sumber daya. Sementara.
    carryAmount: {
      wood: 10,
      stone: 10,
      gold: 10,
      iron: 10
    },
    // Produksi pertanian (tanpa berjalan): jumlah makanan per siklus. Sementara.
    farmProduceAmount: 5,
    // Interval produksi pertanian (detik). Sementara.
    farmProduceIntervalSeconds: 3.0
  },

  // ============================================================
  // RESPAWN SUMBER DAYA - GDD Bagian 7 (Usulan Pengujian)
  // Waktu tunggu respawn per jenis ada di resourceTypes.respawnSeconds.
  // ============================================================
  resourceRespawn: {
    // Radius acak (petak Chebyshev) dari lokasi semula untuk mencari lokasi baru.
    // Nilai sementara untuk pengujian, belum final.
    radiusTiles: 5,
    // Jeda sebelum coba lagi jika tidak ada lokasi valid (detik). Sementara.
    retrySeconds: 5
  },

  // ============================================================
  // GAME LOOP - GDD Bagian 21
  // ============================================================
  gameLoop: {
    // Tick per detik (fixed timestep). Nilai sementara untuk pengujian.
    ticksPerSecond: 20,
    // Tampilkan penghitung tick di layar (debug).
    showTickCounter: false
  },

  // ============================================================
  // COLORS & UI
  // ============================================================
  ui: {
    panelBackground: 'rgba(20, 20, 30, 0.9)',
    panelBorder: '#444',
    textColor: '#EEE',
    highlightColor: '#F1C40F',
    buttonBackground: '#34495E',
    buttonHover: '#2C3E50',
    buttonActive: '#1ABC9C',
    buttonDisabled: '#7F8C8D',
    healthBarBg: '#2C2C2C',
    healthBarFg: '#E74C3C',
    resourceColors: {
      wood: '#8B4513',
      food: '#F39C12',
      stone: '#95A5A6',
      iron: '#7F8C8D',
      gold: '#F1C40F'
    }
  }
};

export default GameConfig;