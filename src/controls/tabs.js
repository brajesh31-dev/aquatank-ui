// Two or three tabs. One fish, one bowl each, and it leaps to the one you pick.
const { Control, Fish, bowl } = AquaTank,
  R = 43,
  STEP = 126;
AquaTank.define(
  'tabs',
  class extends Control {
    static W = 378;
    static H = 136;
    static art = ['orange', 'plant', 'gravel'];
    static watch = ['tabs', 'value'];
    static props = ['value', 'tabs'];
    static html = '<div class="row" role="tablist"></div>';
    static css = `
.row { position: absolute; inset: 0; display: flex; } button { position: relative; flex: 1; display: flex; align-items: flex-end; justify-content: center; color: var(--soft); border-radius: 22px; transition: color .2s; white-space: nowrap; } [aria-selected=true] { color: var(--ink); font-weight: 600; } button:focus-visible { outline-offset: 4px; }
.flat { inset: 12px 20px auto; height: 86px; border-radius: 50%; } .flat i { width: 34px; height: 34px; left: 26px; top: 26px; transform: scale(0); } [aria-selected=true] .flat i { transform: none; }`;
    i = 0;
    names = [];
    build() {
      this.$('.row').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        e.stopPropagation();
        this.pick(+b.dataset.i);
      });
      this.$('.row').addEventListener('keydown', (e) => {
        const n = this.names.length,
          d = { ArrowRight: this.i + 1, ArrowLeft: this.i - 1 + n, Home: 0, End: n - 1 }[e.key];
        if (d === undefined) return;
        e.preventDefault();
        this.pick(d % n);
        this.$$('button')[this.i].focus();
      });
    }
    get tabs() {
      return this.names;
    }
    set tabs(v) {
      this.setAttribute('tabs', [].concat(v).join(','));
    }
    get value() {
      return this.i;
    }
    set value(v) {
      const i = Math.max(0, Math.min(this.names.length - 1, Math.round(+v || 0)));
      if (i !== this.i) {
        this.i = i;
        this.leap?.();
      }
      this.show();
    }
    get label() {
      return this.names[this.i];
    }
    pick(i) {
      if (i === this.i || this.off) return;
      this.value = i;
      const d = { value: this.i, label: this.label };
      this.fire('input', d);
      this.fire('change', d);
    }
    reset() {
      this.list();
      this.value = this.num('value', 0);
    }
    changed(n) {
      if (n === 'value') this.value = this.num('value', 0);
      if (n === 'tabs') {
        this.list();
        if (this.isConnected) {
          this.disconnectedCallback();
          this.connectedCallback();
        }
      }
    }
    list() {
      this.names = this.text('tabs', 'One,Two,Three')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3);
      this.i = Math.min(this.i, this.names.length - 1);
      this.wide = this.names.length * STEP;
      this.style.maxWidth = this.stage.style.width = this.wide + 'px';
      this.$('.row').replaceChildren(
        ...this.names.map((s, i) => {
          const b = document.createElement('button'),
            f = document.createElement('span');
          f.className = 'flat';
          f.append(document.createElement('i'));
          b.type = 'button';
          b.dataset.i = i;
          b.dataset.main = '';
          b.setAttribute('role', 'tab');
          b.append(f, s);
          return b;
        }),
      );
    }
    show() {
      this.$('.row').setAttribute('aria-label', this.said('Tabs'));
      this.$$('button').forEach((b, k) => {
        b.setAttribute('aria-selected', k === this.i);
        b.tabIndex = k === this.i ? 0 : -1;
      });
      this.internals.setFormValue(this.label ?? null);
    }
    make() {
      const n = this.names.length,
        at = (i) => (i - (n - 1) / 2) * STEP,
        T = this.tank(this.$('.row'), {
          shy: true,
          sheets: 2,
          eye: [0, 100],
          pad: { l: 44, r: 66, t: 86, b: 24 },
          vessels: this.names.map((_, i) => bowl(R, { x: at(i), y: 14, cut: 14 + R * 0.68, level: 14 + R * 0.42, floor: 14 - R * 0.62 })),
        });
      T.things.push({ mode: 1, tex: 'plant', x: at(0) + 16, y: -22, z: -12, w: 22, h: 42, a: 3, v: 0 });
      if (n > 1) T.things.push({ mode: 1, tex: 'plant', x: at(n - 1) - 18, y: -22, z: -14, w: 26, h: 48, a: -3, v: n - 1 });
      const f = new Fish(T, { L: 41, v: this.i, x: at(this.i), y: 12 });
      let pend = false;
      const hop = () => {
        if (f.v !== this.i)
          f.leap(this.i, () => {
            if (pend) {
              pend = false;
              setTimeout(hop, 220);
            }
          });
      };
      this.leap = () => {
        T.up(3);
        if (f.mode === 'air' || f.mode === 'crouch') pend = true;
        else hop();
      };
    }
  },
);
