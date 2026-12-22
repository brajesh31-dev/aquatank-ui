// A number from 0 to 6, counted in fish. A net takes one out.
const { Control, Fish, bowl, net, clamp, rnd } = AquaTank;
const KINDS = ['orange', 'sarasa', 'calico'],
  LEN = [94, 80, 72, 66, 76, 62, 70, 58, 64],
  R = 122;
AquaTank.define(
  'stepper',
  class extends Control {
    static W = 300;
    static H = 338;
    static art = [...KINDS, 'plant', 'gravel'];
    static watch = ['value', 'min', 'max', 'unit', 'unit-one'];
    static props = ['value'];
    static html =
      '<div class="bowl"><span class="flat"></span></div><div class="step" role="group"><button type="button" data-d="-1">&minus;</button><p><output aria-live="polite">0</output> <span class="unit"></span></p><button type="button" data-d="1">+</button></div>';
    static css = `
.bowl { position: relative; width: 244px; height: 244px; border-radius: 50%; margin: 0 auto; cursor: grab; touch-action: pan-y; } .bowl:active { cursor: grabbing; }
.step { position: relative; display: flex; align-items: center; justify-content: center; gap: 24px; margin-top: 46px; } .step p { min-width: 92px; text-align: center; font-size: 22px; white-space: nowrap; } output { font-size: 30px; font-weight: 600; font-variant-numeric: tabular-nums; }
.step button { width: 48px; height: 48px; border-radius: 50%; font-size: 26px; line-height: 44px; background: color-mix(in srgb, #1b2429 var(--k), #edf0ee); box-shadow: inset 0 1px 0 rgb(255 255 255 / calc(.9 - .78 * var(--n))), inset 0 -2px 3px rgb(20 50 55 / .12), 2px 4px 7px rgb(30 55 60 / .22), 0 1px 1px rgb(30 55 60 / .2); transition: transform .12s; } .step button:active { transform: translateY(1px) scale(.97); } .step button:disabled { opacity: .4; } .step button:focus-visible { outline-offset: 4px; }`;
    n = 0;
    build() {
      for (const b of this.$$('[data-d]'))
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const was = this.n;
          this.value = this.n + +b.dataset.d;
          if (this.n !== was) {
            this.fire('input', { value: this.n });
            this.fire('change', { value: this.n });
          }
        });
    }
    get min() {
      return clamp(Math.round(this.num('min', 0)), 0, 6);
    }
    get max() {
      return clamp(Math.round(this.num('max', 6)), this.min, 6);
    }
    get value() {
      return this.n;
    }
    set value(v) {
      this.n = clamp(Math.round(+v || 0), this.min, this.max);
      this.show();
      this.sync?.();
    }
    reset() {
      this.value = this.num('value', this.min);
    }
    changed(n) {
      if (n === 'value') this.reset();
      else if (n !== 'unit') this.value = this.n;
    }
    show() {
      const unit = this.text('unit', 'fish'),
        one = this.text('unit-one', unit),
        [less, more] = this.$$('[data-d]'),
        off = this.off;
      this.$('output').textContent = this.n;
      this.$('.unit').textContent = this.n === 1 ? one : unit;
      less.disabled = off || this.n <= this.min;
      more.disabled = off || this.n >= this.max;
      less.setAttribute('aria-label', 'Take one out');
      more.setAttribute('aria-label', 'Add one');
      this.$('.step').setAttribute('aria-label', this.said('How many ' + unit));
      this.internals.setFormValue(String(this.n));
    }
    make() {
      const box = this.$('.bowl'),
        T = this.tank(box, { sheets: 4, eye: [0, 205], pad: { l: 70, r: 96, t: 118, b: 100 }, vessels: [bowl(R)] });
      let made = 0;
      const mk = () => {
        const i = made++;
        return new Fish(T, { L: LEN[i % 9], kind: KINDS[i % 3], z: rnd(-40, 40) });
      };
      T.things.push(
        { mode: 1, tex: 'plant', x: 54, y: -82, z: -34, w: 62, h: 122, a: 7 },
        { mode: 1, tex: 'plant', x: -62, y: -80, z: -48, w: 44, h: 84, a: -5 },
      );
      for (let i = 0; i < this.n; i++) mk();
      const live = () => T.fish.filter((f) => f.mode !== 'net' && !f.going);
      this.sync = () => {
        T.up(4);
        let k = this.n - live().length;
        for (let i = 0; k > 0; k--, i++) {
          const f = mk();
          f.x = rnd(-34, 34);
          f.z = 0;
          f.yaw = rnd() < 0.5 ? 0 : Math.PI;
          f.drop(R + 92 + i * 60);
        }
        for (; k < 0; k++) {
          const c = live().sort((a, b) => b.y - a.y)[0];
          c.going = true;
          net(T, c, R + 210);
        }
      };
      // pick the bowl up and the water stays behind for a moment
      let hold = null,
        x = 0,
        y = 0,
        vx = 0,
        vy = 0,
        gx = 0,
        gy = 0;
      const drop = () => {
        hold = null;
        gx = gy = 0;
      };
      box.onpointerdown = (e) => {
        const p = T.at(e);
        if (Math.hypot(p.x, p.y) > R || this.off) return;
        hold = { x: e.clientX, y: e.clientY };
        try {
          box.setPointerCapture(e.pointerId);
        } catch {}
        T.say('tap', 0.6);
        for (const f of T.fish) f.startle(p.x, p.y, 0.8);
        T.up(4);
      };
      box.addEventListener('pointermove', (e) => {
        if (hold) {
          gx = clamp((e.clientX - hold.x) * 0.8, -90, 90);
          gy = clamp((e.clientY - hold.y) * 0.5, -26, 26);
        }
      });
      box.onpointerup = box.onpointercancel = drop;
      T.hooks.push((dt) => {
        const k = hold ? 260 : 120,
          c = hold ? 26 : 12,
          ax = (gx - x) * k - vx * c;
        vx += ax * dt;
        x += vx * dt;
        vy += ((gy - y) * k - vy * c) * dt;
        y += vy * dt;
        if (Math.abs(ax) > 20) {
          T.slosh(T.V[0], clamp(ax * dt * 0.0012, -0.12, 0.12));
          for (const f of T.fish) if (f.mode !== 'air') f.x -= vx * dt * 0.25;
          T.up(1);
        }
        box.style.transform = Math.abs(x) + Math.abs(y) < 0.05 ? '' : `translate(${x}px, ${y}px)`;
      });
    }
  },
);
