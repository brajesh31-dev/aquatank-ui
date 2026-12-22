#!/usr/bin/env node
// look.mjs: see a control the way a reviewer should, as frames you can read one at a time.
//
//   node look.mjs "http://localhost:8000/stepper/?embed=1" --step "three:" --step "five:EL.value = 5" --step "half a second later::500"
//
// Opens the page in headless Chrome, runs each step in turn, waits, and photographs the control with a little
// room around it. Saves one sheet with every frame side by side and its label above it. Then open the sheet
// and look. The controls run on the real clock, so a step is "do this, wait, photograph". Node 22 or later
// and Chrome. No installs. Options:
//   --step "label:js:ms"   label the frame, run js (the control is EL), wait ms (default 1200), photograph. Repeat it.
//   --select css           which element to frame. Default: the first aquatank-* element.
//   --pad 70               pixels of room around it, enough for the shadow
//   --still                emulate prefers-reduced-motion, to see what a control shows when it must not move
//   --night                turn the lights off first
//   --zoom, --cols, --width, --height, and --out for the sheet's file name. Set CHROME if Chrome is somewhere unusual.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2), FLAGS = ['--still', '--night'];
const url = args.find((a, i) => !a.startsWith('--') && (!args[i - 1]?.startsWith('--') || FLAGS.includes(args[i - 1])));
const opt = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : fallback; };
if (!url) { console.error('usage: node look.mjs URL --step "label:js:ms" [--step ...] [--select css] [--out sheet.png]'); process.exit(2); }
// "label:js:ms": the js may contain colons, so the label ends at the first and the wait starts at the last one followed only by digits
const steps = args.flatMap((a, i) => (a === '--step' ? [args[i + 1]] : [])).map((v) => { const a = v.indexOf(':'), m = v.match(/:(\d+)$/); return { label: a < 0 ? v : v.slice(0, a), js: a < 0 ? '' : v.slice(a + 1, m ? m.index : undefined), wait: m ? +m[1] : 1200 }; });
if (!steps.length) steps.push({ label: 'as it loads', js: '', wait: 1200 });
const out = opt('out', 'sheet.png'), pad = +opt('pad', 70), zoom = +opt('zoom', 1), cols = +opt('cols', Math.min(4, steps.length)), width = +opt('width', 640), height = +opt('height', 900), select = opt('select', '');
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
if (!CHROME) { console.error('Chrome not found. Set CHROME to its path.'); process.exit(2); }

const port = await new Promise((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });   // a free port, so two runs at once do not share a browser
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'look-'))}`, '--no-first-run', '--hide-scrollbars', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets; for (let i = 0; i < 60 && !targets?.some?.((t) => t.type === 'page'); i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch {} await sleep(200); }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map(), errors = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, (m) => res(m.result)); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) errors.push(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };

await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
if (args.includes('--still')) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Page.navigate', { url }); await sleep(600); for (let i = 0; i < 100 && !(await run('AquaTank.tanks.length && AquaTank.tanks.every((t) => !t.vis || t.drawn)')); i++) await sleep(200); await sleep(1500);
if (args.includes('--night')) { await run('AquaTank.night = 1'); await sleep(1500); }
const found = await run(`(() => { const s = ${JSON.stringify(select)}; const el = s ? document.querySelector(s) : [...document.querySelectorAll('*')].find((e) => e.localName.startsWith('aquatank-'));
  if (!el) return 'nothing to frame'; if (!customElements.get(el.localName)) return 'that element is not defined: its script has not loaded';
  window.EL = el; el.scrollIntoView({ block: 'center' }); return ''; })()`);
if (found) { console.error(found); ws.close(); chrome.kill(); process.exit(1); }
await sleep(500);   // a control only draws while it is on screen, so give the page a moment after scrolling to it
const box = JSON.parse(await run(`(() => { const b = EL.getBoundingClientRect(); return JSON.stringify({ x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height }); })()`));   // the screenshot is cut from the page, not the window
const clip = { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.w + pad * 2, height: box.h + pad * 2, scale: 1 };
const shots = [];
for (const s of steps) {
  if (s.js.trim()) await run(s.js);
  await sleep(s.wait);
  shots.push([s.label, (await send('Page.captureScreenshot', { format: 'png', clip })).data]);
}
// the frames go onto one sheet inside the page, so nothing but Chrome is needed to put them side by side
const data = await run(`(async () => { const s = ${JSON.stringify(shots)}; const imgs = await Promise.all(s.map(([, d]) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + d; })));
  const w = imgs[0].width * ${zoom}, h = imgs[0].height * ${zoom}, cols = ${cols}, rows = Math.ceil(imgs.length / cols), o = document.createElement('canvas'); o.width = (w + 8) * cols + 8; o.height = (h + 26) * rows + 8;
  const x = o.getContext('2d'); x.fillStyle = '#2b2b30'; x.fillRect(0, 0, o.width, o.height); x.font = '13px monospace';
  imgs.forEach((im, i) => { const px = 8 + (i % cols) * (w + 8), py = 8 + Math.floor(i / cols) * (h + 26); x.drawImage(im, px, py + 18, w, h); x.fillStyle = '#d0d0d8'; x.fillText(s[i][0], px, py + 12); });
  return o.toDataURL('image/png'); })()`);
writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
console.log(`${steps.length} frames, saved ${out}`);
console.log(errors.length ? 'script errors:\n  ' + errors.join('\n  ') : 'no script errors');
ws.close(); chrome.kill(); process.exit(errors.length ? 1 : 0);
