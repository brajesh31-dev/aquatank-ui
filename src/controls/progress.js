// Progress as water filling a bowl. The stream runs while there is more to come.
const { Control, Fish, bowl, clamp, lerp, rnd } = AquaTank,
  R = 60;
AquaTank.define(
  'progress',
  class extends Control {
    static W = 120;
    static H = 120;
    static art = ['calico', 'gravel'];
    static watch = ['value', 'max'];
    static props = ['value', 'max'];
    static html = '<div class="glass" role="progressbar" aria-valuemin="0"><span class="flat"><i></i></span></div>';
    static css =
      '.glass { position: absolute; inset: 0; border-radius: 50%; } .flat i { inset: auto 0 0; height: calc(var(--p, 0) * 100%); border-radius: 0; background: color-mix(in srgb, #2b7d86 var(--k), #6fb7b8); }';
    v = 0;
    since = 9;
    get max() {
      return this.num('max', 100) || 100;
    }
    set max(v) {
      this.setAttribute('max', v);
    }
    get value() {
      return this.v;
    }
    set value(v) {
      v = clamp(+v || 0, 0, this.max);
      if (v === this.v) return this.show();
      const full = v >= this.max;
      this.v = v;
      this.since = 0;
      this.show();
      this.T?.up(6);
      if (!this.tanks.length && full) this.fire('complete');
    }
    reset() {
      this.value = this.num('value', 0);
    }
    changed() {
      this.reset();
    }
    show() {
      const g = this.$('.glass');
      g.setAttribute('aria-valuemax', this.max);
      g.setAttribute('aria-valuenow', this.v);
      g.setAttribute('aria-label', this.said('Progress'));
      this.stage.style.setProperty('--p', this.v / this.max);
    }
    make() {
      const T = this.tank(this.$('.glass'), {
          shy: true,
          eye: [0, 110],
          pad: { l: 44, r: 62, t: 80, b: 62 },
          vessels: [bowl(R, { cut: R * 0.7, level: lerp(-R * 0.22, R * 0.5, this.v / this.max), floor: -R * 0.66 })],
        }),
        v = T.V[0],
        f = new Fish(T, { L: 44, kind: 'calico', y: -30 }),
        jet = { mode: 3, x: -12, y: R + 90, z: 4, w: 7, h: 60, dry: true, off: true };
      T.things.push(jet);
      T.hush = () => T.bed('pour', 0);
      let p = this.v / this.max,
        lvl = v.level,
        loud = 0,
        fall = 999,
        done = p >= 1;
      T.tick = (dt) => {
        const q = this.v / this.max;
        this.since += dt;
        if (q < p) p = Math.max(q, p - dt * 1.6);
        else p = Math.min(q, p + dt * Math.max(0.12, (q - p) * 1.4));
        if (p < 1) done = false;
        const run = p < 1 && (q - p > 0.002 || (q > 0 && this.since < 1.4));
        if (run) T.up(1.5);
        if (p >= 1 && !done) {
          done = true;
          f.go(24, 8, 260);
          setTimeout(() => f.go(-20, -6, 260), 420);
          setTimeout(() => f.wander(), 950);
          T.say('done', 0.6);
          T.up(3);
          this.fire('complete');
        }
        const goal = lerp(-R * 0.22, R * 0.5, p);
        lvl = goal < lvl - 2 ? lvl - dt * 130 : goal;
        v.level = lvl;
        fall = run ? 0 : fall + dt * 620;
        jet.off = fall > 170;
        jet.y = R + 92 - fall;
        jet.h = Math.max(0, jet.y - T.surf(v, jet.x));
        if (jet.h <= 1) jet.off = true;
        if (run) {
          T.poke(v, jet.x, 4, dt * 46, 6);
          if (rnd() < dt * 42) T.bubble(jet.x + rnd(-5, 5), lvl - rnd(3, 16), 6 + rnd(-6, 6), rnd(0.7, 1.9));
          if (rnd() < dt * 12) T.splash(v, jet.x, 4, 1, 95);
        }
        loud = lerp(loud, run ? 1 : 0, dt * 7);
        T.bed('pour', loud * 0.3, 0.8 + p * 0.5);
      };
    }
  },
);
