// Hold to delete. The tank drains while the fish looks at you; let go and it fills again.
const { Control, Fish, trough, net, clamp, lerp, rnd } = AquaTank;
const WORDS = {
  label: 'Hold to delete',
  'label-hold': 'Keep holding',
  'label-look': 'It can see you',
  'label-last': 'Last chance',
  'label-done': 'Deleted. The fish is fine.',
  'label-undo': 'Undo',
};
AquaTank.define(
  'delete',
  class extends Control {
    static W = 248;
    static H = 66;
    static art = ['orange'];
    static watch = Object.keys(WORDS).slice(1);
    static html =
      '<button type="button" class="main" data-main><span class="flat"><i></i></span><span class="text" aria-live="polite"></span></button><button type="button" class="undo" hidden></button>';
    static css = `
.main { position: absolute; inset: 0; width: 100%; border-radius: 20px; font-size: 19px; font-weight: 600; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; } .main:focus-visible { outline: none; } .main:focus-visible::after { content: ''; position: absolute; inset: -10px; border: 3px solid var(--focus); border-radius: 30px; pointer-events: none; }
.text { position: relative; z-index: 2; top: 5px; color: color-mix(in srgb, #ffd9cf var(--k), #8c1c06); text-shadow: 0 0 8px color-mix(in srgb, rgb(4 40 48 / .8) var(--k), rgb(215 242 240 / .95)), 0 0 3px color-mix(in srgb, rgb(4 40 48 / .8) var(--k), rgb(215 242 240 / .9)); pointer-events: none; } .gone .text { font-size: 16px; color: var(--ink); text-shadow: none; }
.flat i { inset: 0; border-radius: 0; background: color-mix(in srgb, #2b7d86 var(--k), #6fb7b8); transform-origin: bottom; transform: scaleY(calc(1 - var(--p, 0))); transition: none; opacity: .5; }
.undo { position: absolute; left: 50%; top: calc(100% + 22px); transform: translateX(-50%); padding: 10px 14px; text-decoration: underline; text-underline-offset: 4px; z-index: 3; }`;
    p = 0;
    held = false;
    gone = false;
    build() {
      const el = (this.main = this.$('.main')),
        up = () => {
          this.held = false;
        },
        down = () => {
          if (this.gone || this.off) return;
          this.held = true;
          this.T?.say('clunk', 0.6, 0.8);
          this.T?.up(3);
          this.run();
        };
      el.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {}
        down();
      });
      for (const n of ['pointerup', 'pointercancel', 'blur', 'keyup']) el.addEventListener(n, up);
      el.addEventListener('keydown', (e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        if (!e.repeat) down();
      });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('click', (e) => e.stopPropagation());
      this.$('.undo').addEventListener('click', (e) => {
        e.stopPropagation();
        this.undo();
      });
    }
    word(k) {
      return this.text(k, WORDS[k]);
    }
    show() {
      const p = this.p,
        t = this.gone ? 'label-done' : p > 0.8 ? 'label-last' : p > 0.42 ? 'label-look' : p > 0.06 ? 'label-hold' : 'label',
        s = this.word(t),
        x = this.$('.text');
      if (x.textContent !== s) x.textContent = s;
      this.$('.undo').textContent = this.word('label-undo');
      this.main.disabled = this.off || this.gone;
      this.stage.classList.toggle('gone', this.gone);
      this.stage.style.setProperty('--p', p.toFixed(3));
    }
    // without a tank the hold runs on its own clock; with one the tank's clock drives it
    run() {
      if (this.tanks.length || this.going) return;
      this.going = true;
      let t = performance.now();
      const go = (n) => {
        this.count((n - t) / 1000);
        t = n;
        if ((this.held || this.p > 0) && !this.gone && !this.tanks.length) requestAnimationFrame(go);
        else this.going = false;
      };
      requestAnimationFrame(go);
    }
    count(dt) {
      if (this.gone) return;
      this.p = clamp(this.p + (this.held ? dt / 2.6 : -dt * 1.5), 0, 1);
      if (this.p >= 1) {
        this.gone = true;
        this.held = false;
        this.show();
        this.fire('confirm');
        if (this.scoop) this.scoop(() => (this.$('.undo').hidden = false));
        else this.$('.undo').hidden = false;
      } else this.show();
    }
    // put it back: from the Undo link, or from your own code
    undo(quiet) {
      if (!this.gone || this.T?.nets) return;
      this.gone = false;
      this.p = this.tanks.length ? 1 : 0;
      this.$('.undo').hidden = true;
      this.show();
      this.main.focus({ preventScroll: true });
      this.back?.();
      if (!quiet) this.fire('undo');
    }
    reset() {
      this.undo(true);
    }
    make() {
      const T = this.tank(this.main, { shy: true, eye: [0, 90], pad: { l: 40, r: 60, t: 150, b: 90 }, vessels: [trough(248, 66, 20, 29, 17)] }),
        v = T.V[0],
        jet = { mode: 3, x: 0, y: -31, z: 0, w: 9, h: 70, dry: true, off: true };
      T.things.push(jet);
      const mine = () => new Fish(T, { L: 42, x: -92, home: { x: -92, y: -6, r: 3 } });
      let f = this.gone ? null : mine(),
        s = 0;
      if (this.gone) v.level = -60;
      T.hush = () => T.bed('drain', 0);
      this.scoop = (done) => {
        T.say('off', 0.5);
        T.up(4);
        if (f) net(T, f, 250, done);
        else done();
        f = null;
      };
      this.back = () => {
        T.up(5);
        setTimeout(() => {
          if (this.gone || f) return;
          f = mine();
          f.x = -40;
          f.drop(130, -20);
        }, 550);
      };
      T.tick = (dt) => {
        const was = this.p;
        if (this.gone) v.level = Math.max(-60, v.level - dt * 60);
        else {
          this.count(dt);
          const p = this.p;
          if (!this.gone) v.level = lerp(17, -28.5, p * p * (3 - 2 * p));
          if (this.held) {
            T.poke(v, 0, 0, dt * 60 * p, 9);
            T.up(2);
            if (rnd() < dt * 20) T.bubble(rnd(-6, 6), -26, 8, rnd(0.7, 1.5));
          } else if (p > 0) T.up(0.5);
          if (f) {
            f.stare = p > 0.12 && f.mode !== 'net';
            if (f.stare && f.mode === 'wander') {
              f.goal = { x: lerp(f.x, clamp(f.x, -50, 50), 0.5), y: v.level - 16, z: 6 };
              f.next = 0.5;
              f.vmax = 50;
            }
          }
          if (!this.held && was > 0 && p === 0) T.slosh(v, 0.3);
        }
        const run = this.held && this.p > 0.02 && !this.gone;
        jet.off = !run;
        jet.h = run ? Math.min(74, (jet.h || 0) + dt * 420) : 0;
        jet.w = 8 + Math.sin(T.t * 23) * 0.8;
        s = lerp(s, run ? 1 : 0, dt * 9);
        T.bed('drain', s * 0.55, 0.9 + this.p * 0.35);
      };
    }
  },
);
