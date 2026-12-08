# DOSSIER — Senja Strikers

## Game
**Senja Strikers — Merapi FC vs Samudra FC.** Derby sepak bola 5 lawan 5 di
stadion kecil saat matahari terbenam: langit ungu-jingga, tribun penuh penonton,
menara lampu sorot menyala, dan papan iklan di pinggir lapangan. Tim merah
(Merapi FC) menyerang ke kanan, tim biru (Samudra FC) ke kiri. Semua visual
digambar oleh kode game sendiri (canvas 2D, tanpa aset gambar luar, tanpa
network request) — yang dilihat juri di screenshot adalah yang dimainkan.

## Cara main
- **WASD / panah** — gerakkan pemain merah terdekat bola (cincin emas +
  panah penanda). Ganti pemain otomatis saat operan atau rebut bola.
- **Spasi** — oper ke rekan setim terbaik searah hadap/gerak.
- **X** — tembak ke gawang lawan (arah ikut tombol gerak).
- **Klik mouse** — tembak ke titik yang diklik (garis bidik putus-putus muncul
  saat pemain kita pegang bola).
- **Shift** — sprint. **P** — jeda. **R** — main lagi.

## Aturan match
- Match 2 menit, jam di scoreboard berjalan mundur.
- Gol: bola melewati garis gawang di dalam mulut gawang. Banner "GOOOL!",
  skor bertambah, lalu kickoff ulang (tim yang kebobolan memulai).
- Kiper menjaga garis gawang, mengikuti bola, dan menukik menepis tembakan.
- AI lawan: mengejar bola, menggiring, mengoper saat ditekan, menembak saat
  dekat gawang. Rekan setim AI membuka ruang dan menerima operan.
- Jam habis → layar **FULL-TIME**: skor akhir, pencetak gol per menit,
  jumlah tembakan, dan penguasaan bola.

## Yang dilihat juri (screenshot)
1. `1-kickoff.jpg` — judul game + formasi kickoff, scoreboard 0-0, jam 02:00.
2. `2-play.jpg` — permainan berjalan: Merapi #10 menggiring bola di tengah,
   skor 1-0, jam 01:24.
3. `3-goal.jpg` — bola masuk gawang + banner GOOOL! MERAPI FC, skor 2-0.
4. `4-fulltime.jpg` — layar full-time: skor akhir 2-1, daftar pencetak gol,
   statistik tembakan dan penguasaan bola.

Keempat screenshot adalah render asli dari kode game ini, diambil di browser
dengan adegan deterministik (`?shot=start|play|goal|end`).

## File
- `main.ts` — entrypoint Node 22: menyalin `game/` + `screenshots/` ke
  direktori output dan menulis `dossier.json` via `buildDossier` dari
  `vendor/makefun-game.ts`.
- `vendor/makefun-game.ts` — salinan kit yang tidak diubah.
- `game/index.html` + `game/game.js` — game lengkap (canvas 2D, suara
  disintesis WebAudio, tanpa aset luar).
- `screenshots/` — 4 render JPEG asli.
- `LICENSE` — MIT.

## Menjalankan
Sajikan `game/` dengan static server apa pun (`python3 -m http.server` di
dalam `game/`) dan buka di desktop Chrome. `node main.ts` dengan
`MAKEFUN_OUTPUT_DIR` terisi akan menulis hasil serahan ke direktori itu.
