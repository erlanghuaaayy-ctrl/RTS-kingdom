# GDD RTS Kerajaan: pasukan-tempur

## 14. PRODUKSI PASUKAN

Setiap jenis barak memiliki antrean produksi sendiri:
- Maksimal 3 Barak Pemanah.
- Maksimal 3 Barak Ksatria.
- Maksimal 3 Barak Kavaleri.
- Maksimal 1 Barak Khusus.

Pemain memilih barak tertentu, menentukan jumlah unit menggunakan tombol tambah/kurang, lalu mengonfirmasi produksi.

Setiap barak melatih unit satu per satu secara berurutan. Beberapa barak boleh melatih unit secara bersamaan.

Contoh waktu produksi yang masih berupa usulan:
- Pemanah: 8 detik.
- Ksatria: 10 detik.
- Kavaleri: 12 detik.
- Unit khusus: 40 detik.

Biaya unit (nilai sementara untuk pengujian; belum final):
- Pemanah: 50 makanan + 40 kayu.
- Ksatria: 60 makanan + 40 besi.
- Kavaleri: 80 makanan + 50 besi + 30 emas.
- Unit khusus: 150 makanan + 100 besi + 100 emas. Contoh yang diuji: Penunggang Banteng. Nilai ini dipakai sementara untuk unit khusus kerajaan lain sampai angkanya ditentukan.

Setiap unit menghabiskan 1 populasi. Unit yang masih antre ikut dihitung saat mengecek batas populasi.

Biaya dibayar saat konfirmasi produksi: kastil dulu, lalu gudang yang paling penuh.

Unit muncul tepat di barak yang melatihnya, bukan di barak lain. Setelah selesai dilatih, unit menunggu/diam di sekitar barak asalnya.

Jika barak hancur saat proses pelatihan:
- Antrean dan progres pelatihan hilang.
- Sumber daya yang sudah dibayar tidak dikembalikan.
- Unit yang belum selesai dibuat tidak muncul.

## 15. KONTROL PASUKAN PEMAIN

Pemain dapat:
- Mengetuk satu pasukan untuk memilihnya.
- Menahan dan menyeret area berbentuk kotak untuk memilih beberapa pasukan sekaligus.
- Memberi satu jenis perintah manual: menyerang target tertentu.

Tidak ada perintah manual khusus untuk patroli, bertahan, mengikuti, atau mundur.

Pasukan yang sedang tidak menerima perintah akan diam di sekitar barak asalnya. Mereka tetap dapat menyerang musuh yang terdeteksi di dekatnya secara otomatis.

## 16. SISTEM PERTEMPURAN

Semua pasukan dapat menyerang semua jenis target milik musuh:
- Warga.
- Pasukan biasa.
- Pasukan khusus.
- Bangunan.

Semua unit menggunakan perilaku dasar pertempuran yang sama. Perbedaan unit hanya pada statistik seperti HP, damage, kecepatan gerak, jangkauan serangan, dan jeda antarserangan.

Jangkauan serangan unit tetap sama baik saat menyerang bangunan maupun pasukan.

Pemanah memiliki jangkauan jauh. Jika musuh mendekat, pemanah tetap di tempat dan menyerang; pemanah tidak mundur atau kabur secara khusus.

Ksatria dan kavaleri adalah unit jarak dekat sehingga harus mendekati target untuk menyerang.

PERILAKU OTOMATIS SAAT MENJAGA/DIAM
- Pasukan otomatis menyerang unit musuh yang terdeteksi dalam jarak deteksi.
- Jarak deteksi dan batas jarak pengejaran adalah dua pengaturan yang berbeda.
- Setelah musuh dikalahkan, pasukan kembali ke titik diam/penjagaan awal.
- Jika musuh kabur, pasukan hanya mengejar sampai batas pengejaran yang dihitung dari titik diam awal.

PERINTAH SERANG DARI PEMAIN
- Jika pemain memberi perintah menyerang target tertentu, pasukan fokus menuju target itu.
- Pasukan mengabaikan musuh lain yang ditemui di perjalanan selama target yang diperintahkan masih ada.
- Jika target hancur:
  - Jika pasukan berada di luar wilayah musuh, pasukan kembali ke titik awal.
  - Jika pasukan berada di dalam wilayah musuh, pasukan otomatis mencari unit atau bangunan musuh terdekat.
  - Jika tidak ada target lain, pasukan kembali ke titik awal.

SAAT KEMBALI KE TITIK AWAL
Jika dalam perjalanan pulang pasukan berpapasan dengan pasukan musuh, pasukan otomatis menyerang. Pengejaran terhadap musuh yang ditemui saat perjalanan pulang tidak dibatasi jarak; pasukan terus mengejar sampai musuh dikalahkan atau pasukan tidak mampu melanjutkan.

Semua jenis pasukan mengikuti perilaku dasar ini.

## 17. PERTAHANAN KASTIL DAN MENARA PENGAWAS

KASTIL
- Menyerang otomatis pasukan musuh yang masuk ke jangkauan melingkar.
- Dapat menyerang dari segala arah.
- Tidak membutuhkan pekerja/penjaga.
- Memiliki HP paling tinggi.
- Memilih target secara acak dari pasukan musuh yang berada dalam jangkauan.

MENARA PENGAWAS
- Membutuhkan satu warga sebagai penjaga/pemanah.
- Menyerang otomatis pasukan musuh dalam jangkauan melingkar dari segala arah.
- Hanya menyerang pasukan musuh, tidak menyerang bangunan.
- Memilih target secara acak dari pasukan musuh yang berada dalam jangkauan.

Nilai HP, damage, jangkauan, dan jeda serangan kastil serta menara belum ditentukan.
