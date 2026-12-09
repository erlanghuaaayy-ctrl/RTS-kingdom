# GDD RTS Kerajaan: warga-penyimpanan

## 11. POPULASI, WARGA, DAN PEKERJA

Setiap kerajaan memulai permainan dengan:
- 300 kayu.
- 300 makanan.
- 300 batu.
- 300 besi.
- 300 emas.
- 3 warga biasa.
- Kastil dengan batas populasi awal 10.

Setiap rumah menambah batas populasi sebanyak 10.

Warga dan seluruh pasukan menggunakan batas populasi yang sama. Jika batas populasi tercapai, kastil tidak dapat menghasilkan warga baru dan barak tidak dapat menghasilkan pasukan baru.

Warga dihasilkan oleh kastil. Pasukan dihasilkan oleh barak. Warga tidak diubah menjadi pasukan.

Contoh nilai awal yang masih perlu diuji:
- Waktu menghasilkan satu warga: 10 detik.
- Biaya satu warga: 30 makanan.

Nilai sementara implementasi produksi warga:
- Waktu produksi 10 detik dan biaya 30 makanan.
- Biaya dibayar saat warga masuk antrean: kastil dulu, lalu gudang yang paling penuh.
- Antrean maksimal 5 warga dan diproses satu per satu.
- Warga yang masih antre ikut dihitung dalam batas populasi.
- Warga baru muncul dekat titik kemunculan warga di kastil.

Warga otomatis mencari tempat kerja yang masih kosong:
- Satu pekerja untuk setiap pondok sumber daya.
- Satu pekerja untuk setiap pertanian.
- Satu warga untuk setiap menara pengawas.
Pemain tidak perlu menugaskan pekerja secara manual.

Jika kerajaan belum memiliki gudang, pekerja tidak mengumpulkan sumber daya meskipun pondok sudah tersedia.

Jika bangunan sumber daya hancur, pekerjanya berhenti bekerja dan kembali menjadi warga biasa di area sekitar titik kemunculan warga dekat kastil asalnya.

## 12. PERLINDUNGAN WARGA DI KASTIL

Saat diserang, warga yang sedang bekerja akan berlari menuju kastil dan masuk ke dalamnya setelah menempuh perjalanan. Mereka tidak langsung menghilang atau berpindah tempat secara instan.

Warga yang berlindung di kastil berhenti bekerja sementara.

Warga baru boleh keluar setelah:
1. Kastil tidak lagi sedang diserang.
2. Waktu tunggu perlindungan selesai.

Jika kastil masih diserang, warga tetap berada di dalam meskipun waktu tunggu sudah selesai.

Setelah keluar, warga otomatis mencari pekerjaan yang masih tersedia.

Jika kastil hancur saat warga berada di dalam, warga tersebut ikut hilang/tewas.

## 13. SISTEM PENYIMPANAN SUMBER DAYA

Total kapasitas penyimpanan gabungan adalah 99.999 untuk seluruh jenis sumber daya, bukan 99.999 untuk masing-masing jenis.

Pembagian kapasitas:
- Kastil menyimpan 20% dari total kapasitas (dibulatkan ke bawah).
- Gudang-gudang menyimpan 80% sisanya.
- Bagian gudang dibagi rata sesuai jumlah gudang. Sisa pembulatan dari pembagian rata masuk ke gudang pertama, sehingga total kapasitas (kastil + semua gudang) tepat 99.999.

Aturan setor pekerja:
- Pekerja menyetor ke gudang terdekat dari pondoknya.
- Jika gudang tersebut penuh, setor ke gudang lain.
- Jika semua gudang penuh, setor ke kastil terakhir.

Aturan gudang hancur:
- Jika satu gudang dihancurkan, seluruh isinya hilang (kelima jenis sumber daya).
- Isi kastil dan gudang lain tetap aman.

Aturan pembayaran (bangunan, pasukan):
- Biaya diambil dari kastil dulu.
- Jika stok kastil tidak cukup untuk suatu jenis, sisanya diambil dari gudang yang paling penuh (berdasarkan total isi gudang).

Catatan implementasi sementara:
- Kapasitas dihitung ulang saat gudang dibangun atau hancur. Isi yang melebihi kapasitas baru tidak dibuang; penyetoran baru ditolak sampai total isi di bawah kapasitas.
