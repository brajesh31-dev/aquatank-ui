// A slider. A magnet scraper on the outside, its twin on the inside: what it has passed is clean, and the algae grows back behind it.
const { Control, Fish, pill, clamp, lerp, rnd } = AquaTank,
  W = 344,
  H = 56;
AquaTank.define(
  'slider',
  class extends Control {
    static W = W;
    static H = H;
    static art = ['orange', 'sarasa'];
    static watch = ['value', 'min', 'max', 'step'];
    static props = ['value'];
    static html =
      '<div class="glass"><span class="flat"><i></i></span><input type="range" data-main><div class="magnet" aria-hidden="true"><i></i></div></div>';
    static css = `
.glass { position: absolute; inset: 0; border-radius: 28px; } input { position: absolute; inset: -6px 0; width: 100%; height: 68px; opacity: 0; cursor: ew-resize; outline: none; z-index: 3; touch-action: pan-y; }
.glass:has(:focus-visible)::after { content: ''; position: absolute; inset: -10px; border: 3px solid var(--focus); border-radius: 40px; pointer-events: none; }
.flat i { right: 0; top: 0; bottom: 0; border-radius: 0; left: var(--at, 50%); background: #5b6a35; transition: none; }
.magnet { position: absolute; left: 50%; top: 50%; width: 38px; height: 46px; margin: -23px 0 0 -19px; border-radius: 9px; z-index: 2; pointer-events: none; will-change: transform; background: linear-gradient(90deg, rgb(255 255 255 / .16), transparent 14% 82%, rgb(0 0 0 / .4)), linear-gradient(#3b4347, #1f2528 22%, #171b1e 78%, #0d1012); box-shadow: inset 0 1px 0 rgb(255 255 255 / .34), inset 0 -1px 0 rgb(0 0 0 / .6), 0 0 0 1px rgb(8 14 16 / .5), 3px 5px 8px rgb(10 30 34 / .42), 1px 1px 2px rgb(10 30 34 / .5); }
.magnet i { position: absolute; inset: 11px 10px; background: repeating-linear-gradient(90deg, rgb(0 0 0 / .6) 0 2px, rgb(255 255 255 / .13) 2px 3px, transparent 3px 5px); border-radius: 2px; }`;
    build() {
      const i = (this.inp = this.$('input'));
      i.addEventListener('input', (e) => {
        e.stopPropagation();
        this.show();
        this.fire('input', { value: this.value });
      });
      i.addEventListener('change', (e) => {
        e.stopPropagation();
        this.fire('change', { value: this.value });
      });
      i.addEventListener('pointerdown', () => this.T?.say('clunk', 0.6));
      i.addEventListener('pointerup', () => this.T?.say('clunk', 0.35, 1.2));
    }
    get value() {
      return +this.inp.value;
    }
    set value(v) {
      this.inp.value = v;
      this.show();
    }
    limits() {
      this.inp.min = this.num('min', 0);
      this.inp.max = this.num('max', 100);
      this.inp.step = this.text('step', '1');
    }
    reset() {
      this.limits();
      this.value = this.num('value', (+this.inp.min + +this.inp.max) / 2);
    }
    changed(n) {
      if (n === 'value') this.reset();
      else this.limits();
    }
    get at() {
      const { min, max, value } = this.inp;
      return -W / 2 + 26 + (W - 52) * clamp((value - min) / (max - min || 1), 0, 1);
    }
    show() {
      this.inp.setAttribute('aria-label', this.said('Slider'));
      this.internals.setFormValue(this.inp.value);
      const x = this.at;
      this.stage.style.setProperty('--at', x + W / 2 + 'px');
      this.T?.up(1.5);
      if (!this.tanks.length) this.$('.magnet').style.transform = `translateX(${x}px)`;
    }
    make() {
      const T = this.tank(this.$('.glass'), { sheets: 3, vessels: [pill(W, H, 13)], algae: new Uint8Array(96 * 16) }),
        A = new Float32Array(96 * 16),
        v = T.V[0],
        mag = this.$('.magnet');
      let x = this.at,
        px = x,
        vx = 0,
        scrape = 0;
      new Fish(T, { L: 45, kind: 'sarasa' });
      new Fish(T, { L: 40, kind: 'orange' });
      for (let j = 0; j < 16; j++) for (let i = 0; i < 96; i++) A[j * 96 + i] = -W / 2 + (W * i) / 95 > x ? rnd(0.75, 1) : 0;
      const home = () => {
        for (const f of T.fish) f.home = { x: (-W / 2 + x - 10) / 2, y: -4, r: Math.max(6, (x + W / 2) / 2 - 34) };
      };
      home();
      for (const f of T.fish) f.x = f.home.x + rnd(-0.6, 0.6) * f.home.r;
      T.hush = () => T.bed('scrape', 0);
      T.hooks.push((dt) => {
        x = lerp(x, this.at, Math.min(1, dt * 26));
        vx = lerp(vx, (x - px) / Math.max(dt, 0.001), Math.min(1, dt * 14));
        const lo = Math.min(x, px) - 17,
          hi = Math.max(x, px) + 17;
        for (let j = 0; j < 16; j++)
          for (let i = 0; i < 96; i++) {
            const k = j * 96 + i,
              cx = -W / 2 + (W * i) / 95,
              row = Math.abs(j / 15 - 0.5) * 2;
            if (cx > lo && cx < hi) A[k] = Math.min(A[k], row > 0.86 ? 0.28 : 0);
            else if (cx > x) A[k] = Math.min(1, A[k] + dt * (0.35 + (0.8 * ((i * 7919 + j * 104729) % 97)) / 97));
            else A[k] = Math.max(row > 0.86 ? Math.min(A[k], 0.28) : 0, A[k] - dt * 1.4);
            T.algae[k] = A[k] * 255;
          }
        const sp = Math.abs(vx);
        if (sp > 30) {
          T.slosh(v, -Math.sign(vx) * Math.min(0.02, sp * 0.00006));
          if (rnd() < sp * dt * 0.05) T.dots.push({ k: 0, x: x + Math.sign(vx) * 18, y: rnd(-18, 10), z: 20, r: rnd(0.6, 1.6), a: 0, i: 0 });
        }
        scrape = lerp(scrape, clamp(sp / 500, 0, 1), dt * 10);
        T.bed('scrape', scrape * 0.5);
        px = x;
        mag.style.transform = `translate(${x}px, 0) rotate(${clamp(vx * 0.008, -5, 5)}deg)`;
        home();
      });
    }
  },
);
