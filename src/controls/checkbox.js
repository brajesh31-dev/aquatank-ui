// A checkbox. A moss ball sinks when the job is waiting and floats when it is done.
const { Control, rnd } = AquaTank;
AquaTank.define(
  'checkbox',
  class extends Control {
    static art = ['marimo'];
    static watch = ['checked'];
    static props = ['checked'];
    static html =
      '<label><span class="cube"><span class="flat"><i></i></span><input type="checkbox" data-main></span><span class="text"><slot></slot></span></label>';
    static css = `
label { display: flex; align-items: center; gap: 20px; cursor: pointer; padding: 7px 0; } .text { font-size: 18px; transition: color .3s; } label:has(:checked) .text { color: var(--soft); }
.cube { position: relative; width: 50px; height: 50px; flex: none; border-radius: 11px; } input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; } .cube:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 5px; border-radius: 12px; }
.flat i { width: 20px; height: 20px; left: 15px; top: 25px; background: #4c8a2c; } .cube:has(:checked) .flat i { top: 8px; }`;
    build() {
      const i = (this.inp = this.$('input'));
      i.addEventListener('change', (e) => {
        e.stopPropagation();
        this.show();
        this.float?.(true);
        this.fire('input', { checked: this.checked });
        this.fire('change', { checked: this.checked });
      });
      i.addEventListener('input', (e) => e.stopPropagation());
    }
    press() {
      this.inp.click();
    }
    get checked() {
      return this.inp.checked;
    }
    set checked(v) {
      if (this.inp.checked !== !!v) {
        this.inp.checked = !!v;
        this.float?.();
      }
      this.show();
    }
    get value() {
      return this.text('value', 'on');
    }
    set value(v) {
      this.setAttribute('value', v);
    }
    reset() {
      this.checked = this.hasAttribute('checked');
    }
    changed(n) {
      if (n === 'checked') this.reset();
    }
    show() {
      const own = this.getAttribute('label') || (this.textContent.trim() ? '' : this.said('Checkbox'));
      if (own) this.inp.setAttribute('aria-label', own);
      else this.inp.removeAttribute('aria-label');
      this.internals.setFormValue(this.checked ? this.value : null);
    }
    make() {
      const inp = this.inp,
        T = this.tank(this.$('.cube'), {
          shy: true,
          eye: [0, 70],
          pad: { l: 40, r: 46, t: 40, b: 46 },
          vessels: [{ x: 0, y: 0, hw: 25, hh: 25, r: 11, re: 10, hd: 20, cut: 21, level: 13 }],
        }),
        v = T.V[0],
        b = { mode: 0, x: rnd(-3, 3), y: inp.checked ? 5 : -9.5, z: 0, w: 20, h: 20, a: rnd(6) },
        own = rnd(6);
      T.things.push(b);
      let vy = 0,
        w = 0,
        fizz = 0;
      this.float = (loud) => {
        const on = inp.checked;
        fizz = on ? 0.9 : 0;
        w = (on ? 1 : -1) * rnd(1.4, 2.6);
        vy = on ? 24 : -8;
        if (loud) T.say(on ? 'fizz' : 'sink', 0.7, rnd(0.92, 1.1));
        T.up(3);
      };
      T.tick = (dt) => {
        const on = inp.checked,
          top = T.surf(v, b.x) - 6.5,
          goal = on ? top + Math.sin(T.t * 1.4 + own) * 0.5 : -9.5;
        vy += ((goal - b.y) * (on ? 34 : 26) - vy * 6.4) * dt;
        b.y = Math.max(-10, b.y + vy * dt);
        b.a += w * dt;
        w *= Math.exp(-dt * 1.1);
        b.x += (Math.sin(T.t * 0.7 + own * 2) * 3.5 - b.x) * dt;
        if (Math.abs(b.y - top) < 6 && Math.abs(vy) > 8) T.poke(v, b.x, 0, -vy * dt * 0.5, 8);
        fizz -= dt;
        if (fizz > 0 && rnd() < dt * 34) T.bubble(b.x + rnd(-8, 8), b.y + rnd(-4, 8), rnd(2, 12), rnd(0.6, 1.4));
        else if (on && rnd() < dt * 0.5) T.bubble(b.x + rnd(-7, 7), b.y + 4, 8, 0.7);
      };
    }
  },
);
