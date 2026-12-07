import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  INDEX_HTML,
  INDEX_HTML_MAX_BYTES,
} from './vendor/makefun-game.ts';

const REPO_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)));
const OUT_DIR = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

/** @type {import('./vendor/makefun-game.ts').DossierCaps} */
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const VALID_SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/**
 * @param {Uint8Array} buf
 * @returns {boolean}
 */
function isPngOrJpeg(buf) {
  const png =
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;
  const jpg =
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff;
  return png || jpg;
}

/**
 * @param {string} src
 * @param {string} dest
 */
function mirrorDirectory(src, dest) {
  if (!existsSync(src)) return;
  if (resolve(src) === resolve(dest)) return;
  rmSync(dest, { recursive: true, force: true });
  cpSync(src, dest, { recursive: true, force: true });
}

/**
 * Collect every refusal across game/ and screenshots/ when buildDossier throws.
 * @param {string} dir
 * @param {import('./vendor/makefun-game.ts').DossierCaps} caps
 * @param {DossierError} initialError
 * @returns {string[]}
 */
function auditAllRefusals(dir, caps, initialError) {
  /** @type {string[]} */
  const found = [];
  /** @param {string} msg */
  const record = (msg) => {
    if (!found.includes(msg)) found.push(msg);
  };

  const tag = initialError.limit ? `[${initialError.limit}] ` : '';
  record(`${tag}${initialError.message}`);

  // Audit game/ directory
  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    record('game/: directory is missing or not a directory');
  } else {
    let entriesCount = 0;
    let totalBytes = 0;
    let hasIndexHtml = false;
    /** @type {string[]} */
    const queue = [''];
    const maxPathBytes = caps.game_path_max_bytes ?? 1000;

    while (queue.length > 0) {
      const rel = queue.pop();
      if (rel === undefined) break;
      const full = rel === '' ? gameDir : join(gameDir, rel);
      for (const item of readdirSync(full, { withFileTypes: true })) {
        const sub = rel === '' ? item.name : `${rel}/${item.name}`;
        const subFull = join(gameDir, sub);
        const st = lstatSync(subFull);
        entriesCount++;

        const pathBytes = Buffer.byteLength(sub, 'utf8');
        if (pathBytes > maxPathBytes) {
          record(`[game_path_max_bytes] game/${sub} path is ${pathBytes} bytes (limit ${maxPathBytes})`);
        }
        if (st.isDirectory()) {
          if (sub === INDEX_HTML) {
            record('game/index.html is a directory instead of a file');
          }
          queue.push(sub);
        } else if (st.isFile()) {
          totalBytes += st.size;
          if (sub === INDEX_HTML) {
            hasIndexHtml = true;
            if (st.size > INDEX_HTML_MAX_BYTES) {
              record(`game/index.html is ${st.size} bytes (limit ${INDEX_HTML_MAX_BYTES})`);
            }
          }
        } else {
          record(`game/${sub} is a symlink or special file (only plain files and directories allowed)`);
        }
      }
    }

    if (!hasIndexHtml) {
      record('game/index.html is missing');
    }
    if (caps.game_max_files !== undefined && entriesCount > caps.game_max_files) {
      record(`[game_max_files] game/ has ${entriesCount} entries (limit ${caps.game_max_files})`);
    }
    if (caps.game_max_bytes !== undefined && totalBytes > caps.game_max_bytes) {
      record(`[game_max_bytes] game/ totals ${totalBytes} bytes (limit ${caps.game_max_bytes})`);
    }
  }

  // Audit screenshots/ directory
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir) || !lstatSync(shotsDir).isDirectory()) {
    record('screenshots/: directory is missing or not a directory');
  } else {
    const names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();

    if (names.length === 0) {
      record('screenshots/: contains no image files');
    }
    if (caps.screenshots && names.length > caps.screenshots.max) {
      record(`[screenshots.max] screenshots/ has ${names.length} files (limit ${caps.screenshots.max})`);
    }

    for (const name of names) {
      if (!VALID_SHOT_NAME.test(name)) {
        record(`screenshots/${name}: invalid screenshot filename`);
      }
      const p = join(shotsDir, name);
      const bytes = new Uint8Array(readFileSync(p));
      if (caps.screenshots && bytes.length > caps.screenshots.max_bytes) {
        record(
          `[screenshots.max_bytes] screenshots/${name} is ${bytes.length} bytes (limit ${caps.screenshots.max_bytes})`
        );
      }
      if (!isPngOrJpeg(bytes)) {
        record(`screenshots/${name}: file is neither PNG nor JPEG`);
      }
    }
  }

  return found;
}

function run() {
  mkdirSync(OUT_DIR, { recursive: true });
  mirrorDirectory(join(REPO_DIR, 'game'), join(OUT_DIR, 'game'));
  mirrorDirectory(join(REPO_DIR, 'screenshots'), join(OUT_DIR, 'screenshots'));

  try {
    const dossierBytes = buildDossier(OUT_DIR, CAPS);
    const outPath = join(OUT_DIR, 'dossier.json');
    writeFileSync(outPath, dossierBytes);
    console.log(`Wrote ${outPath} (${dossierBytes.byteLength} bytes)`);
  } catch (err) {
    if (err instanceof DossierError) {
      const refusals = auditAllRefusals(OUT_DIR, CAPS, err);
      console.error(`Dossier build refused (${refusals.length} issue${refusals.length === 1 ? '' : 's'}):`);
      for (const reason of refusals) {
        console.error(`  - ${reason}`);
      }
      process.exit(1);
    }
    throw err;
  }
}

run();
