# Laporan Implementasi: Tugas 05 - Pertempuran Dasar (Bagian A & B)

## Ringkasan
Implementasi sistem pertempuran dasar untuk perintah serang dari pemain (bagian A dan B sampai "Warga mati melepas pekerjaannya").

## Perubahan yang Dilakukan

### 1. Konfigurasi HP Bangunan & Warga (Bagian A) - `src/config/gameConfig.js`
- **Kastil**: 3000 HP (dari 5000)
- **Barak (Pemanah/Ksatria/Kavaleri/Khusus)**: 600 HP (dari 1200-1500)
- **Menara Pengawas**: 600 HP (dari 900)
- **Gudang**: 400 HP (dari 1000)
- **Patung**: 800 HP (dari 1500)
- **Rumah**: 250 HP (dari 800)
- **Pondok (Kayu/Batu/Emas/Besi)**: 250 HP (dari 500)
- **Pertanian**: 250 HP (dari 400)
- **Warga**: 50 HP, tidak menyerang (ditambahkan ke `WorkerSystem.js`)

### 2. Unit Production System - `src/core/UnitProductionSystem.js`
- Menambahkan `hp`, `maxHp`, dan `attackCooldown` ke unit saat spawn dari statistik `GameConfig.unitStats` (GDD Bagian 19 usulan pengujian).
- Menambahkan method `removeUnit(unitId)` untuk menghapus unit yang mati.

### 3. Worker System - `src/core/WorkerSystem.js`
- Menambahkan `hp: 50` dan `maxHp: 50` ke warga saat dibuat.

### 4. Combat System (Baru) - `src/core/CombatSystem.js`
Sistem baru yang menangani:
- **Update attack cooldown** untuk semua unit setiap tick.
- **Proses serangan**: Unit dengan `command='attack'` dan `_attackArrived=true` menyerang target tiap jeda serang.
- **Damage calculation**: Menggunakan `damage` dari `unitStats`, dengan bonus +10 untuk target favorit kerajaan (GDD Bagian 19).
- **Target resolution**: Mendukung unit, bangunan, dan warga (worker).
- **Range check**: Jangkauan sama untuk semua jenis target.
- **Kematian unit**: Hapus dari `UnitProductionSystem`, kurangi populasi kerajaannya.
- **Kematian warga**: Hapus dari `WorkerSystem`, kurangi populasi, lepas pekerjaan.
- **Kematian bangunan**: Delegasikan ke `BuildingSystem.destroyBuilding()` (handle reruntuhan, klaim, storage).
- **Health bars**: Method `getHealthBars()` mengembalikan daftar unit/bangunan/warga yang HP-nya tidak penuh untuk rendering.

### 5. Game Session - `src/core/GameSession.js`
- Mengimpor dan menginstansiasi `CombatSystem`.
- Menambahkan `combatSystem.onBuildingDestroyed` ke callback `buildingSystem.onBuildingDestroyed`.
- Mengekspos `combatSystem` ke `GameScreen`.

### 6. Game Screen - `src/render/GameScreen.js`
- Menerima `combatSystem` dari session.
- Mendaftarkan `combatSystem.update(dt)` di game loop.
- Meneruskan `combatSystem` ke `MapRenderer`.

### 7. Map Renderer - `src/render/MapRenderer.js`
- Menerima `combatSystem` di constructor.
- Menambahkan `_drawHealthBars()` yang menggambar bar HP tipis di atas unit/bangunan/warga yang terluka (HP < maxHp).
- Bar HP: background abu-abu gelap, foreground merah, border hitam tipis.
- Hilang saat HP penuh (ratio >= 1).

## Aturan yang Diimplementasikan (Sesuai Tugas 05 Bagian A & B)
✅ HP bangunan dan warga sesuai usulan  
✅ Unit menyerang pakai HP, damage, range, attack cooldown dari GDD 19  
✅ Pemanah berhenti di jarak tembak; unit jarak dekat menempel  
✅ Jika petak pendekatan penuh, unit cari petak kosong terdekat di sekitar target  
✅ Target: warga, pasukan, bangunan musuh (jangkauan sama)  
✅ Bar HP tipis di atas yang terluka; hilang jika penuh  
✅ Unit HP 0 -> mati, hilang, populasi berkurang  
✅ Warga mati -> lepas pekerjaan, populasi berkurang  
✅ Bangunan HP 0 -> hancur (via BuildingSystem callback)  

## Belum Diimplementasikan (Sesuai Instruksi "JANGAN")
❌ Deteksi musuh otomatis  
❌ Serangan balik otomatis  
❌ Pertahanan kastil/menara  
❌ AI  
❌ Perlindungan warga  
❌ Bangunan hancur detail (reruntuhan, gudang hilang isi, dll) - bagian B lanjutan  

## Catatan
- Semua angka statistik (HP, damage, range, cooldown) masih **usulan pengujian** dari GDD Bagian 19, belum final.
- Bonus target favorit +10 damage (usulan).
- Health bar visual sederhana, bisa diganti tanpa ubah logika (GDD Bagian 21).