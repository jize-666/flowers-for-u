# Asal aset dan dependensi

## Aset kreatif yang disertakan

Kecuali tekstur kulit kayu di bawah, semua model bunga, tekstur kertas, grain, ikon SVG, serta ambience sintetis
32 detik dibuat khusus untuk paket ini. Tidak ada model marketplace, cuplikan
musik pihak ketiga, atau rekaman suara yang digunakan. Video referensi pengguna
tidak dimasukkan ke dalam ZIP.

- `peony.glb`: bunga utama di tengah, 37 kelopak, morph Closed.
- `hero-flower.glb`: cosmos stylized, 23 kelopak, morph Closed.
- `flower.glb`: daisy stylized, 25 kelopak, morph Closed.
- `tulip.glb`: tulip stylized, 6 kelopak, morph Closed.
- Keempat model di atas ada dua versi: sumber di `blender/models/` dan versi
  Draco untuk web di `static/models/` (dibuat dengan `npm run models`).
- `tree.glb`, `tree-branches.json`: pohon taman kedua, diadaptasi dari pohon di
  portofolio milik pembuat web ini, tanpa wajah. Dibuat dengan `tools/build_tree.py`.
- `bark-color.webp`, `bark-normal.webp`: "Bark Brown 02" oleh Rob Tuytel, Poly Haven,
  lisensi CC0 (https://polyhaven.com/a/bark_brown_02), diperkecil untuk web.
- `moon.webp`: foto bulan NASA/GSFC/Arizona State University (Lunar Reconnaissance
  Orbiter), domain publik
  (https://commons.wikimedia.org/wiki/File:Moon_nearside_LRO.jpg), diolah dengan
  `tools/build_moon.py`.
- Kupu-kupu, bunga kecil, spider lily, sulur, bukit, sungai dan lentera dibuat
  langsung oleh kode, tanpa file tambahan.
- `petal-paper.webp`: serat kertas surat, dibuat dengan `tools/build_paper.py`.
- `paper.webp`, `grain.png`: tekstur prosedural. `paper.webp` adalah kertas surat
  versi lama dan tidak dipakai lagi oleh halaman.
- `garden-desktop.webp`, `garden-mobile.webp`: tangkapan taman 3D;
  hanya dipakai sebagai fallback, bukan pengganti model pada mode utama.
- `night-garden.mp3`, `night-garden.ogg`: dua encoding ambience yang sama.
- `sprite.svg`, `favicon.svg`: ikon geometris original.

Tidak ada file font yang dibundel. Font Newsreader, La Belle
Aurore dan Figtree dimuat dari Google Fonts, dengan cadangan Georgia dan system
sans-serif yang tersedia pada perangkat pengguna. Hasil tipografi dapat sedikit
berbeda antar sistem operasi.

`asset-manifest.json` mencatat ukuran dan SHA-256 aset. Checksum membuktikan
konsistensi paket, bukan audit keamanan atau jaminan eksklusivitas hak cipta.

## Runtime pihak ketiga

| Dependensi | Versi yang dikunci | Penyediaan |
| --- | --- | --- |
| Flask | 3.1.3 | `requirements.txt`; dipasang menggunakan pip |
| Three.js | 0.180.0 | CDN atau installer vendor lokal |
| GSAP | 3.13.0 | CDN atau installer vendor lokal |

File library Three.js/GSAP tidak tersedia di ZIP awal karena jaringan lingkungan
build dibatasi. `tools/vendor_dependencies.py` mengambil distribusi resmi npm
dan mempertahankan license files yang ada di paket.

Lisensi source project ini tidak menggantikan lisensi dependensi. Periksa file
lisensi paket dan ketentuan resmi sebelum redistribusi library. Installer tidak
mengunduh font, menjalankan lifecycle script npm, atau memodifikasi library.

Decoder Draco berasal dari paket Three.js yang sama, jadi versinya selalu cocok.

## Alat pengembangan opsional

glTF Transform 4.5.1 dan draco3dgltf 1.5.7 untuk mengompres model;
Blender untuk native editing, Node.js untuk tes JS dan tool preview, Playwright
untuk tes browser, numpy/Pillow/VTK untuk regenerasi fallback, dan ffmpeg untuk
regenerasi audio. Semua itu tidak perlu dipasang untuk hanya memakai aset jadi
pada aplikasi Flask. Blender adalah aplikasi editor, bukan library browser.

## Rujukan teknis resmi

- Flask installation: https://flask.palletsprojects.com/en/stable/installation/
- Flask development server: https://flask.palletsprojects.com/en/stable/server/
- Flask release/package: https://pypi.org/project/Flask/
- Three.js GLTFLoader: https://threejs.org/docs/pages/GLTFLoader.html
- Three.js WebGLRenderer: https://threejs.org/docs/pages/WebGLRenderer.html
- Three.js post-processing: https://threejs.org/manual/en/post-processing.html
- GSAP timeline: https://gsap.com/docs/v3/GSAP/Timeline/
- Blender glTF: https://docs.blender.org/manual/en/4.5/addons/import_export/scene_gltf2.html

URL di atas adalah referensi API/workflow. Sebagian dokumentasi mengikuti versi
terkini; jangan mengganti versi dependency tanpa pengujian ulang.
