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
- Mengetuk satu pasukan milik pemain untuk memilihnya.
- Menekan-tahan lalu menyeret untuk membuat kotak seleksi yang memilih semua pasukan pemain di dalamnya. Seret biasa (tanpa tahan) menggeser kamera.
- Membatalkan pilihan: mengetuk lagi pasukan yang sudah terpilih, atau tombol kecil "X".

Hanya pasukan milik pemain yang bisa dipilih. Pasukan terpilih diberi penanda jelas.

Ada dua perintah pasukan:
1. **Serang target**: dengan pasukan terpilih, ketuk unit atau bangunan musuh. Pasukan berjalan ke target dan berhenti saat target berada dalam jangkauan serangnya.
2. **Pindah**: dengan pasukan terpilih, ketuk tanah kosong yang bisa dilalui. Pasukan berjalan ke sana, dan posisi itu menjadi titik jaga baru mereka. Jika petak tujuan tidak bisa dilalui atau tidak terjangkau, perintah diabaikan dan tampilkan pesan singkat.

Tidak ada perintah patroli, bertahan, mengikuti, atau mundur.

Pasukan baru memakai area sekitar barak asalnya sebagai titik jaga. Tiap pasukan punya titik jaga sendiri.

Jika target hancur atau tidak ada target, pasukan kembali ke titik jaga terakhirnya lalu diam. Saat tidak punya perintah aktif, pasukan diam di titik jaga.

## 16. SISTEM PERTEMPURAN

Semua pasukan dapat menyerang semua jenis target milik musuh:
- Warga.
- Pasukan biasa.
- Pasukan khusus.
- Bangunan.

Semua unit menggunakan perilaku dasar pertempuran yang sama. Perbedaan unit hanya pada statistik seperti HP, damage, kecepatan gerak, jangkauan serangan, dan jeda antarserangan.

Jangkauan serangan unit tetap sama baik saat menyerang bangunan maupun pasukan.

Pemanah memiliki jangkauan jauh. Saat target berada dalam jangkauan tembak, pemanah berhenti di jarak tembak (tidak perlu menempel). Ksatria dan kavaleri adalah unit jarak dekat sehingga harus mendekati target.

PERINTAH SERANG
- Jika pemain memberi perintah menyerang target tertentu, pasukan fokus menuju target itu.
- Pasukan berjalan memakai pencarian jalur (8 arah). Hutan/rawa melambat; gunung dan tumpukan batu besar tidak bisa dilewati.
- Pasukan berhenti saat target berada dalam jangkauan serangnya.
- Jika target hancur atau tidak ada target, pasukan kembali ke titik jaga terakhirnya lalu diam.

PERINTAH PINDAH
- Pasukan berjalan ke petak tujuan yang bisa dilalui.
- Posisi tujuan menjadi titik jaga baru pasukan tersebut.
- Setelah sampai, pasukan diam di titik jaga itu.

KEMBALI KE TITIK JAGA
- Pasukan kembali ke titik jaga terakhirnya (bukan ke barak asal) saat target hilang/tidak ada.
- Setelah sampai di titik jaga, pasukan diam.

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
