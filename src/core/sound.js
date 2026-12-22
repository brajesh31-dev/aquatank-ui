// ---- src/core/sound.js
// Recorded water and glass: short cues, and three running loops (scraping, pouring, draining).
// Nothing is decoded until the first tap or key press, because a browser will not play before that.
const cuts = {},
  buf = {},
  beds = {},
  heard = {};
let ac, bus;
const bytes = async (uri) => {
  if (!uri.startsWith('data:')) return (await fetch(uri)).arrayBuffer();
  const s = atob(uri.slice(uri.indexOf(',') + 1)),
    a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a.buffer;
};
const decode = () => {
  if (ac)
    for (const n in cuts)
      if (!(n in buf)) {
        buf[n] = null;
        bytes(cuts[n])
          .then((b) => ac.decodeAudioData(b))
          .then(
            (b) => (buf[n] = b),
            () => {},
          );
      }
};
function wakeSound() {
  if (scene.muted) return;
  if (!ac) {
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return;
    }
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    bus = ac.createGain();
    bus.gain.value = 0.8;
    bus.connect(comp).connect(ac.destination);
  }
  decode();
  if (ac.state === 'suspended') ac.resume();
}
const chain = (b, loop) => {
  const s = ac.createBufferSource(),
    v = ac.createGain(),
    p = ac.createStereoPanner();
  s.buffer = b;
  s.loop = loop;
  s.connect(v).connect(p).connect(bus);
  return { s, v, p };
};
const sound = {
  // one short cue: name, loudness, left to right, speed
  play(n, g = 1, pan = 0, rate = 1) {
    if (scene.muted || !ac || !buf[n]) return;
    const t = ac.currentTime;
    if (t - (heard[n] || 0) < 0.045) return;
    heard[n] = t;
    const c = chain(buf[n], false);
    c.s.playbackRate.value = rate;
    c.v.gain.value = g;
    c.p.pan.value = pan;
    c.s.start();
  },
  // a loop that is told its loudness every frame; it starts and stops itself. `who` keeps two controls on one page apart
  bed(n, g, pan = 0, rate = 1, who = '') {
    if (!ac || !buf[n]) return;
    const k = n + who;
    let b = beds[k];
    if (scene.muted) g = 0;
    if (!b) {
      if (g < 0.01) return;
      b = beds[k] = chain(buf[n], true);
      b.v.gain.value = 0;
      b.s.start(0, Math.random() * buf[n].duration);
    }
    b.v.gain.setTargetAtTime(g, ac.currentTime, 0.05);
    b.s.playbackRate.setTargetAtTime(rate, ac.currentTime, 0.1);
    b.p.pan.value = pan;
    if (g < 0.004) {
      b.s.stop(ac.currentTime + 0.4);
      delete beds[k];
    }
  },
};
