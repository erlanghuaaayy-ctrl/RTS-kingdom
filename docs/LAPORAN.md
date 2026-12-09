# Laporan Bug: Warga Baru Menumpuk di Satu Pondok

## Masalah
Warga baru dari antrean kastil menumpuk bekerja di satu pondok yang sudah ada pekerjanya, sedangkan pondok/pertanian baru tetap kosong.

Acuan aturan: GDD Bagian 11 — satu pekerja per pondok, satu per pertanian, satu per menara pengawas.

## Bukti Kode (sebelum perbaikan)

### 1) Penandaan "bangunan terisi" hanya saat MOVING_TO_JOB/WORKING
`src/core/WorkerSystem.js` fungsi `_isJobTaken(buildingId)`:
```js
return this.allWorkers.some(
  (worker) =>
    worker.jobBuildingId === buildingId &&
    (worker.state === WORKER_STATE.MOVING_TO_JOB || worker.state === WORKER_STATE.WORKING)
);
```
Status aktif lain yang masih memegang pekerjaan **tidak dihitung**: `MOVING_TO_RESOURCE`, `GATHERING`, `RETURNING_TO_HUT`.

Padahal:
- saat dipilih, pekerja langsung ditandai: `_assignWorkerToJob()` mengisi `worker.jobBuildingId = building.id` dan `worker.state = MOVING_TO_JOB` (sebelum tiba).
- saat tiba, status menjadi `WORKING`.
- untuk pondok, setelah `WORKING` pekerja berangkat mengambil sumber daya: `_startTripToResource()` mengubah state ke `MOVING_TO_RESOURCE` (jobBuildingId tetap). Saat mengambil: `GATHERING`. Saat balik ke pondok: `RETURNING_TO_HUT`. Selama fase-fase ini `_isJobTaken()` mengembalikan `false`, sehingga pondok tampak kosong.

Ini menjawab pertanyaan:
- Bangunan ditandai terisi saat pekerja DIPILIH (jobBuildingId + state MOVING_TO_JOB diset di `_assignWorkerToJob`) — **ya, sudah benar**.
- Tetapi pengecekan "terisi" tidak menghitung pekerja yang sedang berjalan/ambil/balik terkait bangunan itu — **ini penyebab utama**.

### 2) Pekerja baru dari antrean kastil masuk jalur yang sama
`src/core/CitizenProductionSystem.js` saat produksi selesai:
```js
const worker = this.workerSystem.addWorker(
  factionId,
  spawn.x,
  spawn.y,
  spawn.x,
  spawn.y
);
```
`src/core/WorkerSystem.js` `addWorker()` membuat worker dengan `createWorker()` (state `IDLE`, `jobBuildingId: null`, `assignmentCooldown: 0`) lalu memasukkan ke `workersByFaction` dan `allWorkers` — struktur yang sama dengan warga awal dari `_initializeWorkers()`.  
`_assignJobs()` memindai semua `allWorkers` per faction dan memilih worker `IDLE` tanpa `jobBuildingId` dengan cooldown habis. Jadi warga baru **ikut jalur pencarian pekerjaan yang sama**.

### 3) "Bangunan kosong" tidak menghitung pekerja yang sedang berjalan menuju bangunan
`_findAvailableJobs()` hanya menolak bangunan jika `_isJobTaken()` true. Karena `_isJobTaken()` hanya menghitung `MOVING_TO_JOB|WORKING`, pekerja yang sedang `MOVING_TO_RESOURCE/GATHERING/RETURNING_TO_HUT` (dan seharusnya masih dianggap pemilik pekerjaan) tidak dihitung. Akibatnya bangunan yang pekerjanya sedang keluar mengambil sumber daya dianggap kosong dan bisa diberi pekerja lain.

Skenario penumpukan (pondok):
1. W1 ditugaskan ke Pondok A (MOVING_TO_JOB) → terhitung, aman.
2. W1 tiba (WORKING) → terhitung, aman.
3. W1 berangkat ambil kayu (MOVING_TO_RESOURCE, jobBuildingId masih A) → **tidak terhitung**, Pondok A tampak kosong.
4. W2 (idle, baru dari antrean) dipilih, menemukan Pondok A sebagai lowongan terdekat, ditugaskan ke A.
5. W1 kembali (RETURNING_TO_HUT) lalu WORKING; W2 juga bisa sampai WORKING → dua pekerja pada satu pondok. Siklus berulang, warga baru terus "ditarik" ke pondok yang sama saat pemiliknya sedang keluar, sementara pondok/pertanian baru tidak pernah kebagian.

Pertanian tidak memicu siklus ini karena pekerja farm tetap `WORKING` (tidak berganti ke state pengumpulan), tetapi tetap terdampak karena pekerja idle lebih dulu dicuri oleh pondok yang tampak kosong.

### 4) Penugasan saat bangunan baru selesai
Tidak ada reset penugasan khusus saat bangunan selesai. `_assignJobs()` berjalan setiap update (`update()` memanggil `_assignJobs()` lalu memperbarui worker) dan selalu memindai lowongan (`_findAvailableJobs`) serta worker idle. Jadi bangunan baru seharusnya otomatis diambil worker idle pada tick berikutnya. Masalahnya bukan reset, melainkan lowongan dihitung salah (poin 1/3) sehingga worker idle direbut oleh pondok lama yang salah terdeteksi kosong.

Catatan tambahan: `onBuildingDestroyed()` sebelumnya hanya mengembalikan worker berstatus `MOVING_TO_JOB/WORKING`; worker berstatus `MOVING_TO_RESOURCE/GATHERING/RETURNING_TO_HUT` tidak langsung di-reset (baru pulih saat cek berikutnya di update movement/gather). Ini tidak menyebabkan dobel-assign ke bangunan baru, tapi tidak konsisten.

## Penyebab Akar
`_isJobTaken()` memakai daftar status yang tidak lengkap (hanya `MOVING_TO_JOB` dan `WORKING`), sehingga pekerja pondok yang sedang dalam siklus pengumpulan (keluar/ambil/balik) tidak dihitung sebagai pemegang pekerjaan.

## Perbaikan Minimal
File: `src/core/WorkerSystem.js` (logika saja, tanpa ubah aturan GDD).

1. `_isJobTaken()` diubah agar menghitung semua worker yang masih ditugaskan ke bangunan (semua state aktif pemilik pekerjaan), bukan hanya MOVING_TO_JOB/WORKING:
```js
_isJobTaken(buildingId) {
  return this.allWorkers.some(
    (worker) =>
      worker.jobBuildingId === buildingId &&
      worker.state !== WORKER_STATE.IDLE &&
      worker.state !== WORKER_STATE.RETURNING_TO_CASTLE
  );
}
```
`RETURNING_TO_CASTLE` dikecualikan karena `_startReturningToCastle()` sudah melepas `jobBuildingId = null` (pekerja sudah tidak memegang pekerjaan). Ini membuat MOVING_TO_RESOURCE/GATHERING/RETURNING_TO_HUT tetap dihitung sebagai pemegang slot.

2. `onBuildingDestroyed()` diselaraskan dengan kondisi aktif yang sama (bukan hanya MOVING_TO_JOB/WORKING) agar worker yang sedang keluar/ambil/balik juga langsung dilepas saat bangunan kerjanya hancur. Ini konsistensi kecil, tanpa mengubah aturan ekonomi/penempatan.

## Dampak yang Diharapkan
- Satu pondok/farm/menara pengawas hanya bisa dipegang satu pekerja pada satu waktu, termasuk saat pekerja pondok sedang berjalan mengambil/membawa sumber daya.
- Warga baru dari antrean kastil tetap masuk `allWorkers` sebagai IDLE dan akan mengambil lowongan bangunan baru yang benar-benar kosong.
- Tidak ada perubahan aturan GDD, biaya, kecepatan, atau format data.
