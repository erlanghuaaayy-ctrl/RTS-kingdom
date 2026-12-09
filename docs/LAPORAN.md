# Laporan

## Tugas
Implementasi pengumpulan sumber daya oleh warga yang sudah bekerja (pondok + pertanian), sesuai GDD yang diminta.

## Yang dikerjakan
- **Pondok sumber daya (kayu/batu/emas/besi)**: pekerja yang sudah ditugaskan ke pondok mencari node sumber daya yang sesuai di dekat pondok, berjalan ke node, mengambil (durasi sementara), lalu kembali ke pondoknya. Saat tiba di pondok, bawaan disetor ke stok kerajaan dan pekerja mengulang siklus. Jika tidak ada sumber daya yang sesuai di dekatnya, pekerja menunggu lalu mencari lagi secara berkala.
- **Pertanian**: pekerja tetap di tempat (tanpa berjalan) dan menghasilkan makanan secara berkala.
- **Syarat gudang (GDD 11)**: tanpa gudang, pekerja tidak mengumpulkan/produksi. Jika gudang belum ada, pekerja tetap bisa berada di pos kerja tetapi menunggu.
- **Batas stok gabungan**: total stok semua jenis sumber daya dibatasi 99.999 gabungan (`GameConfig.totalStorageCapacity`). Kelebihan tidak ditambahkan.
- **Sumber daya alam berkurang/habis**: kapasitas node berkurang saat diambil. Jika habis, node dihapus dari peta/data (`remaining <= 0`, objek hilang). Pohon memakai kapasitas 1.000 (sesuai GDD/contoh); kapasitas ore tetap nilai sementara yang sudah ada di config.
- **Panel HUD**: nilai sumber daya di panel atas diperbarui berkala saat game berjalan agar perubahan stok terlihat.

## File yang diubah
- `src/config/gameConfig.js` — tambah blok `resourceGathering` (jarak cari, jeda cari ulang, durasi ambil, jumlah bawaan, produksi pertanian, interval pertanian). Semua nilai sementara + komentar.
- `src/core/WorkerSystem.js` — logika inti pengumpulan (state gerak/ambil/kembali pondok, produksi pertanian, cek gudang, cek stok penuh, pengurangan node sumber daya, setor ke stok kerajaan).
- `src/render/GameScreen.js` — refresh HUD sumber daya berkala (throttle) saat loop berjalan.

## Catatan / batasan sengaja
- Tidak menambah pembagian kapasitas per gudang, tidak menghapus isi stok saat gudang hancur, tidak ada respawn sumber daya, tidak ada produksi warga/AI/pertempuran.
- Angka pengumpulan/produksi adalah nilai sementara untuk pengujian (bisa diubah di `gameConfig.js`).
- Jika stok penuh saat setor, kelebihan tidak ditambahkan (sesuai tugas).

## Validasi
- `node --check` lulus untuk `src/core/WorkerSystem.js`, `src/config/gameConfig.js`, `src/render/GameScreen.js`.
