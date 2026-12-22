// node tools/test.mjs [BASE] [names...]   drives every control's own page with real touch and key events at phone width,
// checks values, events, form data, form reset, night, reduced motion, no WebGL and sideways scroll. Exits 1 on a failure.
// Needs Node 22+, Chrome or Chromium (CHROME=... if it is somewhere unusual) and the repo being served:
// python3 -m http.server 8000 from the repo folder, then the default BASE works.
import { spawn } from 'node:child_process';
import { rmSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SPEC } from './spec.mjs';
const args = process.argv.slice(2),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = (args.find((a) => /^https?:/.test(a)) || 'http://localhost:8000/').replace(/\/?$/, '/'),
  only = args.filter((a) => !/^https?:/.test(a));
const PORT = await new Promise((res) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const PROFILE = mkdtempSync(join(tmpdir(), 'aquatank-'));
const chrome = spawn(
  process.env.CHROME || 'chromium',
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--no-first-run',
    '--hide-scrollbars',
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
let targets;
for (let i = 0; i < 50; i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (Array.isArray(targets) && targets.length) break;
  } catch {}
  await sleep(200);
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0,
  logs = [];
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
  if (m.method === 'Runtime.exceptionThrown')
    logs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
});
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) logs.push('EVAL ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setTouchEmulationEnabled', { enabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__n = {}; for (const t of ['ready','input','change','search','done','complete','confirm','undo','click']) addEventListener(t, (e) => { if (e.target.id === 'el') __n[t] = (__n[t] || 0) + 1; }); if (location.search.includes('flat')) { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return t === 'webgl2' ? null : g.call(this, t, o); }; }`,
});
const EL = `document.getElementById('el')`,
  size = (w, h = 900) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
const motion = (still) =>
  send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: still ? 'reduce' : 'no-preference' }] });
const fired = (t) => ev(`__n.${t} || 0`),
  until = async (test, ms = 8000) => {
    for (let t = 0; t < ms; t += 200) {
      if (await test()) return true;
      await sleep(200);
    }
    return false;
  };
const open = async (path, width = 390) => {
  await size(width);
  await send('Page.navigate', { url: BASE + path });
  await sleep(500);
  return until(() => fired('ready'), 20000);
};
const box = async (sel) =>
  JSON.parse(
    await ev(
      `(() => { const h = ${EL}, e = ${JSON.stringify(sel)} ? h.shadowRoot.querySelector(${JSON.stringify(sel)}) : h; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return JSON.stringify([b.left, b.top, b.width, b.height]); })()`,
    ),
  );
const at = async (sel, fx = 0.5, fy = 0.5) => {
  const b = await box(sel);
  return [b[0] + b[2] * fx, b[1] + b[3] * fy];
};
const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const hold = async (sel, ms = 60, fx, fy) => {
  const [x, y] = await at(sel, fx, fy);
  await sleep(120);
  await touch('touchStart', x, y);
  await sleep(ms);
  await touch('touchEnd', x, y);
  await sleep(350);
};
const CODES = { ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35, ' ': 32, Enter: 13, Tab: 9 };
const key = async (k, ms = 0) => {
  const o = { key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: CODES[k] };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...o, ...(k === 'Enter' ? { text: '\r' } : k === ' ' ? { text: ' ' } : {}) });
  if (ms) await sleep(ms);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...o });
  await sleep(300);
};
const form = () => ev(`[...new FormData(document.querySelector('form'))].map(([k, v]) => k + '=' + v).join('&')`),
  prop = (p) => ev(`${EL}.${p}`),
  reset = async () => {
    await ev(`document.querySelector('form').reset()`);
    await sleep(200);
  };
const inner = (sel, what) => ev(`${EL}.shadowRoot.querySelector(${JSON.stringify(sel)}).${what}`),
  fish = () => ev(`${EL}.T.fish.length`);
let fails = 0,
  passes = 0;
const check = (name, ok, got) => {
  if (ok) passes++;
  else fails++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${got !== undefined ? `  ->  ${got}` : ''}`);
};

const DRIVE = {
  async switch() {
    check(
      'switch: starts on, and says so',
      (await prop('checked')) === true &&
        (await inner('button', `getAttribute('aria-checked')`)) === 'true' &&
        (await inner('button', `getAttribute('aria-label')`)) === 'Lights',
    );
    await hold('button');
    check(
      'switch: a tap turns it off and the page goes dark',
      (await prop('checked')) === false &&
        (await until(() => ev(`getComputedStyle(document.documentElement).getPropertyValue('--aquatank-night') > 0.95`), 4000)) &&
        (await fired('change')) === 1,
      await form(),
    );
    check('switch: off is left out of the form', (await form()) === '');
    await ev(`${EL}.focus()`);
    await key(' ');
    check('switch: Space turns it back on', (await prop('checked')) === true && (await form()) === 'switch=on', await form());
    await sleep(700);
    check('switch: the fish is at the on end', (await ev(`${EL}.T.fish[0].x`)) > 20, await ev(`Math.round(${EL}.T.fish[0].x)`));
  },
  async stepper() {
    await hold('[data-d="1"]');
    check('stepper: plus adds a fish', (await prop('value')) === 4 && (await fish()) === 4 && (await fired('change')) === 1, await form());
    await hold('[data-d="-1"]');
    check('stepper: minus sends the net and one fish goes', (await prop('value')) === 3 && (await until(async () => (await fish()) === 3, 5000)));
    await ev(`${EL}.value = 6`);
    await sleep(300);
    check(
      'stepper: from code it fills to match, without an event',
      (await fish()) === 6 && (await fired('change')) === 2 && (await inner('[data-d="1"]', 'disabled')) === true,
    );
    await ev(`${EL}.value = 99`);
    check('stepper: never past the end', (await prop('value')) === 6);
    await reset();
    check('stepper: form reset', (await prop('value')) === 3 && (await form()) === 'stepper=3', await form());
  },
  async slider() {
    const [x, y] = await at('input', 0.6),
      [x1] = await at('input', 0.2);
    await touch('touchStart', x, y);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', x + ((x1 - x) * i) / 8, y);
      await sleep(30);
    }
    await touch('touchEnd', x1, y);
    await sleep(500);
    check(
      'slider: a drag moves the value and fires input, then change once',
      (await prop('value')) < 35 && (await fired('input')) > 2 && (await fired('change')) === 1,
      await form(),
    );
    const gap = await ev(
      `(() => { const m = ${EL}.shadowRoot.querySelector('.magnet').getBoundingClientRect(); return Math.abs(m.left + m.width / 2 - ${x1}); })()`,
    );
    check('slider: the magnet is under the finger', gap < 14, Math.round(gap) + 'px');
    await ev(`${EL}.focus()`);
    await key('End');
    check('slider: End goes to the top', (await prop('value')) === 100);
    await reset();
    check('slider: form reset', (await form()) === 'slider=64', await form());
  },
  async search() {
    await hold('input', 60, 0.3);
    await send('Input.insertText', { text: 'gold' });
    await sleep(300);
    check(
      'search: typing reaches the value and the form',
      (await prop('value')) === 'gold' && (await form()) === 'search=gold' && (await fired('input')) === 1,
      await form(),
    );
    await key('Enter');
    check('search: Enter fires search once', (await fired('search')) === 1);
    await reset();
    check('search: form reset', (await prop('value')) === '');
  },
  async tabs() {
    await hold('button:nth-of-type(2)', 60, 0.5, 0.9);
    check('tabs: a tap picks it', (await prop('value')) === 1 && (await prop('label')) === 'Study' && (await fired('change')) === 1, await form());
    check('tabs: the fish lands in the second bowl', await until(async () => (await ev(`${EL}.T.fish[0].v`)) === 1, 5000));
    await ev(`${EL}.shadowRoot.querySelector('[aria-selected=true]').focus()`);
    await key('ArrowRight');
    check(
      'tabs: Right moves on, and focus goes with it',
      (await prop('value')) === 2 && (await ev(`${EL}.shadowRoot.activeElement.textContent`)) === 'Bedroom',
    );
    await ev(`${EL}.tabs = ['Day', 'Night']`);
    await sleep(1500);
    check(
      'tabs: the list can change to two',
      (await ev(`${EL}.shadowRoot.querySelectorAll('button').length`)) === 2 && (await ev(`${EL}.T.V.length`)) === 2 && (await prop('value')) === 1,
    );
  },
  async checkbox() {
    check('checkbox: its text is its label', (await ev(`${EL}.textContent.trim()`)) === 'Change a third of the water');
    await hold('.text');
    check('checkbox: tapping the words unticks it', (await prop('checked')) === false && (await form()) === '' && (await fired('change')) === 1);
    await ev(`${EL}.focus()`);
    await key(' ');
    check('checkbox: Space ticks it', (await prop('checked')) === true && (await form()) === 'checkbox=on', await form());
    check('checkbox: the ball floats', await until(async () => (await ev(`${EL}.T.things[0].y`)) > 2, 4000));
  },
  async button() {
    await hold('button');
    check(
      'button: a tap makes it busy',
      (await prop('busy')) === true && (await inner('.now', 'textContent')) === 'Eating' && (await fired('click')) === 1,
    );
    await hold('button');
    check('button: a second tap while busy does nothing', (await fired('click')) === 1, await fired('click'));
    check('button: done once the food is gone', (await until(() => fired('done'), 20000)) && (await prop('busy')) === false);
    check('button: its own words come back', await until(async () => (await inner('.own', 'hidden')) === false, 4000));
    await ev(`${EL}.busy = true`);
    await sleep(9000);
    check('button: busy = true holds it busy', (await prop('busy')) === true && (await fired('done')) === 1);
    await ev(`${EL}.busy = false`);
    check('button: and busy = false lets them finish', await until(async () => (await fired('done')) === 2, 20000));
  },
  async progress() {
    await ev(`${EL}.value = 50`);
    check(
      'progress: the water rises to half',
      await until(async () => Math.abs((await ev(`${EL}.T.V[0].level`)) - 8.4) < 1, 8000),
      await inner('.glass', `getAttribute('aria-valuenow')`),
    );
    check('progress: not complete yet', (await fired('complete')) === 0);
    await ev(`${EL}.value = 100`);
    check('progress: complete fires once when it is full', (await until(() => fired('complete'), 9000)) && (await fired('complete')) === 1);
  },
  async delete() {
    await hold('.main', 900);
    await sleep(900);
    check('delete: a short hold does nothing', (await prop('gone')) === false && (await fired('confirm')) === 0);
    await hold('.main', 3000);
    check('delete: a full hold confirms once', (await fired('confirm')) === 1 && (await prop('gone')) === true);
    check('delete: Undo appears and the fish is out', (await until(async () => (await inner('.undo', 'hidden')) === false)) && (await fish()) === 0);
    await hold('.undo');
    check('delete: Undo puts it back', (await fired('undo')) === 1 && (await until(async () => (await fish()) === 1, 4000)));
    await sleep(1500);
    await ev(`${EL}.shadowRoot.querySelector('.main').focus()`);
    await key(' ', 3200);
    check('delete: holding Space confirms too', (await fired('confirm')) === 2);
  },
};
for (const c of SPEC) {
  if (only.length && !only.includes(c.id)) continue;
  logs = [];
  await motion(false);
  const up = await open(c.id + '/'),
    b = await box('');
  check(
    `${c.id}: loads at 390 and fits`,
    up && b[0] >= 0 && b[0] + b[2] <= 390 && (await ev('document.documentElement.scrollWidth')) <= 390,
    `${Math.round(b[2])}px`,
  );
  await DRIVE[c.id]();
  check(
    `${c.id}: it can be taken out of the page and put back`,
    await ev(
      `(async () => { const e = ${EL}, p = e.parentNode; e.remove(); await new Promise(r => setTimeout(r, 200)); const none = !e.tanks.length; p.prepend(e); await new Promise(r => setTimeout(r, 1200)); return none && e.tanks.length === 1; })()`,
    ),
  );
  check(`${c.id}: no script errors`, !logs.length, logs.join(' | ') || undefined);
  logs = [];
  await motion(true);
  const calm = await open(c.id + '/?embed=1&night', 320),
    n = await box('');
  check(
    `${c.id}: reduced motion, night, 320 wide, ?embed=1`,
    calm &&
      n[2] <= 320 &&
      (await ev('document.documentElement.scrollWidth')) <= 320 &&
      (await ev(`getComputedStyle(document.querySelector('h1')).display`)) === 'none' &&
      (await ev('AquaTank.night')) === 1 &&
      !logs.length,
    `${Math.round(n[2])}px ${logs.join(' | ')}`,
  );
  logs = [];
  await motion(false);
  await size(390);
  await send('Page.navigate', { url: BASE + c.id + '/?flat' });
  await sleep(1800);
  check(
    `${c.id}: without WebGL 2 it is drawn flat`,
    (await ev(`${EL}.stage.classList.contains('plain')`)) && !logs.length,
    logs.join(' | ') || undefined,
  );
  const f = c.id;
  if (f === 'switch') {
    await hold('button');
    check('switch: and still works', (await prop('checked')) === false);
  }
  if (f === 'delete') {
    await hold('.main', 3200);
    check('delete: and still works', (await fired('confirm')) === 1);
  }
  if (f === 'button') {
    await hold('button');
    check('button: and still works', await until(() => fired('done'), 5000));
  }
  if (f === 'progress') {
    await ev(`${EL}.value = 100`);
    await sleep(200);
    check('progress: and still works', (await fired('complete')) === 1);
  }
}
if (!only.length) {
  logs = [];
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + 'gallery/?all' });
  await sleep(1200);
  check(
    'gallery: all nine are defined and drawn',
    await until(() => ev(`ITEMS.every((it) => customElements.get(it.tag) && document.querySelector(it.tag).tanks?.length)`), 25000),
  );
  check('gallery: they share one core', (await ev('AquaTank.tanks.length')) === 11, await ev('AquaTank.tanks.length + " tanks"'));
  await ev(`document.querySelector('[data-sound]').click()`);
  check('gallery: the Sound button silences every one', (await ev('AquaTank.muted')) === true);
  await ev(`document.querySelector('#slider [data-copy=cmd]').click()`);
  await sleep(300);
  check('gallery: Copy install answers', /clipboard|Could not/.test(await ev(`document.querySelector('#slider .said').textContent`)));
  check(
    'gallery: no sideways scroll and no script errors',
    (await ev('document.documentElement.scrollWidth - innerWidth')) <= 0 && !logs.length,
    logs.join(' | ') || undefined,
  );
}
console.log(fails ? `\n${fails} of ${fails + passes} failed` : `\nall ${passes} passed`);
ws.close();
chrome.kill();
await sleep(300);
rmSync(PROFILE, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
