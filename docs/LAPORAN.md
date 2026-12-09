# Laporan Singkat

## Tugas
- Baca GDD Bagian 7 (`docs/gdd/03-peta-sumberdaya.md`) dan kode sumber daya terkait (`MapGenerator.js`, `WorkerSystem.js`, `BuildingSystem.js`, `GameScreen.js`, `gameConfig.js`).
- Tambah aturan respawn sumber daya ke GDD.
- Implementasi respawn sumber daya yang habis.

## Perubahan GDD
- `docs/gdd/03-peta-sumberdaya.md` (Bagian 7): sumber daya habis respawn setelah masa tunggu di lokasi BERBEDA tetapi masih sekitar lokasi semula (beberapa petak), dekat pondok terkait. Lokasi baru harus sesuai jenis medan, tidak boleh menimpa/menyatu dengan bangunan, dan tidak boleh menimpa sumber daya lain. Jika tidak ada lokasi valid, sistem coba lagi berkala; sumber daya tidak boleh hilang selamanya.

## Perubahan Kode
- `src/config/gameConfig.js`: tambah `resourceRespawn` (nilai sementara, belum final) berisi `radiusTiles: 5` (radius acak sekitar lokasi semula) dan `retrySeconds: 5` (jeda coba ulang saat lokasi valid belum ada). Waktu tunggu respawn tetap pakai `resourceTypes.*.respawnSeconds` (pohon 180 dtk, batu 480 dtk, emas 600 dtk, besi 600 dtk) sesuai GDD.
- `src/core/BuildingSystem.js`: tambah antrian `pendingResourceRespawns` (timer ringan, tanpa scan seluruh peta tiap tick), `scheduleResourceRespawn(node)` untuk menghapus node habis dari peta aktif lalu menjadwalkan respawn, dan `update(dt)` untuk menghitung mundur timer via tick GameLoop. Pemilihan lokasi baru acak dalam radius dari lokasi semula, bukan di lokasi semula; validasi: dalam peta, bukan bangunan/occupancy, bukan sumber daya lain, dan cocok jenis medan (kayu hanya hutan; deposit batu/besi/emas di petak walkable non-hutan, serta tidak di rawa/gunung sesuai batasan tugas).
- `src/core/WorkerSystem.js`: saat node habis (`_removeResourceNodeIfDepleted`) sekarang mendelegasikan ke `BuildingSystem.scheduleResourceRespawn()` agar masuk antrian respawn (ada fallback defensif).
- `src/render/GameScreen.js`: memanggil `buildingSystem.update(dt)` pada callback tick GameLoop (sebelum `workerSystem.update(dt)`) agar timer respawn berjalan.

## Catatan
- Tidak menambah produksi warga, AI, pertempuran, atau UI.
- Pekerja pondok yang menunggu tetap menemukan sumber daya respawn lewat logika pencarian existing (`_findNearestResourceNode`).
- Jika penempatan respawn gagal (area penuh/tidak cocok), entry tetap di pending dan dicoba lagi berkala (`retrySeconds`).
- Pemeriksaan sintaks: `node --check` lulus untuk file JS yang diubah.
