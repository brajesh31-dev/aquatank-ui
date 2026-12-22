// ---- src/core/control.js
// What every control shares: a tank behind a real button or input, day and night, sizing, and the wiring for forms.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wakeAll = (s) => {
  for (const t of tanks) t.wake = Math.max(t.wake, s);
};
const still = () => {
  scene.still = calm.matches;
  wakeAll(0.5);
};
calm.addEventListener('change', still);
still();
addEventListener('pointerdown', wakeSound, true);
addEventListener('keydown', wakeSound, true);

// The glass is see-through, so it has to know what colour the page behind it is. Any CSS colour works: a canvas translates it.
const seen1 = new Map(),
  swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function pageBehind(el) {
  for (let n = el; n; n = n.parentElement || n.getRootNode().host) {
    const c = getComputedStyle(n).backgroundColor;
    let v = seen1.get(c);
    if (!v) {
      swatch.canvas.width = swatch.canvas.height = 1;
      swatch.fillStyle = c;
      swatch.fillRect(0, 0, 1, 1);
      const d = swatch.getImageData(0, 0, 1, 1).data;
      v = d[3] < 128 ? 'none' : [0, 1, 2].map((i) => clamp(d[i] / 255, 0.02, 0.985));
      if (seen1.size > 400) seen1.clear();
      seen1.set(c, v);
    }
    if (v !== 'none') return v;
  }
  return [0.985, 0.985, 0.985];
}
// Night: 0 is day, 1 is lights out. The page can follow along with the CSS variable --aquatank-night or the class "aquatank-night".
let beat = 0;
const showNight = () => document.documentElement.style.setProperty('--aquatank-night', scene.night.toFixed(4));
const isDark = (p) => p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11 < 0.2;
const repaint = () => {
  for (const t of tanks)
    if (t.vis) {
      const p = pageBehind(t.el);
      if (p.some((x, i) => x !== t.page[i])) {
        t.page = p;
        t.el.shade(p);
        t.wake = Math.max(t.wake, 0.1);
      }
    }
};
function setNight(v) {
  scene.chosen = true;
  scene.goal = clamp(+v || 0, 0, 1);
  document.documentElement.classList.toggle('aquatank-night', scene.goal > 0.5);
  if (!P.glass) {
    scene.night = scene.goal;
    showNight();
  }
  dispatchEvent(new CustomEvent('aquatank-night', { detail: scene.goal }));
}
function dusk(dt) {
  const d = scene.goal - scene.night;
  if (d) {
    scene.night = Math.abs(d) < 0.002 ? scene.goal : scene.night + d * Math.min(1, dt * (scene.still ? 60 : 4.5));
    showNight();
    repaint();
    if (scene.still) wakeAll(0.1);
  } else if ((beat += dt) > 0.4) {
    beat = 0;
    repaint();
  }
}

const pill = (w, h, level, more) => ({ x: 0, y: 0, hw: w / 2, hh: h / 2, r: h / 2, re: h / 2, hd: h / 2, level, ...more });
const trough = (w, h, r, cut, level, more) => ({ x: 0, y: 0, hw: w / 2, hh: h / 2, r, re: Math.min(r, 14), hd: h * 0.46, cut, level, ...more });
const bowl = (R, more) => ({ x: 0, y: 0, hw: R, hh: R, r: R, re: R, hd: R, cut: R * 0.7, level: R * 0.5, floor: -R * 0.6, ...more });

const BASE = `
:host { display: block; position: relative; width: 100%; -webkit-tap-highlight-color: transparent; }
:host([hidden]), [hidden] { display: none !important; }
:host(:disabled), :host([disabled]) { opacity: .45; }
* { box-sizing: border-box; margin: 0; }
.stage { position: relative; --n: max(var(--aquatank-night, 0), var(--dark, 0)); --k: calc(var(--n) * 100%); --ink: color-mix(in srgb, #cfe6e6 var(--k), #17393c); --soft: color-mix(in srgb, #86a5a8 var(--k), #4a6365); --focus: color-mix(in srgb, #ffb070 var(--k), #b8430a); color: var(--ink); }
button, input { font: inherit; color: inherit; } button { background: none; border: 0; padding: 0; cursor: pointer; touch-action: manipulation; } button:disabled { cursor: default; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 7px; }
.tank { position: absolute; pointer-events: none; max-width: none; opacity: 0; transition: opacity .5s; } .live .tank { opacity: 1; }
/* until the glass is ready, and for good in a browser without WebGL 2, the control is a plain tinted shape that still works */
.flat { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; background: color-mix(in srgb, #0d3a42 var(--k), #c3dcda); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, #3f7a80 var(--k), #7fa3a3); transition: opacity .5s; opacity: 0; } .plain .flat { opacity: 1; }
.flat i { position: absolute; background: #ee6a1c; border-radius: 50%; transition: all .3s; }
@media (prefers-reduced-motion: reduce) { * { transition-duration: .01s !important; } }`;

class Control extends HTMLElement {
  static formAssociated = true;
  static get observedAttributes() {
    return ['disabled', 'label', ...(this.watch || [])];
  }
  constructor() {
    super();
    const k = this.constructor;
    this.root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    this.internals = this.attachInternals();
    this.tanks = [];
    this.root.innerHTML = `<style>${BASE}${k.W ? `:host { max-width: ${k.W}px; } .stage { width: ${k.W}px; height: ${k.H}px; }` : ''}${k.css || ''}</style><div class="stage">${k.html}</div>`;
    this.stage = this.$('.stage');
    this.build();
    this.addEventListener('click', (e) => {
      if (e.composedPath()[0] === this && !this.off) this.press?.();
    }); // a <label for> outside clicks the element itself
  }
  $(s) {
    return this.root.querySelector(s);
  }
  $$(s) {
    return [...this.root.querySelectorAll(s)];
  }
  build() {}
  get off() {
    return this.matches(':disabled') || this.hasAttribute('disabled');
  }
  get disabled() {
    return this.hasAttribute('disabled');
  }
  set disabled(v) {
    this.toggleAttribute('disabled', !!v);
  }
  get form() {
    return this.internals.form;
  }
  get name() {
    return this.getAttribute('name') || '';
  }
  set name(v) {
    this.setAttribute('name', v);
  }
  num(n, d) {
    const v = parseFloat(this.getAttribute(n));
    return Number.isFinite(v) ? v : d;
  }
  text(n, d) {
    return this.getAttribute(n) ?? d;
  }
  // the words a screen reader says: the label attribute, or a <label> pointed at the element, or a plain default
  said(d) {
    return (
      this.getAttribute('label') || this.getAttribute('aria-label') || [...this.internals.labels].map((l) => l.textContent.trim()).join(' ') || d
    );
  }
  fire(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
  }
  attributeChangedCallback(n, a, b) {
    if (a === b) return;
    if (this.ready1) {
      this.changed?.(n, b);
      this.dress();
    }
  }
  shade(p = pageBehind(this)) {
    this.stage.style.setProperty('--dark', isDark(p) ? 1 : 0);
  } // light words on a dark page, whatever the lamps are doing
  formDisabledCallback() {
    this.dress();
  }
  formResetCallback() {
    this.reset?.();
    this.dress();
  }
  dress() {
    const off = this.off;
    for (const e of this.$$('[data-main]')) e.disabled = off;
    this.show?.();
  }
  connectedCallback() {
    const k = this.constructor;
    if (!this.ready1) {
      this.ready1 = true;
      const early = {};
      for (const p of k.props || [])
        if (Object.hasOwn(this, p)) {
          early[p] = this[p];
          delete this[p];
        }
      this.reset?.();
      Object.assign(this, early);
    }
    this.dress();
    this.shade();
    if (k.W) {
      this.fit = new ResizeObserver(() => {
        const w = this.wide || k.W,
          z = Math.min(1, this.clientWidth / w);
        if (z > 0) this.stage.style.zoom = z;
      });
      this.fit.observe(this);
    }
    const turn = (this.turn = {});
    const names = ['room', ...k.art.flatMap((n) => (shapes[n] ? [n, n + '-front'] : [n]))];
    const slow = setTimeout(() => turn === this.turn && !this.tanks.length && this.stage.classList.add('plain'), 400);
    Promise.all([need(names), start()])
      .then(() => {
        if (turn !== this.turn) return;
        this.make();
        for (const t of this.tanks)
          t.onfirst = () => {
            clearTimeout(slow);
            this.stage.classList.add('live');
            this.stage.classList.remove('plain');
            this.fire('ready');
          };
      })
      .catch((e) => {
        this.stage.classList.add('plain');
        console.warn('AquaTank: drawn flat, because the tank could not start.', e);
      });
  }
  disconnectedCallback() {
    this.turn = null;
    this.fit?.disconnect();
    for (const t of this.tanks) {
      t.hush?.();
      t.stop();
      t.canvas.remove();
    }
    this.tanks = [];
    this.stage.classList.remove('live');
  }
  // put a tank behind an element: the world origin is the middle of that element
  tank(el, o) {
    const z = this.stage.style.zoom;
    this.stage.style.zoom = '';
    const c = document.createElement('canvas'),
      w = el.offsetWidth,
      h = el.offsetHeight,
      { l = 40, r = 62, t = 40, b = 62 } = o.pad || {};
    c.className = 'tank';
    c.setAttribute('aria-hidden', 'true');
    el.prepend(c);
    this.stage.style.zoom = z;
    const T = new Tank({ canvas: c, w: w + l + r, h: h + t + b, ox: l + w / 2, oy: t + h / 2, page: pageBehind(this), ...o });
    c.style.left = -l + 'px';
    c.style.top = -t + 'px';
    T.el = this;
    T.id = Math.random().toString(36).slice(2);
    this.tanks.push(T);
    this.T = T;
    if (!scene.chosen) {
      if (isDark(T.page)) {
        setNight(1);
        scene.night = 1;
        showNight();
      }
      scene.chosen = true;
    }
    T.at = (e) => {
      const b = c.getBoundingClientRect();
      return { x: ((e.clientX - b.left) / b.width) * T.w - T.ox, y: T.oy - ((e.clientY - b.top) / b.height) * T.h };
    };
    T.pan = () => {
      const b = c.getBoundingClientRect();
      return clamp(((b.left + b.width / 2) / innerWidth) * 2 - 1, -1, 1) * 0.5;
    };
    T.say = (n, g = 1, rate = 1) => sound.play(n, g, T.pan(), rate);
    T.bed = (n, g, rate) => sound.bed(n, g, T.pan(), rate, T.id);
    T.up = (s = 2.5) => (T.wake = Math.max(T.wake, s));
    T.onsplash = (k, f) => T.say(k === 'in' ? 'plop' : 'leap', clamp(f.L / 80, 0.45, 1), (60 / f.L) * 0.25 + 0.8);
    T.oneat = () => T.say('gulp', 0.5, rnd(0.9, 1.25));
    T.onflop = () => T.say('flop', 0.5, rnd(0.9, 1.15));
    // hold still over the glass and a fish comes to look; move fast or tap and it is gone
    if (!o.shy) {
      let still = 0,
        lx = 0,
        ly = 0,
        over = false;
      el.onpointermove = (e) => {
        if (e.pointerType === 'touch') return;
        const p = T.at(e),
          v = Math.hypot(p.x - lx, p.y - ly);
        lx = p.x;
        ly = p.y;
        over = true;
        if (v > 3) {
          still = 0;
          T.curious = null;
        }
        if (v > 60 && !T.busy) for (const f of T.fish) if (Math.hypot(f.x - p.x, f.y - p.y) < f.L) f.startle(p.x, p.y, 0.7);
      };
      el.onpointerleave = () => {
        over = false;
        T.curious = null;
      };
      T.hooks.push((dt) => {
        if (over && (still += dt) > 0.55 && !T.busy) T.curious = { x: lx, y: ly };
      });
    }
    return T;
  }
}

// a hand net: down, under the fish, up and out
function net(T, f, top, done) {
  const v = T.V[f.v],
    w = f.L * 1.05,
    n = { mode: 2, x: f.x, y: top, z: 6, w, h: 260, e: -260 / 2 + w * 0.62, dry: true, sheet: f.sheet };
  T.things.push(n);
  let t = 0,
    wet = false,
    off = 0;
  const hoop = () => n.y + n.e;
  T.nets = (T.nets || 0) + 1;
  T.say('net', 0.5);
  T.up(4);
  const tick = (dt) => {
    t += dt;
    T.up(0.2);
    const down = clamp(t / 0.42, 0, 1),
      up = clamp((t - 0.56) / 0.75, 0, 1);
    if (down < 1) {
      const e = 1 - (1 - down) ** 3;
      n.x = lerp(n.x, f.x, dt * 14);
      n.y = lerp(top, f.y - n.e + f.L * 0.14, e);
      n.z = f.z + 4;
    } else {
      if (f.mode !== 'net') {
        f.mode = 'net';
        f.stare = false;
        off = f.y - (hoop() - f.L * 0.2);
      }
      n.y += (80 + 760 * up * up) * up * dt * 1.6;
      f.x = lerp(f.x, n.x, dt * 14);
      off *= Math.exp(-dt * 9);
      f.y = hoop() - f.L * 0.2 + off;
      f.z = lerp(f.z, 0, dt * 6);
    }
    const s = T.surf(v, n.x),
      under = hoop() - w * 0.4 < s && hoop() < s + 6;
    if (under !== wet) {
      wet = under;
      T.poke(v, n.x, 0, wet ? 7 : -8, 12);
      T.splash(v, n.x, 0, wet ? 4 : 9, wet ? 120 : 170);
      T.say(wet ? 'plop' : 'drip', wet ? 0.4 : 0.8, 1.2);
    }
    if (!wet && up > 0 && rnd() < dt * 26)
      T.dots.push({ k: 3, x: f.x + rnd(-10, 10), y: f.y - f.L * 0.2, z: 0, r: rnd(0.8, 1.7), vx: 0, vy: -20, vz: 0, a: 1, i: f.v });
    if (hoop() > top + 30) {
      T.things.splice(T.things.indexOf(n), 1);
      T.fish.splice(T.fish.indexOf(f), 1);
      T.hooks.splice(T.hooks.indexOf(tick), 1);
      T.nets--;
      done?.();
    }
  };
  T.hooks.push(tick);
}

// window.AquaTank: the switches a page may want, and what the controls are built from
const had = window.AquaTank || {};
const AquaTank = {
  Control,
  Tank,
  Fish,
  net,
  pill,
  trough,
  bowl,
  scene,
  tanks,
  sound,
  clamp,
  lerp,
  rnd,
  frame,
  // each control file brings its own pictures and sounds; the ones that are already here are kept
  add(o) {
    for (const n in o.art) art[n] ??= o.art[n];
    for (const n in o.sounds) cuts[n] ??= o.sounds[n];
    Object.assign(shapes, o.shapes);
    decode();
  },
  define(name, k) {
    const tag = 'aquatank-' + name;
    if (!customElements.get(tag)) customElements.define(tag, k);
  },
  get muted() {
    return scene.muted;
  },
  set muted(v) {
    scene.muted = !!v;
    if (!v) wakeSound();
  },
  get night() {
    return scene.goal;
  },
  set night(v) {
    setNight(v);
  },
};
window.AquaTank = AquaTank;
if (had.muted) AquaTank.muted = true;
if ('night' in had) AquaTank.night = had.night;
