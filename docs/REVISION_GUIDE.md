# Panduan revisi

Mulai dari `static/js/config.js`. Ubah satu kelompok pengaturan setiap kali,
refresh browser, lalu cek console sebelum melanjutkan. Gunakan hard refresh
setelah mengganti GLB. Simpan salinan project sebelum menjalankan generator aset.

## Judul dan petunjuk

Ubah `CONTENT.heading`, `headingAccent`, `subtitle`, dan `hints` (kalimat kecil di
bawah layar; kapan masing-masing muncul diatur di `guide.js`). Kalimat kupu-kupu
raksasa ada di `CONFIG.grove.message`. Teks itu dipakai pada mode 3D maupun mode
ringan.

## Isi surat

Semua surat ada di `LETTERS`, berurutan. Tiga yang pertama untuk bunga yang
menyala di taman pertama, yang terakhir untuk bunga biru.

```js
{
  open: "That’s two.",            // baris pertama, sedikit lebih besar
  body: [                         // satu teks untuk setiap paragraf
    "I made most of this at night.",
    "One left in this garden.",
  ],
  sign: "Always yours.",          // baris penutup, boleh dikosongkan
},
```

- `next` (surat ketiga) menunjuk ke surat terakhir, dan hilang sendiri kalau surat
  terakhir sudah dibaca.
- `alone` berisi kata pengganti untuk mode ringan, yang tidak punya taman kedua.
- Jumlah surat harus satu lebih banyak dari jumlah bunga `trigger: true`.
- Kertas menyesuaikan panjang tulisan. Di HP, usahakan paling banyak sekitar 85
  kata per surat supaya bunganya tetap terlihat; lebih dari itu surat bisa digulir.

Teks dipasang sebagai teks biasa, jadi tag HTML akan tampil apa adanya.

## Warna kertas dan ukuran tulisan

Warna tiap kertas ada di `.letter-dialog[data-flower="..."]` di CSS: `--sheet`
(kertas), `--torn` (tepi sobekan), `--ink` (tinta), `--lit` (cahaya dari bunga).
Ukuran tulisan di `.letter-words`, `.letter-open`, dan `.letter-sign`. Serat kertas
dibuat `tools/build_paper.py`.

## Animasi surat

Urutannya ada di baris-baris awal `letter.js`, dalam milidetik: `LEAN` (kamera
mendekat dulu), `FLIGHT` (kertas keluar dari bunga), `UNFOLD` dan `STAGGER`
(lipatan membuka), `HOMEWARD` (berapa kali lebih cepat saat pulang).

Kecepatan menulis ada di `CONFIG.letter`, dalam detik:

```js
letter: {
  characterSeconds: 0.027,
  rest: { word: 0.03, comma: 0.13, sentence: 0.30, line: 0.09, paragraph: 0.38 },
},
```

`characterSeconds` yang lebih besar membuat tulisan lebih pelan; `rest` adalah jeda
di antaranya. Dengan reduced motion, atau saat gerakan taman dijeda, surat langsung
tampil utuh.

Jangan memanggil `letter.open()` dari intro, timer, atau event loading. Satu-satunya
jalur pembuka normal adalah interaksi bunga terpilih di `interaction.js`.

## Menentukan bunga rahasia

Pada `FLOWERS`, hanya objek dengan `trigger: true` yang boleh membuka surat:

```js
{
  id: "moonflower",
  model: "peony",
  x: 0.04,
  z: 0.35,
  scale: 1.56,
  yaw: -0.04,
  lean: -0.03,
  trigger: true,
  regal: true,
  tint: "#f6e4e4",
  delay: 2.1,
},
```

`model`: peony, cosmos, daisy, atau tulip. `regal: true` memberi tepi emas dan
cahaya di inti; dipakai hanya untuk bunga utama di tengah. `x` ke kiri/kanan; `z` mengubah kedalaman;
`scale` ukuran; `yaw` dan `lean` dalam radian; `delay` waktu mulai pertumbuhan.
ID harus unik. Bunga dengan trigger: true selalu dipertahankan pada setiap
kualitas, termasuk setelah array diurutkan ulang. Bila jumlah trigger melebihi
budget kualitas, semua trigger tetap terlihat; jangan membuat semuanya interaktif
karena itu bertentangan dengan konsep surat tersembunyi.

Untuk menambah/mengurangi jumlah trigger, sesuaikan jumlah surat di `LETTERS` dan
tes yang mengunci tiga ID awal. Mode ringan memakai artwork dan posisi hotspot yang sudah dirender;
setelah memindahkan bunga, jalankan `tools/render_previews.py` agar keduanya
kembali cocok. Perubahan warna/background fallback juga memerlukan render ulang.

## Pertumbuhan dan angin

`CONFIG.growth.duration` mengatur batang. `leafDelay` dan `bloomDelay` menggeser
mulainya daun dan kelopak. Durasi khusus daun/kelopak ada di `FlowerGarden.grow()`.
Setiap bunga mempunyai `delay` sendiri, sehingga tidak mekar serempak.

```js
wind: { strength: 0.045, speed: 0.68, focusMultiplier: 0.22 },
```

Mulai dari amplitudo kecil. Menggandakan `strength` dapat membuat kepala bunga
terlalu jauh bergeser. CPU dan GPU menggunakan formula angin yang sama untuk
menjaga raycast tetap berada di kepala bunga; bila formula shader diubah, ubah
juga `windOffset()` di `utils.js`.

Transform dasar tidak ditimpa hover. Hover memakai uniform intensitas dan tidak
mereset scale tiap bunga ke 1. GSAP mengatur growth/bloom; render loop mengisi
waktu angin. Tidak ada `camera.position.x += mouse.x` yang menumpuk drift.

## Kualitas, kamera, dan pencahayaan

Profil awal:

| Profil | Bunga | Partikel | Rumput | Maks. DPR | Bloom |
| --- | ---: | ---: | ---: | ---: | --- |
| High | 19 | 160 | 100 | 1.75 | Ya |
| Medium | 16 | 95 | 70 | 1.35 | Ya |
| Low / Gentle | 12 | 45 | 40 | 1.0 | Tidak |

Lihat `QUALITY` untuk sumber nilainya. Auto memulai lebih ringan pada pointer
coarse / viewport kecil, lalu dapat turun lagi setelah sampel waktu frame.
Auto tidak mengidentifikasi GPU dan tidak menjamin 60 fps. Manual High/Medium/
Gentle menghentikan keputusan auto sampai Auto dipilih lagi.

`scene.js` mengatur jenis/intensitas lampu, rentang OrbitControls, exposure,
fog, dan post-processing. `CONFIG.camera` mengatur posisi dasar, field of view,
look target, dan parallax. Potret menggunakan FOV lebih lebar. Pertahankan bunga
trigger di dalam viewport pada 16:9, 16:10, dan potret.

Untuk menambah warna kelopak, ubah tint per bunga atau vertex colors pada GLB.
Untuk roughness/metalness material web, ubah `createFlowerMaterial()` dalam
`flowers.js`; mengubah node material Blender saja tidak cukup.

## Audio

`CONFIG.audio.path` menunjuk `night-garden.mp3`; versi OGG juga disertakan.
Ganti file/path dengan audio yang boleh kamu gunakan. `volume` awal 0.13.
Audio tidak otomatis aktif setelah klik bunga; pengguna harus memilih sound.
Fokus surat menurunkan volume hanya ketika audio sudah diaktifkan.

## Jangan mengubah kontrak ini tanpa mengubah runtime

- Root GLB `Flower`, `height`, metadata `part`/`pivot`, dan morph `Closed`.
- Urutan morph target pertama sebagai bentuk tertutup.
- CSS selector `#letter-dialog`, `.letter-*`, `.sheet-*`, dan ID kontrol yang dipakai JS.
- Library Three.js dan addon dengan versi yang sama.
- State letter serta penanganan cancel/close yang mencegah tween bertumpuk.

GLB pengganti yang gagal validasi akan memicu mode ringan, dengan alasan di
console. Jangan menganggap tampilan fallback membuktikan model baru sudah lolos
renderer 3D.
