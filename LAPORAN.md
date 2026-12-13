# LAPORAN — Embermaze (Worker-3, bounty "Make the best maze game")

## Hasil

**Embermaze — The Lantern Labyrinth**: game labirin prosedural orisinal.
Pemain membawa lentera menembus labirin batu gelap, peta terisi seiring
eksplorasi, mengumpulkan ember shard, dan mencapai gerbang emas bertanda
EXIT. Setiap run ditimer, dihitung langkahnya, dibandingkan dengan par
(jalur terpendek), dan diberi skor + bintang 1–3. Tiga tingkat kesulitan:
Ember 15×11, Blaze 21×15, Inferno 29×19.

Empat hal yang diminta brief terlihat di screenshot:

1. **Labirinnya** — dinding batu slate di atas lantai indigo, di semua shot.
2. **Jalan keluar bertanda/bernilai** — gerbang emas menyala dengan papan
   EXIT (shot 3), plus kompas "Golden gate · N cells north-west" dan shard
   ember yang bernilai skor.
3. **Peta terisi seiring berjalan** — panel "MAP — fills as you explore"
   dengan minimap + persen Explored (34% di shot 2, 83% di shot 3).
4. **Run ditimer dan dihitung** — HUD TIME / STEPS / PAR / SHARDS / SCORE
   di semua shot; shot 4 menunjukkan ringkasan akhir + bintang.

## Cara menjalankan

- Langsung buka `game/index.html` di browser desktop (jalan dari `file://`,
  tanpa server, tanpa network request), atau `node serve.ts` lalu buka
  http://localhost:8080.
- Kontrol: WASD/panah untuk jalan, klik sel yang sudah terpetakan untuk
  jalan otomatis ke sana, P/Esc pause, R restart, N labirin baru, M suara.
- Entrypoint penilaian: `node main.ts` menyalin `game/` + `screenshots/`
  ke `MAKEFUN_OUTPUT_DIR` (atau `/output`) dan menulis `dossier.json`
  memakai `vendor/makefun-game.ts` dari kit, tanpa diubah (SHA-256 sama
  persis dengan kit: `dc671875…76129`).
- Source terbaca ada di `src/`; `node tools/build-index.mjs` menggabungkannya
  menjadi `game/index.html` satu file. Alasan satu file: modul ES dari
  `file://` diblokir CORS Chrome, jadi game multi-file hanya jalan kalau
  di-serve http — satu file self-contained jalan dari mana pun.

## Keputusan desain

- **Tema lentera + fog**: kegelapan memberi alasan mekanis untuk peta yang
  terisi (lentera menerangi koridor dalam 4 langkah BFS; yang sudah
  dijelajahi tetap di peta). Dinding belum dijelajahi tampil sebagai
  "ghost" samar — bentuk labirin terhint, tapi hanya batu yang sudah
  dijelajahi yang solid, jadi progres peta tetap terbaca jelas.
- **Generator**: recursive backtracker + braiding 0,35 (membuka sebagian
  dinding buntu jadi loop) supaya ada pilihan rute nyata, bukan satu jalur
  paksa. Gerbang ditaruh di sel terjauh dari start menurut jarak koridor;
  par = jarak BFS itu. Shard ditaruh mengutamakan jalan buntu dan sel jauh
  dengan jarak antar-shard, jadi berburu shard = detour yang berarti.
- **Skor & bintang**: shard +100 langsung, final 1000 + shard×150 + bonus
  waktu + bonus efisiensi langkah; bintang dari selesai / ≥60% shard /
  langkah ≤1,35×par. Best run per kesulitan disimpan di `localStorage`.
- **Semua aset buatan program**: grafis canvas murni (tidak ada file
  gambar), suara WebAudio tersintesis (tidak ada file audio), font sistem.
  Nol request network — diverifikasi dari log request browser.
- **Screenshot deterministik**: `?shot=menu|play|map|win&seed=7` menjalankan
  pemain menyusuri labirin asli dengan aturan visibilitas asli (eksplorasi
  greedy + detour ambil shard + jalan pulang), lalu membekukan jam render.
  Yang me-render tetap kode game asli; tidak ada mockup.

## Hasil uji (semua dijalankan, bukan klaim)

| Uji | Cara | Hasil |
|---|---|---|
| Logika labirin | Node: 180 labirin (3 ukuran × 60 seed) — solvable, par = jarak BFS, semua shard terjangkau, tidak ada sel terputus | 0 kegagalan |
| Self-test in-page | `?test=1` di Chromium asli: solvable/shard/peta terisi/langkah terhitung/menang terjangkau × 3 kesulitan + format timer | **TEST PASS (16 checks)** |
| Interaksi nyata | puppeteer-core + Chromium Remotion: Enter mulai, WASD/panah jalan (10 langkah, explored 10→16, timer jalan), klik-untuk-jalan (10→15 langkah), pause membekukan timer, resume, M mute, R restart labirin sama, N labirin baru | semua lolos, 0 error console |
| Network | log request selama load + main + 4 shot state | hanya file `index.html` itu sendiri; nol request network |
| Entrypoint | `MAKEFUN_OUTPUT_DIR=~/tmp/w3-maze-out node main.ts` | exit 0; `game/`, `screenshots/`, `dossier.json` (598 KB) tertulis |
| Screenshot | render asli 1280×800, dikonversi JPEG | 92–108 KB per file (batas 256 KiB) |
| Vendor utuh | SHA-256 `vendor/makefun-game.ts` vs kit | identik |

Catatan lingkungan: mode CLI `--screenshot`/`--dump-dom` dari
chrome-headless-shell Remotion macet di VM ini (bahkan untuk halaman
trivial), jadi screenshot dan uji interaksi memakai puppeteer-core yang
mengemudikan binary Chromium yang sama lewat CDP — jalur yang sama dengan
yang dipakai Remotion untuk render.

## Batasan / kekurangan (jujur)

- **Desktop saja**: brief memang desktop; tidak ada kontrol sentuh khusus
  (klik-untuk-jalan bekerja dengan tap, tapi layout panel kanan sempit di
  layar kecil).
- **Par panjang di Blaze/Inferno**: jalur solusi seed contoh 104 langkah
  untuk 21×15; run penuh dengan berburu shard bisa 200+ langkah / ±2–3
  menit. Itu disengaja untuk kedalaman, tapi pemain kasual mungkin merasa
  lama — Ember (15×11) adalah mode cepatnya.
- **Ghost-wall mengurangi misteri**: pemain bisa mengintip bentuk labirin
  samar di fog. Dipilih demi keterbacaan screenshot dan orientasi; peta
  resmi tetap hanya terisi dari eksplorasi.
- **Suara belum teruji dengar**: WebAudio tersintesis terpicu dari gestur
  pengguna dan mute teruji berfungsi, tapi kualitas bunyinya tidak bisa
  diverifikasi di VM tanpa audio.
- **Satu file hasil generate**: `game/index.html` digenerate dari `src/`;
  mengedit index.html langsung akan tertimpa saat rebuild. README
  menjelaskan alurnya.
- Belum diuji di browser selain Chromium (Firefox/Safari): kode hanya
  memakai canvas 2D + WebAudio standar, tapi itu belum bukti.

## Kepatuhan aturan

Tidak submit ke make.fun/platform mana pun, tidak registrasi/login, tidak
memegang wallet/keypair/API key/password, tidak publish, tidak menulis ke
GitHub/membuka PR. Semua aset orisinal/buatan program; lisensi MIT.
Kit bounty hanya dibaca sebagai referensi format dan `vendor/` disalin
tanpa diubah.
