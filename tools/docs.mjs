// Write every folder's README.md and index.html, gallery/items.js, registry.json and llms.txt from tools/spec.mjs.
//   node tools/docs.mjs          (run it after editing tools/spec.mjs, and after a build changes a file's size)
//   node tools/docs.mjs --check  (exits 1 if anything is out of date, and changes nothing)
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPEC, REPO, SITE, AUTHOR, COMMON_LIMITS, COMMON_NOTES, STILL } from './spec.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'),
  check = process.argv.includes('--check');
let stale = 0;
const put = (rel, next) => {
  let was = '';
  try {
    was = readFileSync(join(root, rel), 'utf8');
  } catch {}
  if (next !== was) {
    stale++;
    if (!check) writeFileSync(join(root, rel), next);
    console.log(`${check ? 'stale' : 'wrote'} ${rel}`);
  }
};
// File sizes are quoted to the nearest 0.1 MB, so a rebuild that moves a few bytes does not make the docs stale.
const mb = (id) => (statSync(join(root, id, id + '.js')).size / 1048576).toFixed(1);
const table = (head, rows) => `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n` + rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
const plain = (s) => s.replace(/\*\*/g, '').replace(/`/g, '');
const use = (c) => `<${c.tag}${c.html}>${c.innerUse || c.inner || ''}</${c.tag}>`;
const live = (c, id = '') =>
  `<${c.tag}${id}${c.demo}>${c.inner || ''}</${c.tag}>` + (c.more || []).map((t) => `\n    <${c.tag}>${t}</${c.tag}>`).join('');
const EVENTS = ['input', 'change', 'search', 'done', 'complete', 'confirm', 'undo'];

for (const c of SPEC) {
  // ---- the folder's README
  put(
    `${c.id}/README.md`,
    `# ${c.name}

${c.intro.join('\n\n')}

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

\`\`\`sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/${c.id}/
\`\`\`

\`?embed=1\` hides the heading, the hint and the readout. \`?night\` starts with the lights off.

## Use it

\`${c.id}.js\` is the whole control: one file of about ${mb(c.id)} MB with its pictures and sounds inside it, and no dependencies.

\`\`\`html
<script src="${c.id}.js"></script>
${use(c)}
\`\`\`

\`\`\`js
${c.js}
\`\`\`

${table(['attribute', 'what it sets', 'default'], c.attrs)}

${[...c.notes, ...COMMON_NOTES(c)].map((n) => `- ${n}`).join('\n')}
- **Sound.** Only after a tap or a key press. \`window.AquaTank.muted = true\` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

${table(['you', 'it'], c.happens)}

${STILL}

## Limits

${[...c.limits, ...COMMON_LIMITS].map((l) => `- ${l}`).join('\n')}
`,
  );

  // ---- the folder's demo page
  const buttons = (c.buttons || [])
    .map(([label, js]) => `<button type="button" class="key" onclick="${js.replace(/"/g, '&quot;')}">${label}</button>`)
    .join(' ');
  put(
    `${c.id}/index.html`,
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AquaTank UI: ${c.name}</title>
<link rel="icon" href="../gallery/icon.svg">
<link rel="stylesheet" href="../gallery/page.css">
</head>
<body class="one">
<main style="--wide:${c.width}px">
  <h1>${c.name}</h1>
  <p class="sub">${c.sub} <code>&lt;${c.tag}&gt;</code></p>
  <form class="${c.id}">
    ${live(c, ` id="el" name="${c.id}"`)}
  </form>
  <p class="said" aria-live="polite"></p>
  <p class="hint">${c.hint}</p>
  ${buttons ? `<p class="acts">${buttons}</p>\n  ` : ''}<p class="acts foot"><button type="button" class="key" data-sound aria-pressed="true">Sound on</button><button type="button" class="key" data-lights>Lights off</button><a class="key" href="../gallery/">All nine</a><a class="key" href="https://github.com/${REPO}/blob/main/${c.id}/README.md">Docs</a></p>
</main>
<script src="${c.id}.js"></script>
<script src="../gallery/page.js"></script>
<script>
// This page's own wiring. The control is all in ${c.id}.js.
const el = document.getElementById('el'), said = document.querySelector('.said');
const say = (why) => { said.textContent = why + ' \\u00b7 ${c.prop}: ' + el.${c.prop}; };
for (const type of ${JSON.stringify(EVENTS)}) el.addEventListener(type, () => say(type));
document.querySelector('form').addEventListener('submit', (e) => e.preventDefault());
say('ready');
</script>
</body>
</html>
`,
  );
}

// ---- gallery/items.js: what the gallery page shows and what its "Copy a prompt" button says about each control
put(
  'gallery/items.js',
  `// Written by tools/docs.mjs from tools/spec.mjs. Edit the spec, not this file.
const REPO = ${JSON.stringify(REPO)};
const EVENTS = ${JSON.stringify(EVENTS)};
const ITEMS = ${JSON.stringify(
    SPEC.map((c) => ({
      id: c.id,
      name: c.name,
      tag: c.tag,
      sub: c.sub,
      html: live(c, ` name="${c.id}"`),
      use: use(c),
      hint: c.hint,
      prop: c.prop,
      buttons: c.buttons || [],
      shape: c.shape,
      width: c.width,
      mb: mb(c.id),
      wire: c.wire,
    })),
    null,
    1,
  )};
`,
);

// ---- registry.json, for `npx shadcn add brajesh31-dev/aquatank-ui/NAME`
put(
  'registry.json',
  JSON.stringify(
    {
      $schema: 'https://ui.shadcn.com/schema/registry.json',
      name: 'aquatank-ui',
      homepage: SITE,
      items: SPEC.map((c) => ({
        name: c.id,
        type: 'registry:file',
        title: `AquaTank UI: ${c.name}`,
        description:
          `${c.line} One file of about ${mb(c.id)} MB with its pictures and sounds inside it, no dependencies, defines <${c.tag}>.`.replace(/`/g, ''),
        author: AUTHOR,
        categories: ['glass', 'water', 'webgl', 'animation', 'sound', ...c.categories],
        files: [{ path: `${c.id}/${c.id}.js`, type: 'registry:file', target: `~/public/aquatank-ui/${c.id}.js` }],
        docs: `${c.name} is a plain script that registers a custom element. Load ./aquatank-ui/${c.id}.js with a script tag (not a module), then use ${use(c)}. ${c.wire} More: ${SITE}`,
      })),
    },
    null,
    2,
  ) + '\n',
);

// ---- llms.txt
const sizes = SPEC.map((c) => Number(mb(c.id)));
put(
  'llms.txt',
  `# AquaTank UI

> Nine ordinary UI controls built as glass tanks with simulated water and live goldfish: a switch whose thumb is a goldfish, a slider that scrapes algae off the glass, tabs a fish leaps between, a hold-to-delete that drains the tank while the fish looks at you. Each is one plain script that registers a custom element, with its pictures and sounds inside it: no dependencies, no build step, no other files to fetch. Code is MIT licensed.

Live gallery: ${SITE}
Source: https://github.com/${REPO}

## Drop-in controls

Each is one plain script that registers a custom element. Load it with a script tag, not as a module. Do not rewrite or split the file: the pictures and recorded sounds are inside it as data, which is why the files are ${Math.min(...sizes)} to ${Math.max(...sizes)} MB each. Load only the ones a page uses.

${SPEC.map((c) => `- [${c.name}](${SITE}${c.id}/${c.id}.js): ${c.line} \`${use(c)}\` ${c.wire} [Docs](https://github.com/${REPO}/blob/main/${c.id}/README.md)`).join('\n')}

Install any one with the shadcn CLI: \`npx shadcn add ${REPO}/NAME\`, where NAME is ${SPEC.map((c) => c.id).join(', ')}. The file lands in \`public/aquatank-ui/\`.

Each fills the width it is given up to its own limit and keeps its shape. The shadow is drawn up to about 60 pixels outside the element, so do not clip the parent. The glass tints itself to the page's background colour. \`window.AquaTank.night = 1\` turns the lights off for every tank on the page and \`0\` turns them on; the page can follow with the class \`aquatank-night\` or the variable \`--aquatank-night\` (0 to 1) on \`<html>\`. They make sound only after a tap or a key press; \`window.AquaTank.muted = true\` silences all of them. ${STILL} They need WebGL 2 for the water and fall back to a plain tinted shape that still works.

## The skill

- [aquatank-ui skill](${SITE}skills/aquatank-ui/SKILL.md): the workflow and rules these were made by. Install with \`npx skills add ${REPO}\`.
- [core.js](${SITE}skills/aquatank-ui/core.js): the shared core (the glass and water renderer, the fish, the sound and the class every control extends).
- [starter.html](${SITE}skills/aquatank-ui/starter.html): the smallest whole example.
- [look.mjs](${SITE}skills/aquatank-ui/look.mjs): photographs a control in each of its states and saves the frames side by side.

## How it was made

- [making-of/README.md](${SITE}making-of/README.md): how the water, the glass and the fish are drawn, and what changed on the way.
- [making-of/prompts.md](${SITE}making-of/prompts.md): every image and sound prompt.
`,
);
if (check && stale) process.exit(1);
