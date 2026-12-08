# RTS Kerajaan

Dokumen ini merangkum keputusan desain yang sudah dibahas. Angka statistik yang belum disepakati ditandai sebagai contoh atau usulan pengujian, bukan aturan final. Detail yang belum ditentukan tidak boleh dianggap sudah final oleh programmer.

GDD ada di docs/gdd/. Baca HANYA file yang relevan dengan tugas; jangan baca semuanya.

- docs/gdd/01-konsep-menu.md: konsep, pengaturan awal, kamera, UI
- docs/gdd/02-kerajaan.md: lima kerajaan, kesulitan, menang/kalah
- docs/gdd/03-peta-sumberdaya.md: peta, medan, gerak, sumber daya alam
- docs/gdd/04-wilayah-bangunan.md: wilayah, penempatan, bangunan, reruntuhan
- docs/gdd/05-warga-penyimpanan.md: populasi, pekerja, perlindungan, gudang
- docs/gdd/06-pasukan-tempur.md: produksi pasukan, kontrol, pertempuran
- docs/gdd/07-ai.md: ekonomi dan strategi AI (baca juga 02)
- docs/gdd/08-angka-belum-final.md: usulan statistik dan hal belum ditentukan

Proyek sudah berjalan: edit seperlunya, cari dengan grep, jangan scan seluruh proyek.

## 21. PEDOMAN IMPLEMENTASI UNTUK PROGRAMMER

1. Jangan mengubah konsep dasar atau menambahkan sistem besar yang tidak diminta.
2. Semua kerajaan, termasuk AI, harus mengikuti aturan ekonomi, populasi, penempatan, medan, dan waktu produksi yang sama.
3. Pisahkan sistem gameplay dari aset visual agar sprite dapat diganti tanpa mengubah logika.
4. Buat sistem perilaku pasukan yang konsisten untuk semua unit; perbedaan unit berasal dari statistik dan tipe serangan.
5. Buat AI berdasarkan kepribadian masing-masing kerajaan, tetapi tetap gunakan aturan dasar yang sama.
6. Buat peta dan distribusi sumber daya secara acak setiap permainan.
7. Jangan menganggap angka yang ditandai sebagai contoh/usulan sebagai angka final.
8. Jika ada aturan yang belum jelas, jangan menebak atau mengubah desain. Tandai sebagai hal yang perlu dikonfirmasi.
9. Prioritaskan implementasi bertahap dan pengujian setiap sistem sebelum menambahkan fitur berikutnya.
