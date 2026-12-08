// Token Radar, radar-2: a program that reads the sealed snapshot, ranks the protocols that
// record no token by an implied value, and writes a dashboard a reader can use.
//
//   node main.ts --input <snapshot.json|directory>   (defaults: /input, /output)
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
//
// It writes /output/board.json (the ranked board), /output/data.js (the dashboard's data, beside
// the page), copies dashboard/ and screenshots/ into /output, and writes /output/dossier.json
// with the vendored make.fun library. Node 22+, standard library only, no network, deterministic:
// the same snapshot always writes the same bytes.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, parse, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import type { ModelParams } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

// ---------------------------------------------------------------- model constants
// One named constant per line, so the tuner can grid them by regex. These are the defaults
// the dashboard states; see lib/model.ts for what each one does.
const BASE_MULTIPLE = 0.3;
const GROWTH_WEIGHT = 0.6;
const GROWTH_FLOOR = -40;
const GROWTH_CAP = 100;
const MATURITY_FLOOR = 0.7;
const MATURITY_RANGE = 0.3;
const MATURITY_DAYS = 730;
const UNKNOWN_AGE_DAYS = 365;
const CHAIN_BONUS = 0.03;
const MAX_CHAIN_BONUS_COUNT = 4;

const MODEL: ModelParams = {
  base_multiple: BASE_MULTIPLE,
  growth_weight: GROWTH_WEIGHT,
  growth_floor: GROWTH_FLOOR,
  growth_cap: GROWTH_CAP,
  maturity_floor: MATURITY_FLOOR,
  maturity_range: MATURITY_RANGE,
  maturity_days: MATURITY_DAYS,
  unknown_age_days: UNKNOWN_AGE_DAYS,
  chain_bonus: CHAIN_BONUS,
  max_chain_bonus_count: MAX_CHAIN_BONUS_COUNT,
};

// ---------------------------------------------------------------- gate caps
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 3, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot, MODEL);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

/** Remove the program's own output directory and recreate it, so stale files from an earlier
 * run cannot survive into the dossier. Refuses anything that is not the intended output:
 * the filesystem root, the user's home, the repository itself, or any directory above it. */
function clearOutputDir(dir: string): void {
  const resolved = resolve(dir);
  const repoRoot = resolve(here);
  const fail = (why: string): never => {
    process.stderr.write(`token radar: will not clear the output directory: ${why}\n`);
    process.exit(1);
  };
  if (resolved === parse(resolved).root) fail(`${resolved} is the filesystem root`);
  if (resolved === homedir()) fail(`${resolved} is the user's home directory`);
  if (resolved === repoRoot) fail(`${resolved} is the repository itself`);
  if (repoRoot.startsWith(resolved + sep)) fail(`${resolved} is above the repository`);
  rmSync(resolved, { recursive: true, force: true });
  mkdirSync(resolved, { recursive: true });
}

clearOutputDir(out);
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashFiles = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));

/** The width and height out of a PNG's IHDR chunk, or null when the file is not a PNG. */
function pngDimensions(path: string): { width: number; height: number } | null {
  const buf = readFileSync(path);
  if (buf.length < 24) return null;
  if (buf.subarray(0, 8).toString('latin1') !== '\x89PNG\r\n\x1a\n') return null;
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

if (shots.length !== 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in exactly 3 PNGs, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
  if (!name.toLowerCase().endsWith('.png')) {
    process.stderr.write(`token radar: screenshots/${name}: screenshots must be PNG files\n`);
    process.exit(1);
  }
  const shotPath = join(out, 'screenshots', name);
  const shotBytes = statSync(shotPath).size;
  if (shotBytes > SCREENSHOT_CAPS.max_bytes) {
    process.stderr.write(`token radar: screenshots/${name} is ${shotBytes} bytes, over the 512 KiB cap\n`);
    process.exit(1);
  }
  const dims = pngDimensions(shotPath);
  if (dims === null || dims.width !== 1440 || dims.height !== 900) {
    process.stderr.write(
      `token radar: screenshots/${name} is ${dims === null ? 'not a PNG' : `${dims.width}x${dims.height}`}: screenshots must be 1440x900 PNGs\n`,
    );
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: DASHBOARD_CAPS }),
);

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} with token metadata set aside)\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashFiles.length} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
