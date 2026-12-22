// A button. Press it and food falls in; it is busy exactly as long as there is food left.
const { Control, Fish, trough, clamp, rnd } = AquaTank;
AquaTank.define(
  'button',
  class extends Control {
    static W = 248;
    static H = 66;
    static art = ['orange', 'sarasa'];
    static watch = ['busy', 'busy-label', 'done-label'];
    static props = ['busy'];
    static html =
      '<button type="button" data-main><span class="flat"></span><span class="text" aria-live="polite"><span class="own"><slot></slot></span><span class="now"></span></span></button>';
    static css = `
button { position: absolute; inset: 0; width: 100%; border-radius: 20px; font-size: 19px; font-weight: 600; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; } button:focus-visible { outline: none; } button:focus-visible::after { content: ''; position: absolute; inset: -10px; border: 3px solid var(--focus); border-radius: 30px; pointer-events: none; }
.text { position: relative; z-index: 2; top: 5px; color: color-mix(in srgb, #f4fdfc var(--k), #0a2c30); text-shadow: 0 0 8px color-mix(in srgb, rgb(4 40 48 / .8) var(--k), rgb(215 242 240 / .95)), 0 0 3px color-mix(in srgb, rgb(4 40 48 / .8) var(--k), rgb(215 242 240 / .9)); pointer-events: none; }`;
    eating = false;
    keep = false;
    build() {
      this.$('button').addEventListener('click', (e) => {
        if (this.eating) return e.stopPropagation();
        this.eat(e);
      });
    }
    press() {
      this.$('button').click();
    }
    // true keeps the food coming until you set it to false; the fish then finish what is left
    get busy() {
      return this.eating;
    }
    set busy(v) {
      this.keep = !!v;
      if (v && !this.eating) this.eat();
      if (!v && !this.tanks.length) this.fed();
    }
    changed(n) {
      if (n === 'busy') this.busy = this.hasAttribute('busy');
    }
    reset() {
      if (this.hasAttribute('busy')) this.busy = true;
    }
    say(t) {
      this.$('.now').textContent = t || '';
      this.$('.own').hidden = !!t;
    }
    show() {
      const l = this.getAttribute('label'),
        b = this.$('button');
      if (l && !this.textContent.trim()) b.setAttribute('aria-label', l);
      b.setAttribute('aria-busy', this.eating);
    }
    eat(e) {
      this.eating = true;
      this.say(this.text('busy-label', 'Eating'));
      this.show();
      if (this.feed) this.feed(e);
      else setTimeout(() => !this.tanks.length && !this.keep && this.fed(), 2600);
    }
    fed() {
      if (!this.eating) return;
      this.eating = false;
      this.say(this.text('done-label', 'Fed'));
      this.show();
      this.fire('done');
      clearTimeout(this.back);
      this.back = setTimeout(() => !this.eating && this.say(''), 1600);
    }
    make() {
      const T = this.tank(this.$('button'), { sheets: 3, eye: [0, 90], pad: { l: 40, r: 60, t: 92, b: 62 }, vessels: [trough(248, 66, 20, 29, 17)] });
      let left = 0,
        more = 0,
        mid = 0;
      for (const [i, k] of ['orange', 'sarasa'].entries())
        new Fish(T, { L: 50 - i * 3, kind: k, x: i ? 88 : -88, home: { x: i ? 91 : -91, y: -6, r: 6 } });
      const sprinkle = (n) => {
        T.say('shake', 0.7);
        T.up(9);
        for (let i = 0; i < n; i++) setTimeout(() => T.flake(mid + rnd(-26, 26), rnd(72, 92), rnd(-10, 14)), i * 45 + rnd(40));
        left = 0.8;
        more = 2.2;
      };
      this.feed = (e) => {
        mid = e?.detail ? clamp(T.at(e).x, -92, 92) : 0;
        T.curious = null;
        T.busy = true;
        sprinkle(10);
      };
      T.onland = () => T.say('tick', 0.25, rnd(0.8, 1.4));
      if (this.eating) this.feed();
      T.hooks.push((dt) => {
        if (!this.eating) return;
        T.up(0.5);
        left -= dt;
        if (this.keep && (more -= dt) < 0) {
          mid = rnd(-70, 70);
          sprinkle(5);
        }
        if (left < 0 && !this.keep && !T.dots.some((d) => d.k === 2)) {
          T.busy = false;
          this.fed();
        }
      });
    }
  },
);
