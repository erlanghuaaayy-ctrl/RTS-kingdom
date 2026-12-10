# Ringkasan: Produksi Pasukan (Tahap Awal)

## Yang ditambahkan
- Nilai sementara di GDD Bagian 14: biaya unit, 1 populasi per unit, dan pembayaran saat konfirmasi (kastil dulu, lalu gudang paling penuh).
- `src/core/UnitProductionSystem.js`: antrean per barak, satu unit dilatih bergantian, beberapa barak berjalan bersamaan.
- Biaya dibayar saat konfirmasi lewat `StorageSystem.spend`; antrean ikut dihitung untuk batas populasi.
- Unit selesai muncul di sekitar barak asalnya lalu diam; populasi kerajaan ikut bertambah.
- Panel barak di `GameScreen`: nama barak, tombol +/-, konfirmasi, jumlah antrean, dan bar progres.
- `MapRenderer` menggambar unit dengan bentuk/warna sederhana per jenis.
- Jika barak hancur, `onBuildingDestroyed` menghapus antrean/progres tanpa refund (belum ada cara menghancurkan bangunan).

## Nilai sementara
- Biaya: pemanah 50 makanan + 40 kayu; ksatria 60 makanan + 40 besi; kavaleri 80 makanan + 50 besi + 30 emas; unit khusus 150 makanan + 100 besi + 100 emas (contoh Penunggang Banteng).
- Waktu: pemanah 8 dtk; ksatria 10 dtk; kavaleri 12 dtk; unit khusus 40 dtk.
- Biaya unit khusus dipakai sama untuk semua kerajaan sampai angka per kerajaan ditentukan.
- Statistik tempur GDD Bagian 19 tetap tersimpan di `gameConfig.js` dan belum dipakai.

## File utama
- `src/core/UnitProductionSystem.js` (baru)
- `src/core/GameSession.js`
- `src/config/gameConfig.js`
- `src/render/GameScreen.js`
- `src/render/MapRenderer.js`
- `style.css`
- `docs/gdd/06-pasukan-tempur.md`

## Belum dikerjakan
Seleksi/gerak pasukan, pertempuran, AI, pertahanan kastil/menara, dan kematian unit.
