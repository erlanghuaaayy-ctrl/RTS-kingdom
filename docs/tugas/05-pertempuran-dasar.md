# Tugas 05: Pertempuran dasar

Ikuti AGENTS.md. Jangan ubah aturan GDD. Jika ragu atau bentrok dengan
GDD, berhenti dan tanya.

## Hemat permintaan (penting)
- Jangan eksplorasi luas. Baca HANYA: docs/gdd/06-pasukan-tempur.md
  (bagian 16), docs/gdd/08-angka-belum-final.md (bagian 19), dan file
  berikut (cek dengan satu grep jika namanya beda):
  src/core/TroopCommandSystem.js, src/core/StorageSystem.js,
  src/core/BuildingSystem.js, src/core/TroopProductionSystem.js,
  src/core/WorkerSystem.js, src/config/gameConfig.js,
  src/render/MapRenderer.js.
- Edit beberapa bagian dalam satu langkah, jangan satu per satu.
- Jangan membaca ulang file yang sudah dibaca.

## A. Tambahkan ke GDD (nilai sementara)
HP bangunan: kastil 3000, barak 600, menara 600, gudang 400, patung 800,
rumah 250, pondok 250, pertanian 250. HP warga 50 (tidak menyerang).

## B. Implementasi (HANYA perintah serang dari pemain)
- Unit yang tiba dalam jangkauan menyerang target memakai HP, damage,
  jangkauan, dan jeda serang dari statistik GDD bagian 19 (di
  gameConfig.js). Pemanah tetap di tempat; unit jarak dekat menempel.
  Jika belum dalam jangkauan (petak sekitar penuh), maju lebih dekat.
- Target: warga, pasukan, atau bangunan kerajaan lain. Jangkauan sama
  untuk semua jenis target.
- Bar HP tipis di atas unit/bangunan yang terluka; hilang jika penuh.
- Unit yang HP-nya habis mati dan hilang; populasi kerajaannya
  berkurang. Warga mati melepas pekerjaannya.
- Bangunan yang HP-nya habis hancur:
  - pertanian dan pondok sumber daya menjadi reruntuhan (GDD bagian 10)
  - bangunan lain hilang begitu saja
  - gudang: isinya hilang, kapasitas kerajaan dihitung ulang
  - barak: antrean dan progres hilang tanpa pengembalian
  - wilayah klaim dihitung ulang; pekerja bangunan itu menganggur
- Target hancur: ikuti GDD bagian 16 (kembali ke titik jaga, atau cari
  target terdekat jika berada di wilayah musuh).
- Kastil hancur: tandai kerajaan itu kalah (belum perlu layar
  menang/kalah).

## JANGAN
Deteksi musuh otomatis, serangan balik otomatis, pertahanan
kastil/menara, AI, perlindungan warga, atau perubahan aturan lain.
Jaga performa HP.

## Selesai
Jalankan node --check pada file yang diubah. Tulis ringkasan singkat
(maks 40 baris) ke docs/LAPORAN.md (timpa).
