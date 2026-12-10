# Laporan Perubahan

## Masalah
Saat banyak pasukan diperintah bersama, semua menuju satu titik sehingga menumpuk dan sulit dipilih satu per satu.

## Perubahan
- `src/config/gameConfig.js`
  - Tambah `troopMovement` (nilai sementara, belum final):
    - `maxUnitsPerTile: 1` — satu petak maksimal satu pasukan.
    - `goalSearchRadiusTiles` — batas perluasan pencarian petak kosong.
    - `rangedStandoffMinRatio` / `rangedStandoffMaxRatio` — pita jarak berhenti pemanah/siege.
    - `idleSeparationRadiusTiles` — radius geser saat pasukan diam berdempetan.
- `src/core/TroopCommandSystem.js`
  - **Pindah**: petak tujuan dicari melingkar dari titik ketuk (petak tetangga dulu, melebar bila penuh). Tiap unit mendapat petak berbeda dan tidak memakai petak yang ditempati unit lain atau tujuan unit lain. Titik jaga tiap unit ikut berbeda.
  - **Serang**: tiap unit mendapat petak pendekatan sendiri. Unit jarak dekat dipilihkan petak di sekeliling target; pemanah/siege berhenti pada pita jarak tembak sehingga tidak berdempetan. Petak pendekatan dihitung sekali per posisi target, bukan tiap tick.
  - **Diam**: pasukan idle yang berbagi satu petak digeser halus ke petak kosong terdekat, lalu titik jaga diperbarui.
  - **Performa**: okupansi petak dibangun sekali per tick; pencarian petak hanya melingkar dalam radius terbatas (tidak memindai seluruh peta); pencarian jalur tetap dibatasi per tick.
- Seleksi (`src/render/GameScreen.js`) tidak diubah alurnya: `_findPlayerUnitAtWorld` sudah memilih unit terdekat dari titik ketuk, dan kotak seleksi tetap sama.
- `src/render/MapRenderer.js`: posisi gambar unit diperbaiki agar memakai titik tengah petak (`unit.px`/`unit.py`) tanpa tambahan setengah petak. Sebelumnya sprite tergeser dari posisi logis sehingga ketukan pada sprite bisa meleset; sekarang sprite, penanda seleksi, dan kotak seleksi sejajar.

## Pengujian
Simulasi Node dengan peta kosong:
- 8 pasukan menumpuk diperintah pindah: 8 petak tujuan unik, semuanya sampai dan berhenti di petak berbeda.
- 11 pasukan (5 jarak dekat + 6 pemanah) menyerang satu target: 11 petak akhir unik; pemanah berhenti di jarak tembak (sekitar 4–5,5 petak) dan tidak berdempetan.
- 3 pasukan idle ditumpuk pada satu petak: bergeser halus ke 3 petak berbeda.
- Pindah ke sudut peta (0,0): pencarian tetap terbatas dan unit menyebar.

## Catatan
- Semua angka di `troopMovement` masih sementara untuk pengujian.
- Bila petak ideal di sekitar target sudah penuh, unit memakai petak kosong terdekat berikutnya (bisa di luar jangkauan serang sampai ada ruang). Belum ada sistem damage/HP, jadi perilaku menyerang belum diuji penuh.
- Tidak ada perubahan damage, HP, AI, atau UI baru.
