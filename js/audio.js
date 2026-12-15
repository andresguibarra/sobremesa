// Sonido sintetizado con WebAudio: no hay archivos que descargar.
let ctx, master, noiseBuf;
let muted = false;
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 1; }
export function isMuted() { return muted; }
export function initAudio() {
  // En iPhone, con el teclado en silencio Web Audio no suena salvo que se pida modo "playback".
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { }
  if (ctx) { if (ctx.state !== 'running') ctx.resume?.(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  ctx.resume?.();
  // truco para iOS viejos: un <audio> silencioso destraba la salida de sonido
  try { const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='); a.setAttribute('playsinline', ''); a.play().catch(() => { }); } catch { }
  master = ctx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ctx.destination);
  const unlock = () => { if (ctx.state !== 'running') ctx.resume(); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); let b = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; d[i] = w; }
  ambience();
}
const now = () => ctx.currentTime;
function env(g, a, peak, dec, t = now()) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function noise(dur, filter, freq, q = 1, peak = .5, a = .005, t = now()) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = filter; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, a, peak, dur, t);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + a + dur + .05);
  return f;
}
function tone(type, f0, f1, dur, peak = .3, a = .005, t = now()) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  const g = ctx.createGain(); env(g, a, peak, dur, t); o.connect(g).connect(master); o.start(t); o.stop(t + a + dur + .05);
  return o;
}
function ambience() {
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o1.type = o2.type = 'sawtooth'; o1.frequency.value = 55; o2.frequency.value = 55.7; f.type = 'lowpass'; f.frequency.value = 140; g.gain.value = .035;
  o1.connect(f); o2.connect(f); f.connect(g).connect(master); o1.start(); o2.start();
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 400; const ng = ctx.createGain(); ng.gain.value = .02;
  s.connect(nf).connect(ng).connect(master); s.start();
  setInterval(() => { if (Math.random() < .5) noise(.02, 'highpass', 3000, 1, .04 + Math.random() * .05); }, 220);
}

export const sfx = {
  tick() { if (!ctx) return; tone('square', 1800, 1500, .03, .06); },
  whoosh() { if (!ctx) return; const f = noise(.35, 'bandpass', 600, 2, .3, .08); f.frequency.exponentialRampToValueAtTime(3000, now() + .35); },
  lever() { if (!ctx) return; tone('triangle', 220, 120, .25, .2); noise(.15, 'bandpass', 1500, 3, .15); },
  chop() {
    if (!ctx) return;
    tone('sine', 110, 35, .5, .9); tone('triangle', 1250, 1180, .9, .12, .001); tone('triangle', 2210, 2150, .7, .06, .001);
    noise(.25, 'lowpass', 1800, 1, .6); noise(.12, 'highpass', 4000, 1, .2);
    setTimeout(() => this.splat(), 60);
  },
  splat() { if (!ctx) return; for (let i = 0; i < 4; i++) noise(.12 + Math.random() * .1, 'lowpass', 500 + Math.random() * 700, 2, .35, .004, now() + i * .07 + Math.random() * .04); },
  scream(high = false) {
    if (!ctx) return;
    const t = now(), o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'sawtooth'; const base = high ? 700 : 430;
    o.frequency.setValueAtTime(base * .8, t); o.frequency.linearRampToValueAtTime(base * 1.25, t + .15); o.frequency.exponentialRampToValueAtTime(base * .45, t + 1.4);
    lfo.frequency.value = 7; lg.gain.value = 18; lfo.connect(lg).connect(o.frequency);
    const g = ctx.createGain(); env(g, .04, .22, 1.4, t);
    const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.frequency.value = 800; f2.frequency.value = 1200; f1.Q.value = f2.Q.value = 5;
    o.connect(f1).connect(g); o.connect(f2).connect(g); g.connect(master);
    o.start(t); lfo.start(t); o.stop(t + 1.6); lfo.stop(t + 1.6);
  },
  ding() { if (!ctx) return; tone('sine', 1320, 1320, .5, .35); tone('sine', 2640, 2640, .3, .1); },
  buzz() { if (!ctx) return; tone('sawtooth', 90, 80, .4, .25); },
  heartbeat(rate = 1) { if (!ctx) return; tone('sine', 70, 40, .15, .5); setTimeout(() => tone('sine', 65, 38, .15, .35), 180 / rate); },
  boom() { if (!ctx) return; noise(1.6, 'lowpass', 900, 1, .9, .003); tone('sine', 90, 25, 1.4, .9); noise(.3, 'highpass', 2500, 1, .3); },
  clap() { if (!ctx) return; noise(.08, 'bandpass', 1400, 1.5, .4); },
  slam() { if (!ctx) return; tone('sine', 140, 50, .25, .7); noise(.15, 'lowpass', 900, 1, .5); },
  pew() { if (!ctx) return; tone('square', 1400, 200, .18, .12); },
  lock() { if (!ctx) return; tone('triangle', 660, 880, .08, .15); },
  win() { if (!ctx) return;[523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, .4, .2, .01, now() + i * .14)); },
  lose() { if (!ctx) return;[392, 330, 262, 196].forEach((f, i) => tone('sawtooth', f, f * .98, .4, .1, .01, now() + i * .18)); },
};
