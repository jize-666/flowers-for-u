# v1.2

- Font baru: Newsreader (judul, isi), La Belle Aurore (tulisan tangan), Figtree (teks kecil).
- Padang rumput, bunga liar, kunang-kunang, bintang dan bukit di `static/js/meadow.js`; jumlahnya diatur lewat QUALITY.
- Kelopak dibentuk ulang di `tools/build_assets.py`, ditambah 14 bunga di baris belakang.
- Bunga utama baru di tengah (`peony.glb`): paling besar, warna koral, inti emas, dan mekar paling akhir.
- Kupu-kupu 3D di `static/js/butterflies.js`: terbang di antara bunga dan hinggap di kelopak. Jumlahnya di QUALITY, ukurannya di `butterflies.size`.
- Hamparan bunga kecil di kaki bunga utama (`posies` di QUALITY); teks petunjuk di desktop diturunkan ke bawahnya.
- Model bunga dikompres dengan Draco: total 4,7 MB menjadi 0,7 MB. Sumbernya pindah ke `blender/models/`, jalankan `npm run models` setelah mengubahnya.
- Kelopak dan daun kini punya urat, lipatan, tekstur dan bayangan antar kelopak; pusat bunga punya benang sari.
- Layar HP dirender lebih tajam (dpr 2) dan turun ke 1,5 sendiri kalau HP terasa berat.
- Tiga bunga berisi surat kini berpendar pelan supaya mudah ditemukan.
- Judul menempati 38,2% bagian atas layar (golden ratio), teks taman diperbarui.
- Judul memudar selama bunga mekar dan hilang saat mekar penuh; bintang lalu muncul satu per satu.
- Perbaikan: mode ringan tidak lagi tertahan di layar loading.
- Perbaikan: di layar sentuh, surat langsung tertutup lagi setelah bunga diketuk.
- Taman kedua, dicapai dengan menggeser ke samping, tombol panah, atau roda mouse mendatar: red spider lily dengan satu blue spider lily di tengah (`static/js/grove.js`, `static/js/spiderlily.js`). Perpindahannya diatur di `static/js/journey.js`.
- Di belakangnya ada bukit dengan sungai, delapan lentera batu, batu pijakan, hamparan lili, pinus dan kabut (`static/js/hillside.js`), menuju pohon besar bersulur menyala (`static/js/tendrils.js`). Sebagian sulur menjuntai sampai hampir ke rumput.
- Seekor kupu-kupu raksasa melintasi taman kedua; bintik cahaya dari tiap kepakannya menyusun sebuah kalimat (`static/js/messenger.js`, teks dan waktunya di `CONFIG.grove.message`).
- Bulan purnama di belakang pohon, dengan awan tipis, dua barisan gunung dan kabut yang bergeser sendiri-sendiri (`static/js/moon.js`, letak dan ukuran di `CONFIG.grove.moon`).
- Sulur dan bunga taman kedua mengayun mengikuti angin yang lewat.
- Mengulang taman pertama juga mengulang taman kedua, lengkap dengan kupu-kupu dan kalimatnya.
- Teks "A little world, made with care" dan "Stay a while." dihapus.
- Empat surat menggantikan satu surat yang sama di semua bunga. Tiga yang pertama dibagikan berurutan di taman pertama; yang terakhir ada di bunga biru di taman kedua. Isinya di LETTERS (`static/js/config.js`), urutannya di `static/js/letterbox.js`.
- Surat kini berupa kertas terlipat yang keluar dari bunga, membuka, lalu ditulis oleh setitik cahaya. Kamera mendekat ke bunganya, dan setiap bunga punya warna kertas sendiri (`static/js/letter.js`, serat kertas dari `tools/build_paper.py`).
- Kalimat kecil di bawah layar mengikuti apa yang belum ditemukan, dan setelah surat ketiga menjadi jalan ke taman kedua, diantar seekor kupu-kupu (`static/js/guide.js`).
- Bunga yang suratnya sudah dibaca berhenti berpendar. Surat yang dibuka lagi langsung tampil utuh.
- Perbaikan: taman kedua tidak lagi sempat tampak sekejap di belakang bunga saat halaman dimuat.
- Taman kedua baru dimuat setelah taman pertama selesai mekar, dan hanya taman yang terlihat yang digambar. Jumlah lili, sulur dan rumput diatur di QUALITY.
- Perbaikan: helai rumput yang tampak dari samping tidak lagi memunculkan kotak putih menyala.
- Gambar mode ringan diambil dari taman 3D baru. `tools/render_previews.py` masih menggambar taman versi lama.

# v1.1

- Memusatkan judul, eyebrow, subtitle dan hint di CONTENT/config.js.
- Drag yang kembali ke titik awal tidak lagi dianggap sebagai klik bunga.
- Trigger selalu dipertahankan pada setiap kualitas setelah array diurut ulang.
- Pemeriksaan pickable juga diterapkan pada kontrol aksesibel.
- Fetch GLB memiliki timeout 30 detik, kemajuan byte dan pesan error.
- Loader menangani disposal daftar material.
- Memperbaiki kondisi balapan saat tombol audio diklik cepat.
- Mode ringan membersihkan listener/audio dan mengikuti perubahan preferensi motion.
- Launcher mencoba memasang vendor lokal setelah Flask siap.
- Menambahkan pemeriksa project dan tes regresi (19 tes JavaScript total).

Tidak ada klaim bahwa renderer penuh atau workflow Blender telah diuji.
