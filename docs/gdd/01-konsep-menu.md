# GDD RTS Kerajaan: konsep-menu

## 1. KONSEP UTAMA

Game RTS 2D tampak atas (top-down) dengan lima kerajaan yang saling bermusuhan. Pemain memilih satu kerajaan dan menghadapi kerajaan-kerajaan AI.

Pemain mengatur pembangunan bangunan dan memberi perintah serang kepada pasukan. Warga/pekerja berjalan dan bekerja secara otomatis. AI mengelola kerajaannya sendiri dan harus mengikuti aturan dasar yang sama dengan pemain.

Gaya visual awal menggunakan pixel art. Nantinya visual dapat diganti menjadi 2D kartun yang lebih detail. Sistem gameplay harus dipisahkan dari aset visual agar pergantian gambar/sprite tidak mengharuskan penulisan ulang logika permainan.

## 2. PENGATURAN SEBELUM PERMAINAN

Pemain mengatur empat hal secara terpisah:
1. Memilih satu dari lima kerajaan.
2. Jumlah lawan AI: 1 sampai 4 kerajaan.
3. Tingkat kesulitan.
4. Ukuran peta: kecil, sedang, atau besar.

Jumlah AI tidak otomatis menentukan ukuran peta. Peta, bentuk medan, posisi awal kerajaan, dan persebaran sumber daya dibuat secara acak setiap permainan.

## 5. KAMERA, VISUAL, DAN ANTARMUKA

- Sudut pandang 2D top-down.
- Kamera dapat digeser bebas ke segala arah.
- Kamera dapat diperbesar dan diperkecil (zoom).
- Kamera tidak otomatis mengikuti unit.
- Antarmuka mengikuti gaya RTS klasik.
- Saat game dibuka, tampilkan menu untuk memilih kerajaan, tingkat kesulitan, jumlah lawan, dan ukuran peta.
- Visual awal menggunakan pixel art; aset dapat ditingkatkan menjadi 2D kartun yang lebih detail.
- Logika gameplay harus terpisah dari aset gambar dan animasi.
