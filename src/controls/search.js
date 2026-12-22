// A search field. The fish reads along with the cursor.
const { Control, Fish, pill, rnd } = AquaTank;
AquaTank.define(
  'search',
  class extends Control {
    static W = 360;
    static H = 58;
    static art = ['orange'];
    static watch = ['value', 'placeholder'];
    static props = ['value'];
    static html =
      '<div class="glass"><span class="flat"></span><input type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" data-main></div>';
    static css = `
.glass { position: absolute; inset: 0; border-radius: 29px; } .glass:has(:focus-visible)::after { content: ''; position: absolute; inset: -10px; border: 3px solid var(--focus); border-radius: 40px; pointer-events: none; }
input { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; border-radius: 29px; background: none; outline: none; padding: 8px 74px 0 26px; font-size: 19px; appearance: none; color: color-mix(in srgb, #f1fbfa var(--k), #0b2f33); caret-color: var(--focus); }
input::placeholder { color: color-mix(in srgb, #a9cfd1 var(--k), #2b5a5d); opacity: 1; } input::-webkit-search-cancel-button { display: none; }`;
    build() {
      const i = (this.inp = this.$('input'));
      i.addEventListener('input', (e) => {
        e.stopPropagation();
        this.show();
        this.read?.(e.inputType?.startsWith('delete'));
        this.fire('input', { value: this.value });
      });
      i.addEventListener('change', (e) => {
        e.stopPropagation();
        this.fire('change', { value: this.value });
      });
      i.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        this.lap?.();
        this.fire('search', { value: this.value });
      });
      i.addEventListener('focus', () => this.follow?.(230));
      i.addEventListener('blur', () => this.rest?.());
    }
    get value() {
      return this.inp.value;
    }
    set value(v) {
      this.inp.value = v ?? '';
      this.show();
    }
    reset() {
      this.value = this.text('value', '');
    }
    changed(n) {
      if (n === 'value') this.reset();
    }
    show() {
      this.inp.placeholder = this.text('placeholder', 'Search');
      this.inp.setAttribute('aria-label', this.said('Search'));
      this.internals.setFormValue(this.inp.value);
    }
    make() {
      const inp = this.inp,
        T = this.tank(this.$('.glass'), { shy: true, vessels: [pill(360, 58, 17)] }),
        f = new Fish(T, { L: 46, x: 120, y: -4, yaw: Math.PI }),
        m = document.createElement('canvas').getContext('2d'),
        home = { x: 118, y: -4, r: 26 };
      f.home = home;
      const caret = () => {
        m.font = getComputedStyle(inp).font;
        if (!inp.value) return Math.min(80, -180 + 26 + m.measureText(inp.placeholder).width);
        return Math.min(80, -180 + 26 + m.measureText(inp.value.slice(0, inp.selectionStart ?? undefined)).width);
      };
      this.follow = (sp) => {
        f.go(caret() + 38, -3, sp, 4);
        f.face = -1;
        T.up(2);
      };
      this.rest = () => {
        f.face = null;
        f.wander();
        f.home = home;
        T.up(2);
      };
      this.read = (del) => {
        this.follow(260);
        T.poke(T.V[0], caret(), 0, del ? -1.6 : 1.8, 8);
        T.bubble(caret() + rnd(2, 8), rnd(-10, 0), 14, rnd(0.8, 1.6));
        T.say('tick', 0.4, del ? 0.8 : rnd(1, 1.35));
      };
      this.lap = () => {
        f.face = null;
        f.go(-130, -4, 420);
        T.say('dart', 0.8);
        T.up(4);
        T.slosh(T.V[0], 0.4);
        setTimeout(() => {
          f.go(130, -4, 420);
          T.slosh(T.V[0], -0.4);
        }, 620);
        setTimeout(() => (this.root.activeElement === inp ? this.follow(200) : this.rest()), 1500);
      };
    }
  },
);
