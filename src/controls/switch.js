// An on/off switch. The fish is the thumb.
const { Control, Fish, pill, rnd, scene } = AquaTank;
AquaTank.define(
  'switch',
  class extends Control {
    static W = 148;
    static H = 64;
    static art = ['orange'];
    static watch = ['checked'];
    static props = ['checked'];
    static html = '<button type="button" role="switch" data-main><span class="flat"><i></i></span></button>';
    static css = `
button { position: relative; display: block; width: 100%; height: 100%; border-radius: 32px; }
button:focus-visible { outline: none; } button:focus-visible::after { content: ''; position: absolute; inset: -10px; border: 3px solid var(--focus); border-radius: 42px; }
.flat i { width: 40px; height: 40px; top: 12px; left: 12px; } [aria-checked=true] .flat i { left: 96px; } [aria-checked=false] .flat { filter: saturate(.3); }`;
    on = false;
    build() {
      this.$('button').addEventListener('click', (e) => {
        e.stopPropagation();
        this.press();
      });
      addEventListener('aquatank-night', (e) => {
        if (this.isConnected && this.hasAttribute('lights')) this.set(e.detail < 0.5);
      });
    }
    press() {
      this.set(!this.on);
      this.T?.say('dart', 0.8, this.on ? 1.1 : 0.95);
      this.T?.say(this.on ? 'on' : 'off', 0.5);
      if (this.hasAttribute('lights')) AquaTank.night = this.on ? 0 : 1;
      this.fire('input', { checked: this.on });
      this.fire('change', { checked: this.on });
    }
    get checked() {
      return this.on;
    }
    set checked(v) {
      this.set(!!v);
      if (this.hasAttribute('lights')) AquaTank.night = v ? 0 : 1;
    }
    get value() {
      return this.text('value', 'on');
    }
    set value(v) {
      this.setAttribute('value', v);
    }
    // if the page has already chosen day or night, a lights switch follows it instead of deciding
    reset() {
      if (this.hasAttribute('lights') && scene.chosen && !this.made) this.set(AquaTank.night < 0.5);
      else this.checked = this.hasAttribute('checked');
      this.made = true;
    }
    changed(n) {
      if (n === 'checked') this.reset();
    }
    set(v) {
      if (v === this.on) return this.show();
      this.on = v;
      this.show();
      this.swim?.(true);
    }
    show() {
      const b = this.$('button');
      b.setAttribute('aria-checked', this.on);
      b.setAttribute('aria-label', this.said('Switch'));
      this.internals.setFormValue(this.on ? this.value : null);
    }
    make() {
      const T = this.tank(this.$('button'), { shy: true, vessels: [pill(148, 64, 15)] }),
        at = () => (this.on ? 37 : -37),
        f = new Fish(T, { L: 58, x: at(), y: -4, yaw: this.on ? 0 : Math.PI, face: this.on ? 1 : -1 });
      this.swim = (kick) => {
        f.go(at(), -4 + rnd(-2, 2), 380);
        f.face = this.on ? 1 : -1;
        if (kick) {
          f.kick = 0.08;
          T.slosh(T.V[0], this.on ? -0.5 : 0.5);
          T.up(2);
        }
      };
      this.swim();
    }
  },
);
