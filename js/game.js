// Lógica del anfitrión (autoritativa). Corre solo en el navegador del que crea la sala.
import { COLORS, BOT_NAMES, MAX_PLAYERS, GESTURES, canGesture } from './data.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const BEATS = { piedra: 'tijera', papel: 'piedra', tijera: 'papel' };
const BOT_FINGER_ORDER = [4, 3, 0, 1, 2]; // los bots cuidan el mayor hasta el final

export class Game {
  constructor(send) {
    this.send = send; // send(toId|null, msg): null = a todos
    this.players = [];
    this.phase = 'lobby';
    this.round = 0;
    this.rid = 0;
    this.timers = [];
    this.lastGames = [];
  }

  // ---------- jugadores ----------
  addPlayer(id, name, bot = false) {
    if (this.phase !== 'lobby' || this.players.length >= MAX_PLAYERS) return false;
    if (this.players.find(p => p.id === id)) return true;
    const used = new Set(this.players.map(p => p.color));
    const color = COLORS.find(c => !used.has(c)) || pick(COLORS);
    if (bot) {
      const usedN = new Set(this.players.map(p => p.name));
      name = BOT_NAMES.find(n => !usedN.has(n)) || 'Bot ' + this.players.length;
    }
    this.players.push({ id, name: (name || 'Sin nombre').slice(0, 14), color, fingers: [1, 1, 1, 1, 1], bot, out: false });
    this.feed(`${this.players.at(-1).name} se sentó a la mesa`);
    this.sync();
    return true;
  }
  addBot() { this.addPlayer('bot-' + Math.random().toString(36).slice(2, 7), '', true); }
  removePlayer(id) {
    const p = this.players.find(p => p.id === id);
    if (!p) return;
    if (this.phase === 'lobby') this.players = this.players.filter(x => x !== p);
    else { p.bot = true; p.name += ' (bot)'; }
    this.feed(`${p.name.replace(' (bot)', '')} se fue${this.phase === 'lobby' ? '' : ': lo sigue un bot'}`);
    this.sync();
  }
  alive() { return this.players.filter(p => !p.out); }

  // ---------- red ----------
  sync() {
    this.send(null, {
      t: 'state', phase: this.phase, round: this.round, rid: this.rid, game: this.game, dur: this.dur ?? null,
      info: this.info || {},
      players: this.players.map(({ id, name, color, fingers, bot, out }) => ({ id, name, color, fingers, bot, out })),
    });
  }
  feed(text) { this.send(null, { t: 'feed', text }); }
  fx(o) { this.send(null, { t: 'fx', ...o }); }
  later(ms, fn) { const t = setTimeout(fn, ms); this.timers.push(t); return t; }
  clear() { this.timers.forEach(clearTimeout); this.timers = []; }
  setPhase(phase, dur, info = {}) { this.phase = phase; this.dur = dur; this.info = info; this.rid++; this.sync(); }

  input(id, m) {
    const p = this.players.find(p => p.id === id);
    if (!p) return;
    if (m.t === 'gest') return this.gesture(p, m.id, m.target);
    if (m.t === 'finger' && this.phase === 'choose') return this.chooseFinger(p, m.i);
    if (m.t === 'in' && this.phase === 'play' && !p.out) this.onInput(p, m);
  }

  gesture(p, gid, target) {
    const g = GESTURES.find(g => g.id === gid);
    if (!g || canGesture(g, p.fingers)) return;
    const now = performance.now();
    if (now - (p.lastGest || 0) < 900) return;
    p.lastGest = now;
    if (!this.players.find(x => x.id === target && x.id !== p.id)) target = null;
    this.fx({ kind: 'gest', pid: p.id, id: gid, target });
  }
  botGesture(p, prefer) {
    const opts = prefer.map(id => GESTURES.find(g => g.id === id)).filter(g => g && !canGesture(g, p.fingers));
    const others = this.alive().filter(x => x !== p);
    const target = this.losers?.includes(p.id) ? pick(others)?.id : (this.losers?.find(id => id !== p.id) || pick(others)?.id);
    if (opts.length) this.later(rnd(300, 1500), () => this.gesture(p, pick(opts).id, target));
  }

  // ---------- flujo ----------
  start() {
    if (this.players.length < 2) return;
    this.clear();
    for (const p of this.players) { p.fingers = [1, 1, 1, 1, 1]; p.out = false; }
    this.round = 0; this.lastGames = [];
    this.fx({ kind: 'reset' });
    this.nextRound();
  }

  nextRound() {
    this.round++;
    const pool = ['ppt', 'reflejo', 'gallina'].filter(g => g !== this.lastGames.at(-1));
    this.game = pick(pool); this.lastGames.push(this.game);
    this.setPhase('spin', 3200, { next: this.game });
    for (const b of this.alive().filter(p => p.bot)) if (Math.random() < .25) this.botGesture(b, ['drum', 'qtp', 'point', 'fy']);
    this.later(3200, () => this.play());
  }

  play() {
    this.inputs = {};
    const bots = this.alive().filter(p => p.bot);
    if (this.game === 'ppt') {
      this.setPhase('play', 6000);
      for (const b of bots) this.later(rnd(800, 5000), () => this.onInput(b, { c: pick(Object.keys(BEATS)) }));
      this.later(6200, () => this.resolve());
    } else if (this.game === 'reflejo') {
      const delay = Math.round(rnd(1800, 5200));
      this.setPhase('play', null, { delay });
      for (const b of bots) {
        if (Math.random() < .06) this.later(delay * rnd(.4, .9), () => this.onInput(b, { rt: -1 }));
        else this.later(delay + rnd(220, 520), () => this.onInput(b, { rt: Math.round(rnd(220, 520)) }));
      }
      this.later(delay + 2600, () => this.resolve());
    } else {
      const boom = Math.round(rnd(4500, 11000));
      this.boom = boom;
      this.setPhase('play', null, {});
      for (const b of bots) {
        this.later(rnd(150, 600), () => this.onInput(b, { press: 1 }));
        const r = Math.random() < .12 ? boom + 2000 : rnd(1500, 10500);
        if (r < boom) this.later(r, () => this.onInput(b, { release: Math.round(r) }));
      }
      this.later(boom, () => { this.fx({ kind: 'boom' }); this.later(450, () => this.resolve()); });
    }
  }

  onInput(p, m) {
    const cur = this.inputs[p.id] || (this.inputs[p.id] = {});
    if (this.game === 'ppt' && m.c in BEATS && !cur.c) { cur.c = m.c; this.fx({ kind: 'lock', pid: p.id }); }
    if (this.game === 'reflejo' && cur.rt === undefined && typeof m.rt === 'number') {
      cur.rt = m.rt; this.fx({ kind: 'lock', pid: p.id });
    }
    if (this.game === 'gallina') {
      if (m.press) cur.press = true;
      if (typeof m.release === 'number' && cur.release === undefined) {
        cur.release = m.release; this.fx({ kind: 'release', pid: p.id });
        this.feed(`${p.name} soltó a los ${(m.release / 1000).toFixed(1)} s`);
      }
    }
  }

  resolve() {
    const al = this.alive(), res = {}, I = id => this.inputs[id] || {};
    let losers = [];
    if (this.game === 'ppt') {
      const score = {};
      for (const a of al) {
        score[a.id] = 0;
        for (const b of al) if (a !== b) {
          const ca = I(a.id).c, cb = I(b.id).c;
          if (!ca) score[a.id] -= 1; else if (cb && BEATS[ca] === cb) score[a.id]++; else if (cb && BEATS[cb] === ca) score[a.id]--; else if (!cb) score[a.id]++;
        }
        res[a.id] = (I(a.id).c || 'nada') + ` (${score[a.id] > 0 ? '+' : ''}${score[a.id]})`;
      }
      const min = Math.min(...al.map(a => score[a.id]));
      losers = [pick(al.filter(a => score[a.id] === min))];
    } else if (this.game === 'reflejo') {
      const early = al.filter(a => I(a.id).rt === -1 || I(a.id).rt === undefined);
      for (const a of al) { const rt = I(a.id).rt; res[a.id] = rt === -1 ? 'se adelantó' : rt === undefined ? 'no tocó' : rt + ' ms'; }
      if (early.length) losers = early;
      else {
        const t = a => I(a.id).rt ?? 1e9, max = Math.max(...al.map(t));
        losers = [pick(al.filter(a => t(a) === max))];
      }
    } else {
      const holders = al.filter(a => !I(a.id).press || I(a.id).release === undefined);
      for (const a of al) { const x = I(a.id); res[a.id] = !x.press ? 'ni apretó, gallina' : x.release === undefined ? '¡le explotó!' : `soltó a ${(x.release / 1000).toFixed(1)} s`; }
      if (holders.length) losers = holders;
      else {
        const t = a => I(a.id).release, min = Math.min(...al.map(t));
        losers = [pick(al.filter(a => t(a) === min))];
      }
    }
    this.losers = losers.map(l => l.id);
    this.setPhase('reveal', 3800, { res, losers: this.losers });
    for (const b of al.filter(p => p.bot && !this.losers.includes(p.id))) if (Math.random() < .45) this.botGesture(b, ['loser', 'point', 'fy', 'clap', 'bye', 'down']);
    for (const b of losers.filter(p => p.bot)) if (Math.random() < .4) this.botGesture(b, ['punch', 'fy', 'qtp']);
    this.later(3800, () => this.choose());
  }

  choose() {
    this.chosen = {};
    this.setPhase('choose', 7000, { losers: this.losers });
    for (const id of this.losers) {
      const p = this.players.find(p => p.id === id);
      if (p.bot) this.later(rnd(700, 2200), () => this.chooseFinger(p, BOT_FINGER_ORDER.find(i => p.fingers[i])));
    }
    this.later(7000, () => this.punishAll());
  }
  chooseFinger(p, i) {
    if (!this.losers.includes(p.id) || this.chosen[p.id] !== undefined || !p.fingers[i]) return;
    this.chosen[p.id] = i;
    this.fx({ kind: 'chosen', pid: p.id, i });
    if (this.losers.every(id => this.chosen[id] !== undefined)) { this.clear(); this.later(600, () => this.punishAll()); }
  }

  punishAll() {
    const queue = [...this.losers];
    const next = () => {
      const id = queue.shift();
      if (!id) return this.afterPunish();
      const p = this.players.find(p => p.id === id);
      let i = this.chosen[id];
      if (i === undefined || !p.fingers[i]) i = pick([0, 1, 2, 3, 4].filter(k => p.fingers[k]));
      this.setPhase('punish', 4600, { victim: id, finger: i });
      this.later(2300, () => {
        p.fingers[i] = 0;
        if (!p.fingers.some(Boolean)) { p.out = true; this.feed(`${p.name} se quedó sin dedos y se levanta de la mesa`); }
        else this.feed(`${p.name} perdió el ${['pulgar', 'índice', 'mayor', 'anular', 'meñique'][i]}`);
        this.sync();
        for (const b of this.alive().filter(b => b.bot && b.id !== id)) if (Math.random() < .3) this.botGesture(b, ['clap', 'loser', 'fy', 'up', 'bye']);
      });
      this.later(4600, next);
    };
    next();
  }

  afterPunish() {
    const al = this.alive();
    if (al.length <= 1) {
      this.setPhase('over', null, { winner: al[0]?.id || null });
      if (al[0]?.bot) this.botGesture(al[0], ['fy', 'bye', 'horns']);
      return;
    }
    this.nextRound();
  }
}
