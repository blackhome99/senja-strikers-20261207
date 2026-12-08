// Senja Strikers — main.ts
// Menyerahkan entry ke grader: salin game/ + screenshots/ ke direktori output,
// lalu tulis dossier.json dari vendor/makefun-game.ts.
// Di luar grader, MAKEFUN_OUTPUT_DIR menggantikan /output.
import { buildDossier } from './vendor/makefun-game.ts';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function fail(msg) {
  console.error(`main.ts: ${msg}`);
  process.exit(1);
}

function listTree(dir, base = '') {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const rel = base ? `${base}/${name}` : name;
    const full = join(dir, rel);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...listTree(full, rel));
    else if (st.isFile()) out.push(rel);
  }
  return out;
}

function main() {
  const gameDir = join(repoRoot, 'game');
  const shotsDir = join(repoRoot, 'screenshots');
  if (!existsSync(join(gameDir, 'index.html'))) fail('game/index.html tidak ditemukan di repo');
  if (!existsSync(shotsDir)) fail('screenshots/ tidak ditemukan di repo');

  mkdirSync(join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });

  // Salin game/ utuh (statis, tanpa build step)
  cpSync(gameDir, join(outDir, 'game'), { recursive: true });
  // Salin screenshots/ utuh (render asli dari kode game)
  cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });

  // Dossier kanonis dari isi output yang baru disalin
  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  // Validasi: semua yang disalin harus utuh + dossier bisa dibaca
  for (const rel of listTree(gameDir)) {
    const src = readFileSync(join(gameDir, rel));
    const dst = readFileSync(join(outDir, 'game', rel));
    if (!src.equals(dst)) fail(`game/${rel} tidak tersalin utuh`);
  }
  for (const rel of listTree(shotsDir)) {
    const src = readFileSync(join(shotsDir, rel));
    const dst = readFileSync(join(outDir, 'screenshots', rel));
    if (!src.equals(dst)) fail(`screenshots/${rel} tidak tersalin utuh`);
  }
  const parsed = JSON.parse(readFileSync(join(outDir, 'dossier.json'), 'utf8'));
  if (parsed.schema !== 'makefun/dossier/v1') fail('dossier.json bukan skema makefun/dossier/v1');

  const gameFiles = listTree(join(outDir, 'game'));
  const shotFiles = listTree(join(outDir, 'screenshots'));
  if (shotFiles.length < 3 || shotFiles.length > 4) fail(`screenshots/ harus berisi 3 atau 4 gambar, ini ${shotFiles.length}`);
  console.log(`Senja Strikers diserahkan ke ${outDir}`);
  console.log(`game/: ${gameFiles.length} file — ${gameFiles.join(', ')}`);
  console.log(`screenshots/: ${shotFiles.length} file — ${shotFiles.join(', ')}`);
  console.log(`dossier.json: ${dossier.length} byte, skema ${parsed.schema}`);
}

main();
