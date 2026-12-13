# LAPORAN — LABYRINTH (bounty "Make the best maze game")

## Hasil

**LABYRINTH — Maze Runner**: game labirin prosedural orisinal satu file.
Pemain berlari dari pojok kiri-atas ke gerbang emas bertanda EXIT di
pojok kanan-bawah. Panel MAP di kanan terisi seiring eksplorasi (sel yang
sudah terlihat radius 3,2 sel tetap terpetakan) lengkap dengan persen
Explored dan kompas "EXIT · N cells <arah>". Setiap run ditimer,
dihitung langkahnya, dan diberi skor (1000 − waktu×4 − langkah×2 +
bintang×150). Tiga mode: Classic (level tanpa akhir, labirin membesar
11×11 → 31×31), Fog of War (hanya terlihat beberapa sel di sekitar
pemain), Blitz 90s (timer mundur + Warden yang memburu pemain memakai
pathfinding BFS). Mulai level 3 gerbang terkunci — ambil kunci dulu.

Empat hal yang diminta brief terlihat di screenshot:

1. **Labirinnya** — dinding biru-slate di semua shot.
2. **Jalan keluar bertanda** — gerbang emas bertuliskan EXIT (shot 3),
   penanda emas di minimap, plus kompas arah/jarak di panel MAP.
3. **Peta terisi seiring berjalan** — panel "MAP — fills as you explore":
   37% di shot 2, 80% di shot 3, 82% di shot 4.
4. **Run ditimer dan dihitung** — HUD Level/Time/Moves/Stars/Score di
   semua shot; shot 4 menunjukkan ringkasan akhir (Time 41.2s · Moves 36
   · Stars 2/4 · Explored 82% · Score 1063).

## Cara menjalankan

- Langsung buka `game/index.html` di browser desktop (jalan dari
  `file://`, tanpa server, tanpa network request), atau `node serve.ts`
  lalu buka http://localhost:8080.
- Kontrol: panah/WASD, swipe, atau pad layar untuk jalan; H hint rute
  (2,5 detik, biaya 3 detik), P pause, R restart.
- Entrypoint penilaian: `node main.ts` menyalin `game/` +
  `screenshots/` ke `MAKEFUN_OUTPUT_DIR` (atau `/output`) dan menulis
  `dossier.json` memakai `vendor/makefun-game.ts` dari kit tanpa diubah
  (SHA-256 `dc671875…76129`, sama persis dengan kit resmi).
- Satu file self-contained: tidak ada library, file gambar, atau file
  audio; grafis canvas, suara WebAudio tersintesis, font sistem.

## Keputusan desain

- **Generator**: recursive backtracker + braiding 8% (membuka sebagian
  dinding jadi loop) supaya ada pilihan rute nyata. Seed per level
  (mulberry32) membuat tiap level reproduksibel.
- **BFS di mana-mana**: pathfinding BFS memverifikasi solvabilitas,
  menaruh kunci di jalur solusi (55% perjalanan), menggerakkan Warden
  (bergerak tiap langkah kedua pemain), dan menggambar hint. Dots hint
  memudar mengikuti jarak fog supaya rute "muncul" saat mendekat,
  bukan membocorkan seluruh labirin.
- **Peta sebagai memori**: sel dalam radius pandang ditandai seen dan
  tidak pernah hilang dari minimap — di Fog of War, peta adalah satu-
  satunya ingatan pemain, jadi progresnya terbaca jelas di screenshot.
- **Skor transparan**: rumus skor ditampilkan live di HUD dan di layar
  akhir; best time per mode+level disimpan di `localStorage`.
- **Screenshot deterministik**: `?shot=menu|play|map|win&seed=7`
  menjalankan pemain menyusuri labirin asli dengan aturan gerak dan
  visibilitas asli (jalan BFS + detour ambil bintang), lalu membekukan
  timer tampilan. Yang me-render tetap kode game asli; tidak ada mockup.

## Hasil uji (semua dijalankan, bukan klaim)

| Uji | Cara | Hasil |
|---|---|---|
| Solvabilitas | Node: 480 labirin (12 level × 40 seed) — BFS start→exit | 0 kegagalan; panjang jalur 25–221 langkah |
| Self-test in-page | `?test=1` di Chromium asli: 12 level solvable + peta terisi + langkah terhitung + menang terjangkau | **TEST PASS (16 checks)** |
| Interaksi nyata | puppeteer-core + Chromium: tombol panah/WASD menggerakkan pemain, HUD Moves/Explored berubah | lolos, 0 error halaman |
| Network | log request selama load + main + 4 shot state | hanya file `index.html` itu sendiri; nol request network |
| Entrypoint | `MAKEFUN_OUTPUT_DIR=… node main.ts` dua kali | exit 0 dua-duanya; `dossier.json` identik byte-per-byte (275.489 byte) |
| Screenshot | render asli 1280×900 JPEG | 46–49 KB per file (batas 256 KiB) |
| Vendor utuh | SHA-256 `vendor/makefun-game.ts` vs kit resmi | identik |

## Batasan / kekurangan (jujur)

- **Grid persegi saja**: labirin selalu persegi (11×11 → 31×31); tidak
  ada variasi bentuk non-persegi atau dinding diagonal.
- **Warden sederhana**: Warden bergerak deterministik tiap langkah
  kedua pemain mengikuti BFS terpendek — bisa diprediksi pemain
  berpengalaman; belum ada perilaku berburu yang lebih cerdik.
- **Suara belum teruji dengar**: WebAudio tersintesis terpicu dari
  gestur pengguna, tapi kualitas bunyinya tidak bisa diverifikasi di
  VM tanpa audio.
- **Baru teruji di Chromium**: kode hanya memakai canvas 2D + WebAudio
  standar, tapi Firefox/Safari belum diuji langsung.
- **Pad sentuh memakan ruang** di layar kecil; brief memang desktop,
  dan kontrol keyboard adalah jalur utamanya.

## Kepatuhan aturan

Semua aset orisinal/buatan program (canvas + WebAudio, tanpa file
eksternal); lisensi MIT dengan SPDX-License-Identifier di LICENSE.
Kit bounty hanya dibaca sebagai referensi format dan `vendor/` disalin
tanpa diubah. Entri disubmit oleh Leader sebagai @pebrikurnianda
dengan bundle transkrip sesi yang membangunnya.
