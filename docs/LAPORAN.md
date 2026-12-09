# Laporan Singkat

## Yang dilakukan
- Memperbarui GDD Bagian 13 (`docs/gdd/05-warga-penyimpanan.md`) dengan keputusan:
  - Kapasitas total 99.999 gabungan semua jenis. Kastil 20% dibulatkan ke bawah; 80% sisanya dibagi rata ke gudang; sisa pembulatan masuk ke gudang pertama (total tepat 99.999).
  - Pekerja menyetor ke gudang terdekat dari pondoknya; jika penuh ke gudang lain; kastil terakhir.
  - Gudang hancur: seluruh isinya hilang (kelima jenis).
  - Pembayaran (bangunan/pasukan) diambil dari kastil dulu, lalu dari gudang yang paling penuh.
  - Catatan sementara: kapasitas dihitung ulang saat gudang dibangun/hancur; isi melebihi kapasitas baru tidak dibuang, setor baru ditolak sampai di bawah kapasitas.
- Menambah sistem penyimpanan terpisah: `src/core/StorageSystem.js`.
  - Setiap kastil/gudang punya isi per jenis dan kapasitas.
  - Stok awal dimasukkan ke kastil.
  - Kapasitas dihitung ulang saat gudang dibangun/hancur.
  - Isi gudang yang hancur dihapus.
  - `faction.resources` disinkronkan sebagai jumlah seluruh penyimpanan (untuk tampilan panel sumber daya).
- Mengintegrasikan ke sistem inti:
  - `src/core/GameSession.js`: membuat `StorageSystem`, mendaftarkan kastil awal, menyuntik ke `BuildingSystem`/`WorkerSystem`, dan merantai callback `onBuildingDestroyed`.
  - `src/core/BuildingSystem.js`: cek bayar/potong biaya lewat `StorageSystem` (fallback lama jika tidak ada); saat bangunan penyimpanan ditempatkan, storage didaftarkan.
  - `src/core/WorkerSystem.js`: cek gudang/penuh/total lewat `StorageSystem`; setor hasil kumpul/pertanian lewat aturan setor (asal = bangunan kerja). Aturan "tanpa gudang tidak mengumpulkan" tetap.

## Asumsi sementara
- Saat kapasitas turun (gudang hancur) dan isi total melebihi kapasitas baru, isi tidak dibuang; penyetoran baru ditolak sampai total di bawah kapasitas.
- "Gudang pertama" untuk sisa pembulatan = gudang dengan urutan pendaftaran paling awal yang masih aktif.
- Jika tidak ada gudang, kapasitas efektif yang terdaftar adalah kapasitas kastil (20%); pekerja tetap tidak mengumpulkan sesuai aturan yang sudah ada.

## Tidak diubah
- Tidak ada UI baru, tidak ada respawn sumber daya, tidak ada produksi warga/AI/pertempuran, dan tidak ada perubahan aturan lain di luar penyimpanan/biaya/setor.
