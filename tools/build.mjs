// Stamp each control into one file: the shared core, its pictures and sounds, then its own script.
//   node tools/build.mjs          (run it after editing anything in src/, art/ or sounds/)
//   node tools/build.mjs --check  (exits 1 if any file is out of date, and changes nothing)
// Every <name>/<name>.js is written whole by this script. Edit the sources, not those files.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPEC, REPO } from './spec.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'),
  check = process.argv.includes('--check');
const text = (f) => readFileSync(join(root, f), 'utf8').trim();
const uri = (f, type) => `data:${type};base64,${readFileSync(join(root, f)).toString('base64')}`;
const shapes = JSON.parse(text('art/fish.json'));

// The first file on a page brings the core to life; the ones after it join in.
export const core = `if (!window.AquaTank?.Control) (() => {
'use strict';
${['engine', 'fish', 'sound', 'control'].map((n) => text(`src/core/${n}.js`)).join('\n')}
})();
`;
const kindsOf = (c) => c.art.filter((n) => shapes[n]);
export function bundle(c) {
  const pictures = ['room', ...c.art.flatMap((n) => (shapes[n] ? [n, n + '-front'] : [n]))];
  const cut = (n) => (existsSync(join(root, `sounds/${n}.wav`)) ? uri(`sounds/${n}.wav`, 'audio/wav') : uri(`sounds/${n}.mp3`, 'audio/mpeg'));
  return `/* AquaTank UI, ${c.name}: <${c.tag}>. ${c.sub}
   One file, no dependencies. github.com/${REPO} (code MIT)
   SFX by elevenlabs.io. The embedded audio is excluded from MIT.
   Built by tools/build.mjs from src/, art/ and sounds/. Edit those, not this file. */
// ==== the shared core
${core}
// ==== its pictures and sounds
AquaTank.add({
art: {
${pictures.map((n) => `'${n}': '${uri(`art/${n}.webp`, 'image/webp')}',`).join('\n')}
},
sounds: {
${c.sounds.map((n) => `${n}: '${cut(n)}',`).join('\n')}
},
shapes: ${JSON.stringify(Object.fromEntries(kindsOf(c).map((k) => [k, shapes[k]])))}
});
// ==== src/controls/${c.id}.js
(() => {
'use strict';
${text(`src/controls/${c.id}.js`)}
})();
`;
}
// Built files are plain ASCII: every other character is written as a \uXXXX escape, so a file reads the same whatever charset the host page declares.
const ascii = (s) => s.replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
let stale = 0;
const put = (rel, next) => {
  next = ascii(next);
  let was = '';
  try {
    was = readFileSync(join(root, rel), 'utf8');
  } catch {}
  if (next !== was) {
    stale++;
    if (!check) {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), next);
    }
    console.log(`${check ? 'stale' : 'wrote'} ${rel} (${Math.round(next.length / 1024)} KB)`);
  }
};
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const c of SPEC) put(`${c.id}/${c.id}.js`, bundle(c));
  put(
    'skills/aquatank-ui/core.js',
    '// The shared core of AquaTank UI: the glass and water, the fish, the sound, and the class every control extends.\n// Written by tools/build.mjs from src/core/. See SKILL.md for how to use it.\n' +
      core,
  );
  if (check && stale) process.exit(1);
}
