# Laporan Perbaikan Warga Tidak Bergerak

## Penyebab
- `WorkerSystem.update` sudah terdaftar di `GameLoop` (`GameScreen.mount`), jadi penugasan dan gerak warga berjalan tiap tick.
- Bukti uji Node: setelah 4 pondok dibangun, warga langsung berpindah ke `moving_to_job`, lalu `working`. Nama `typeId` bangunan cocok dengan `JOB_BUILDING_TYPES`, dan pencarian kerja diulang setiap `update`.
- Penyebab tampilan: `GameScreen` hanya menggambar ulang peta lewat `_requestRender()` saat ada interaksi. Tidak ada render berkelanjutan. Akibatnya `px/py` warga berubah di state, tetapi kanvas tidak digambar ulang sehingga warga tampak diam.

## Perbaikan
- Callback update warga sekarang memanggil `_requestRender()` setelah `workerSystem.update(dt)`.
- Tidak ada perubahan aturan GDD, `WorkerSystem`, atau sistem lain.

## File Diubah
- `src/render/GameScreen.js`

## Cara Tes
1. Jalankan permainan, bangun pondok/pertanian kosong.
2. Tunggu beberapa detik; warga menganggur harus terlihat berjalan ke bangunan lalu bekerja.
3. Uji logika Node: buat sesi, bangun 4 pondok, jalankan `workerSystem.update` berulang. Warga harus mencapai status `working`.

## Masih Belum Beres
- Warga bisa butuh puluhan detik jika bangunan jauh (kecepatan 2 petak/detik).
- Kegagalan pencarian jalur masih diam-diam; warga mencoba lagi tiap 1 detik tanpa pesan.
- Peta digambar ulang setiap tick (20 fps); masih bisa dioptimalkan nanti.
- Sesuai batasan tugas, pengumpulan sumber daya, gudang, AI, dan pertempuran belum ditambahkan.
