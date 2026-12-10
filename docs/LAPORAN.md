# Laporan: Pasukan tidak terlihat setelah selesai dilatih

## Ringkasan

Penyebabnya bukan produksi pasukan. Unit memang dibuat, populasi bertambah, dan
biaya sudah terpotong. Masalahnya ada di renderer: fitur seleksi yang belum
di-commit menambahkan variabel yang dipakai tetapi tidak pernah dideklarasikan /
tidak diterima sebagai parameter. Akibatnya `MapRenderer.draw()` melempar
`ReferenceError` tepat sebelum menggambar pasukan, sehingga unit tidak pernah
muncul di peta.

Ada **dua** kesalahan berurutan di `src/render/MapRenderer.js`:

1. `draw(camera, preview)` hanya punya dua parameter, tetapi `GameScreen`
   memanggilnya dengan parameter ketiga:
   `renderer.draw(camera, preview, { selectedUnitIds, selectionBox })`.
   Di dalam `draw()` lalu dipakai `selectedUnitIds` dan `selectionBox` yang
   tidak dideklarasikan. Baris `this._drawUnits(ctx, view, selectedUnitIds)`
   berada sebelum `ctx.restore()`, jadi error terjadi setelah peta, bangunan,
   dan warga digambar, tetapi sebelum unit digambar.
2. Setelah masalah pertama diperbaiki, `drawUnit(...)` juga memakai
   `if (selected)` padahal parameter `selected` tidak ada di daftar
   parameternya. Caller sudah mengirim argumen ke-6, tetapi fungsi tetap
   melempar `ReferenceError` saat unit pertama hendak digambar.

Keduanya regresi dari perubahan seleksi/gerak pasukan yang masih ada di working
tree (diff belum di-commit). Commit terakhir `541d7a8 Produksi pasukan di barak`
sendiri tidak bermasalah; pada versi itu `draw()` tidak memakai opsi seleksi dan
`drawUnit()` belum punya blok `selected`.

## Bukti dari kode

### 1. Unit yang selesai dilatih masuk ke daftar yang dibaca renderer

`src/core/UnitProductionSystem.js` (`update`, sekitar baris 249-252):

```js
this.units.push(unit);
const units = this.unitsByFaction.get(entry.factionId) || [];
units.push(unit);
this.unitsByFaction.set(entry.factionId, units);
```

`MapRenderer._drawUnits` (sekitar baris 357) membaca daftar yang sama:

```js
const units = this.unitProductionSystem.getUnits(faction.id);
```

`getUnits(factionId)` mengembalikan `this.unitsByFaction.get(factionId)`.
Jadi unit tidak salah masuk ke daftar lain.

### 2. Posisi spawn valid, bukan `undefined`/`NaN`/`0,0`

`UnitProductionSystem._findSpawnPosition` memeriksa batas peta dan medan yang
bisa dilalui, lalu mengembalikan koordinat petak serta posisi visual:

```js
if (x < 0 || y < 0 || x >= width || y >= height) continue;
if (TERRAIN_WALKABLE[this.map.terrain[y * width + x]] !== true) continue;
...
return {
  x: tile.x,
  y: tile.y,
  px: tile.x + 0.5 + Math.cos(angle) * offset,
  py: tile.y + 0.5 + Math.sin(angle) * offset
};
```

`px`/`py` selalu berada di sekitar tengah petak spawn yang valid.

### 3. Nama properti renderer sama dengan yang ditulis sistem

Unit menyimpan `px`/`py`; renderer membacanya sebagai `unit.px`/`unit.py`
(`MapRenderer.js` sekitar baris 361-362). Tidak ada ketidakcocokan `x/y`
dengan `px/py`.

### 4. Bukan filter faksi atau culling

Renderer mengulang `this.factions` lalu memanggil `getUnits(faction.id)`, dengan
`faction.id` yang sama seperti saat unit dibuat. Culling memakai margin 4 petak
(`margin = tile * 4`). Unit spawn di sekitar barak pemain dan berada di dalam
area pandang, jadi culling bukan penyebab.

### 5. Bukan perintah jaga/gerak yang langsung memindahkan unit

Unit baru dibuat dengan `command: 'idle'`. `TroopCommandSystem.update()` langsung
melewati unit idle:

```js
if (unit.command === 'idle') {
  continue;
}
```

`guardX/Y/Px/Py` hanya disimpan sebagai titik jaga awal dan tidak mengubah
posisi unit saat dibuat. Perpindahan baru terjadi setelah pemain memberi
perintah pindah/serang.

## Perbaikan

Hanya `src/render/MapRenderer.js`, tanpa mengubah aturan GDD:

- `draw(camera, preview = null, options = {})` sekarang menerima opsi ketiga dan
  mengambil `selectedUnitIds`/`selectionBox` dengan nilai default.
- `drawUnit(..., tile, selected = false)` sekarang menerima parameter
  `selected` yang sudah dipakai di body.

## Validasi

- `node --check src/render/MapRenderer.js` lulus.
- Smoke test dengan canvas tiruan berhasil memanggil `drawUnit` dan menggambar
  kotak seleksi tanpa `ReferenceError`.
- Belum diuji di browser/HP sungguhan; perlu dicek ulang setelah unit selesai
  dilatih di barak.

## Catatan

Tidak ada perubahan pada aturan ekonomi, populasi, penempatan, medan, atau
mekanik pasukan di GDD. Perbaikan murni mengembalikan jalur render unit yang
sebelumnya terputus oleh error JavaScript.
