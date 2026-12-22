// A goldfish: a bending spine, burst-and-coast swimming, and a short list of things it cares about.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  G = 1500;
class Fish {
  constructor(tank, o = {}) {
    Object.assign(
      this,
      {
        tank,
        v: 0,
        kind: 'orange',
        L: 60,
        z: 0,
        yaw: rnd() < 0.5 ? 0 : Math.PI,
        pitch: 0,
        roll: 0,
        speed: 0,
        vy: 0,
        turn: 0,
        bend: 0,
        phase: rnd(6),
        amp: 0.05,
        mode: 'wander',
        next: 0,
        fear: 0,
        pep: 1,
        home: null,
        seed: rnd(100),
      },
      o,
    );
    const v = tank.V[this.v];
    this.x ??= v.x + rnd(-0.5, 0.5) * v.hw;
    this.y ??= v.y;
    this.goal = { x: this.x, y: this.y, z: this.z };
    this.spine = new Float32Array(SP * 4);
    this.R = new Float32Array(9);
    this.pec = [0.6, 0.6];
    this.row = [0, 0];
    this.breath = 0;
    this.gape = 0;
    this.pose(0);
    if (tank.sheets > 1) {
      const n = Array(tank.sheets - 1).fill(0);
      for (const o of tank.fish) n[o.sheet - 1]++;
      this.sheet = 1 + n.indexOf(Math.min(...n));
    }
    tank.fish.push(this);
  }
  get vessel() {
    return this.tank.V[this.v];
  }
  get mouth() {
    return { x: this.x + this.R[0] * this.L * 0.34, y: this.y + this.R[1] * this.L * 0.34 - this.L * 0.02 };
  }
  go(x, y, speed = 160, z = 0) {
    this.mode = 'go';
    this.goal = { x, y, z };
    this.vmax = speed;
  }
  // dropped in from above
  drop(y, vx = 0) {
    this.y = y;
    this.mode = 'air';
    this.vup = -120;
    this.vx = vx;
    this.out = true;
    this.air = 0;
    this.jump = { to: this.v };
    this.pitch = -0.5;
    return this;
  }
  wander() {
    this.mode = 'wander';
    this.next = 0;
  }
  // the C-start: a hard bend away from the scare, then off
  startle(x, y, k = 1) {
    if (this.mode === 'air' || this.mode === 'net') return;
    this.fear = 1;
    const away = this.x >= x ? 1 : -1,
      v = this.vessel;
    this.kick = 0.09;
    this.goal = {
      x: clamp(this.x + away * v.hw * rnd(0.6, 1.2), v.x - v.hw * 0.7, v.x + v.hw * 0.7),
      y: clamp(this.y + (this.y >= y ? 1 : -1) * rnd(4, 14), v.y - v.hh * 0.6, v.level - this.L * 0.25),
      z: rnd(-0.4, 0.4) * v.hd,
    };
    if (this.mode !== 'go') {
      this.mode = 'dart';
      this.next = rnd(0.5, 0.9);
    }
    this.vmax = 420 * k;
  }
  // out of one bowl and into the next, over both rims
  leap(to, done) {
    const a = this.vessel,
      b = this.tank.V[to],
      x1 = b.x,
      y1 = b.level,
      apex = Math.max(a.cut, b.cut) + this.L * 0.36 + 6 + Math.abs(b.x - a.x) * 0.05;
    this.mode = 'crouch';
    this.next = 0.16;
    this.jump = { to, x1, y1, apex, done };
    this.goal = { x: a.x - Math.sign(b.x - a.x) * a.hw * 0.25, y: a.y - a.hh * 0.3, z: 0 };
    this.vmax = 260;
    this.kick = 0.1;
  }
  step(dt) {
    const { tank: T, L } = this,
      v = this.vessel;
    this.next -= dt;
    this.fear = Math.max(0, this.fear - dt * 0.8);
    const top = T.surf(v, this.x, this.z);
    if (this.mode === 'net') {
      this.amp = lerp(this.amp, 0.5, dt * 8);
      this.phase += dt * 34;
      this.bend = Math.sin(this.phase * 0.3) * 0.5;
      this.yaw += wrap((Math.cos(this.yaw) > 0 ? 0.5 : Math.PI - 0.5) - this.yaw) * dt * 5;
      this.pitch = lerp(this.pitch, 0.1, dt * 6);
      this.pose(dt);
      return;
    }
    if (this.mode === 'crouch') {
      if (this.next <= 0) {
        const j = this.jump,
          up = Math.sqrt(2 * G * Math.max(8, j.apex - this.y)),
          tt = up / G + Math.sqrt((2 * Math.max(4, j.apex - j.y1)) / G);
        this.mode = 'air';
        this.vx = (j.x1 - this.x) / tt;
        this.vup = up;
        this.out = false;
        this.air = 0;
      }
    }
    if (this.mode === 'air') {
      const j = this.jump;
      this.air += dt;
      this.vup -= G * dt;
      this.x += this.vx * dt;
      this.y += this.vup * dt;
      this.z = lerp(this.z, 0, dt * 14);
      const f = Math.cos(this.yaw),
        want = this.vx >= 0 ? 0 : Math.PI;
      this.yaw += wrap(want - this.yaw) * Math.min(1, dt * 22);
      this.pitch = lerp(this.pitch, clamp(Math.atan2(this.vup, Math.abs(this.vx) + 60), -1.25, 1.25), Math.min(1, dt * 20));
      this.amp = lerp(this.amp, 0.42, dt * 12);
      this.phase += dt * 42;
      this.bend = lerp(this.bend, 0, dt * 8);
      if (!this.out && this.y > v.level) {
        this.out = true;
        T.poke(v, this.x, 0, -9, 10);
        T.splash(v, this.x, 0, 9, 230);
        T.onsplash?.('out', this);
      }
      if (this.vup < 0 && this.out && this.y < T.V[j.to].level + L * 0.05) {
        this.v = j.to;
        const w = this.vessel;
        T.poke(w, this.x, 0, 13, 11);
        T.splash(w, this.x, 0, 14, 260);
        T.slosh(w, Math.sign(this.vx) * 0.25);
        T.onsplash?.('in', this);
        this.mode = 'go';
        this.speed = 200;
        this.vy = -170;
        this.goal = { x: w.x + Math.sign(this.vx) * w.hw * 0.3, y: w.y - w.hh * 0.25, z: 0 };
        this.vmax = 240;
        this.next = 0.5;
        this.after = 0.6;
        j.done?.();
      }
      this.pose(dt);
      return;
    }
    if (this.after > 0 && (this.after -= dt) <= 0) this.wander();
    const deep = top - v.floor,
      low = v.floor > -9e3 ? v.floor : v.y - v.hh;
    if (top - low < L * 0.3) {
      // not enough water left to stand up in
      this.mode = 'stranded';
      this.roll = lerp(this.roll, 1.15, dt * 4);
      this.pitch = lerp(this.pitch, 0, dt * 6);
      this.speed *= Math.exp(-dt * 4);
      this.vup = (this.vup || 0) - 700 * dt;
      this.y += this.vup * dt;
      const fl = low + L * 0.055 + 2;
      if (this.y < fl) {
        this.y = fl;
        this.vup = 0;
        if (this.next <= 0) {
          this.next = rnd(0.18, 0.75);
          this.vup = rnd(30, 85);
          this.flop = rnd() < 0.5 ? 1 : -1;
          T.onflop?.(this);
        }
      }
      this.flop = (this.flop || 0) * Math.exp(-dt * 5);
      this.bend = lerp(this.bend, this.flop * 1.3, dt * 18);
      this.phase += dt * 5;
      this.amp = lerp(this.amp, 0.06, dt * 4);
      this.contain(dt);
      this.pose(dt);
      return;
    }
    if (this.mode === 'stranded') {
      this.mode = 'wander';
      this.next = 0;
      this.vup = 0;
    }
    this.roll = lerp(this.roll, 0, dt * 4);
    // choose
    let g = this.goal,
      vmax = this.vmax || 60;
    const food = T.dots.filter((d) => d.k === 2 && d.i === this.v && !d.dead && -T.sd(v, d.x, d.y) > 4 && d.y < top + 26);
    if (food.length && this.mode !== 'go' && this.mode !== 'dart' && this.mode !== 'crouch') {
      const m = this.mouth;
      let best = 1e9,
        pick = null;
      for (const d of food) {
        const k = Math.hypot(d.x - m.x, (d.y - m.y) * 1.2) + (d.by && d.by !== this ? 70 : 0);
        if (k < best) {
          best = k;
          pick = d;
        }
      }
      pick.by = this;
      const s = Math.sign(pick.x - this.x) || 1;
      g = { x: pick.x - s * L * 0.31, y: Math.min(pick.y - L * 0.05, top - L * 0.1), z: pick.z };
      vmax = 190 * this.pep;
      if (Math.hypot(pick.x - m.x, pick.y - m.y) < 7 + L * 0.08) {
        pick.a = 0;
        pick.dead = true;
        this.gulp = 0.22;
        T.poke(v, pick.x, 0, 1.6, 5);
        T.bubble(m.x, m.y, this.z, rnd(0.8, 1.6), this.v);
        T.oneat?.(this, pick);
      }
      this.eating = 0.4;
    } else if (this.mode === 'wander' || (this.mode === 'dart' && this.next <= 0)) {
      if (this.mode === 'dart') {
        this.mode = 'wander';
        this.next = 0;
      }
      if (this.next <= 0) {
        this.next = rnd(1.4, 4.6);
        const h = this.home,
          span = Math.max(4, v.hw - L * 0.3),
          yl = low + L * 0.24,
          yh = Math.min(top - L * 0.22, v.y + v.hh - L * 0.2);
        this.goal = h
          ? { x: h.x + rnd(-h.r, h.r), y: h.y + rnd(-1, 1) * Math.min(h.r * 0.5, h.ry ?? 7), z: rnd(-0.3, 0.3) * v.hd }
          : { x: v.x + rnd(-1, 1) * span, y: yh > yl ? rnd(yl, yh) : (yl + yh) / 2, z: rnd(-0.55, 0.55) * v.hd };
        this.vmax = rnd(26, 62) * this.pep;
      }
      g = this.goal;
      vmax = this.vmax;
      const c = T.curious;
      if (c && !h1Busy(this) && this.fear <= 0) {
        g = { x: c.x - Math.sign(c.x - this.x || 1) * L * 0.32, y: clamp(c.y, low + L * 0.2, top - L * 0.2), z: v.hd * 0.35 };
        vmax = 75;
      }
    }
    // steer
    const dx = g.x - this.x,
      dz = g.z - this.z,
      dist = Math.hypot(dx, dz * 0.7),
      rest = dist < L * 0.1;
    const face = this.face ?? (Math.cos(this.yaw) >= 0 ? 1 : -1);
    let want = rest ? (face > 0 ? 0 : Math.PI) + Math.sin(T.t * 0.5 + this.seed) * 0.28 : Math.atan2(clamp(dz, -L * 0.5, L * 0.5) * 0.8, dx);
    if (this.stare) want = Math.PI / 2 + (this.x < v.x ? -0.72 : 0.72) + Math.sin(T.t * 0.7) * 0.1;
    let dy = wrap(want - this.yaw);
    if (Math.abs(dy) > 2.2) {
      const s = Math.sin(this.yaw + 0.001);
      dy = (Math.cos(this.yaw) > 0 ? 1 : -1) * Math.abs(dy);
      if (this.z > v.hd * 0.3) dy = -dy;
      if (Math.abs(this.turn) > 1.5) dy = Math.sign(this.turn) * Math.abs(dy);
    }
    const scared = this.kick > 0 || this.mode === 'dart' || vmax > 220;
    this.kick = Math.max(0, (this.kick || 0) - dt);
    const tw = clamp(dy * (scared ? 13 : 5), -1, 1) * Math.min(scared ? 15 : vmax > 120 ? 9 : 4.6, Math.abs(dy) * (scared ? 16 : 6));
    this.turn = lerp(this.turn, tw, Math.min(1, dt * (scared ? 22 : 8)));
    this.yaw = wrap(this.yaw + this.turn * dt);
    this.bend = lerp(this.bend, clamp(this.turn * 0.13, -1.25, 1.25), Math.min(1, dt * 16));
    const beat = this.mode === 'wander' && !this.eating ? 0.45 + 0.75 * Math.max(0, Math.sin(T.t * 2.3 + this.seed)) : 1;
    const line = Math.max(0, Math.cos(dy));
    const sp = rest ? 0 : Math.min(vmax * beat, dist * (scared ? 7 : 3.2)) * line * line;
    const push = Math.max(0, sp - this.speed);
    this.speed = lerp(this.speed, sp, Math.min(1, dt * (sp > this.speed ? (scared ? 16 : 5) : scared ? 5 : 1.9)));
    this.eating = Math.max(0, (this.eating || 0) - dt);
    this.vy = lerp(
      this.vy,
      clamp((g.y - this.y) * 3.2, -vmax * 0.8 - 12, vmax * 0.8 + 12) + Math.sin(T.t * 1.3 + this.seed) * 1.6,
      Math.min(1, dt * (scared ? 12 : 4)),
    );
    this.pitch = lerp(
      this.pitch,
      clamp(Math.atan2(this.vy, Math.max(this.speed, 46)) * 0.8 + (this.eating ? 0.28 : 0), -0.75, 0.8),
      Math.min(1, dt * 7),
    );
    this.x += Math.cos(this.yaw) * Math.cos(this.pitch * 0.5) * this.speed * dt;
    this.z += Math.sin(this.yaw) * this.speed * dt;
    this.y += this.vy * dt;
    const drive = clamp(push / 90, 0, 1);
    this.amp = lerp(this.amp, 0.05 + drive * 0.34 + clamp((this.speed / L) * 0.055, 0, 0.26), Math.min(1, dt * 9));
    this.phase += dt * (3.4 + drive * 16 + (this.speed / L) * 6.5);
    if (this.mode === 'wander' && !this.home)
      for (const o of T.fish)
        if (o !== this && o.v === this.v && o.mode === 'wander') {
          const a = (this.x - o.x) / (L * 0.8),
            b = (this.y - o.y) / (L * 0.42),
            q = 1 - a * a - b * b;
          if (q > 0) {
            this.y += (this.y >= o.y ? 1 : -1) * q * 26 * dt;
            this.z += (this.z >= o.z ? 1 : -1) * q * 20 * dt;
          }
        } // give each other room
    const nearTop = top - this.y;
    if (nearTop < L * 0.32 && this.speed > 25) T.poke(v, this.x, this.z, this.speed * dt * 0.035, 9);
    this.contain(dt);
    this.pose(dt);
  }
  contain(dt) {
    const T = this.tank,
      v = this.vessel,
      L = this.L;
    for (let it = 0; it < 2; it++)
      for (const [k, m] of [
        [0.33, L * 0.085],
        [0, L * 0.185],
        [-0.34, L * 0.12],
      ]) {
        const x = this.x + Math.cos(this.yaw) * L * k,
          y = this.y + Math.sin(this.pitch) * L * k,
          d = -T.sd(v, x, y),
          need = m + 2.5 + (v.re >= v.hh && v.hw === v.hh ? v.hh * 0.07 : k && v.re < v.hh ? v.re * 0.4 : 0);
        if (d < need && y < v.cut) {
          const e = 1,
            gx = T.sd(v, x + e, y) - T.sd(v, x - e, y),
            gy = T.sd(v, x, y + e) - T.sd(v, x, y - e),
            l = Math.hypot(gx, gy) || 1;
          this.x -= (gx / l) * (need - d);
          this.y -= (gy / l) * (need - d);
        }
        const z = this.z + Math.sin(this.yaw) * L * k,
          zm = Math.max(0, T.zf(v, Math.max(d, need)) - L * 0.09 - 2);
        if (Math.abs(z) > zm) this.z -= (z - Math.sign(z) * zm) * 0.8;
      }
    if (this.mode === 'stranded' || this.mode === 'net' || this.mode === 'crouch') return;
    const hi = T.surf(v, this.x, this.z) - L * (0.13 - (this.eating ? 0.05 : 0));
    if (this.y > hi) {
      this.y = hi;
      this.vy = Math.min(0, this.vy);
    }
    const lo = v.floor + L * 0.23;
    if (this.y < lo) {
      this.y = Math.min(lo, hi);
      this.vy = Math.max(0, this.vy);
    }
  }
  pose(dt) {
    const { L, spine: S } = this,
      n = SP - 1,
      ang = (s) =>
        this.bend * (0.42 - s) * 1.5 -
        this.amp * (0.05 + 1.25 * s * s) * Math.sin(5.4 * s - this.phase) -
        this.amp * 0.1 * Math.sin(-this.phase + 1.2);
    let x = 0,
      z = 0;
    const px = [],
      pz = [];
    for (let i = 0; i <= n; i++) {
      const a = ang(i / n);
      S[i * 4 + 2] = Math.sin(a);
      S[i * 4 + 3] = Math.cos(a);
      px.push(x);
      pz.push(z);
      const b = ang((i + 0.5) / n);
      x -= (Math.cos(b) * L) / n;
      z -= (Math.sin(b) * L) / n;
    }
    const c = 0.35 * n,
      i0 = c | 0,
      f = c - i0,
      cx = lerp(px[i0], px[i0 + 1], f),
      cz = lerp(pz[i0], pz[i0 + 1], f);
    for (let i = 0; i <= n; i++) {
      S[i * 4] = px[i] - cx;
      S[i * 4 + 1] = pz[i] - cz;
    }
    const cy = Math.cos(this.yaw),
      sy = Math.sin(this.yaw),
      cp = Math.cos(this.pitch),
      sp = Math.sin(this.pitch),
      fx = cy * cp,
      fy = sp,
      fz = sy * cp;
    let ux = -cy * sp,
      uy = cp,
      uz = -sy * sp,
      sx = -sy,
      syy = 0,
      sz = cy;
    const cr = Math.cos(this.roll * (sz >= 0 ? 1 : -1)),
      sr = Math.sin(this.roll * (sz >= 0 ? 1 : -1));
    const u2 = [ux * cr + sx * sr, uy * cr + syy * sr, uz * cr + sz * sr],
      s2 = [sx * cr - ux * sr, syy * cr - uy * sr, sz * cr - uz * sr];
    this.R.set([fx, fy, fz, ...u2, ...s2]);
    // paired fins row when it hovers and fold back against the body at speed; gills and mouth breathe together
    const idle = clamp(1 - this.speed / 90, 0.1, 1),
      w = this.tank.t * (2.3 + this.fear * 5) + this.seed;
    for (const i of [0, 1]) {
      const q = w + i * 2.4;
      this.pec[i] = 0.3 + idle * (0.52 + 0.34 * Math.sin(q)) + this.fear * 0.3;
      this.row[i] = idle * 0.55 * Math.cos(q);
    }
    const br = this.tank.t * (3.2 + this.fear * 6 + this.speed * 0.02) + this.seed * 3;
    this.breath = 0.5 + 0.5 * Math.sin(br);
    const want =
      this.mode === 'air' || this.mode === 'net' || this.mode === 'stranded'
        ? 0.8 + 0.4 * Math.sin(br * 1.7)
        : this.gulp > 0
          ? 1.8
          : 0.3 + 0.3 * Math.sin(br + 1.4);
    if (this.gulp > 0) this.gulp -= dt;
    this.gape = lerp(this.gape, want, Math.min(1, dt * 18));
  }
}
const h1Busy = (f) => f.eating > 0;
