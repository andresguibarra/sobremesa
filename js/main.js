// Interfaz, red y conexión entre la lógica del juego y la escena.
import * as THREE from 'three';
import { Scene, QUALITY } from './scene.js';
import { Game } from './game.js';
import { HostNet, GuestNet, makeCode } from './net.js';
import { GESTURES, GAMES, FINGERS, canGesture } from './data.js';
import { initAudio, sfx, setMuted, isMuted } from './audio.js';
import { screenSplat } from './tex.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const show = id => { for (const s of ['#menu', '#lobby', '#end', '#loading']) $(s).classList.toggle('hidden', s !== id); $('#hud').classList.toggle('hidden', id !== null); };

const scene = new Scene();
let game = null, net = null, myId = 'host', isHost = false, S = null, lastLoser = null;
let timerEnd = 0, timerDur = 0, beat = null, icons = {};
window.__sob = { scene, get game() { return game; }, get state() { return S; } };

const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
$('#name').value = store.get('sobremesa-name') || '';
const params = new URLSearchParams(location.search);
if (params.get('sala')) $('#code').value = params.get('sala').toUpperCase();
setMuted(store.get('sobremesa-mute') === '1');

scene.onSfx = n => sfx[n]?.();
scene.onCut = isMe => {
  sfx.chop(); setTimeout(() => sfx.scream(Math.random() < .4), 80);
  if (isMe) {
    const b = $('#blood-screen'); b.style.transition = 'none'; b.style.backgroundImage = `url(${screenSplat(innerWidth, innerHeight)})`; b.style.opacity = 1;
    setTimeout(() => { b.style.transition = 'opacity 3s'; b.style.opacity = 0; }, 2200);
    const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = .55; requestAnimationFrame(() => { f.style.transition = 'opacity .8s'; f.style.opacity = 0; });
  }
};
scene.onAim = id => {
  const p = S?.players.find(p => p.id === id);
  $('#aim').textContent = p ? p.name : '';
  $('#aim').classList.toggle('on', !!p);
};

if (window.self !== window.top) {
  for (const s of ['#btn-create', '.join']) $(s).classList.add('hidden');
  $('#menu-msg').textContent = 'En esta vista previa solo se puede practicar. Para jugar con amigos, abrí el juego publicado.';
}

scene.init($('#c'), 'assets/', p => $('#load-pct').textContent = Math.round(p * 100) + '%')
  .then(() => { buildIcons(); show('#menu'); if (params.get('test') === 'practica') practice(); })
  .catch(e => { $('#loading p').textContent = 'No se pudo cargar la escena: ' + e.message; console.error(e); });

// ---------- íconos con la mano de verdad ----------
const E = (x, y, z) => new THREE.Euler(x, y, z, 'YXZ');
const ROT = { up: E(-Math.PI / 2, Math.PI, 0), side: E(0, Math.PI / 2, Math.PI / 2), tup: E(0, 0, Math.PI / 2), tdown: E(0, 0, -Math.PI / 2), flat: E(-.9, Math.PI, 0) };
const ROT_OF = { point: 'side', look: 'side', swipe: 'side', gun: 'side', thumbdown: 'tdown', thumbup: 'tup', slap: 'flat', drum: 'flat', punch: 'up' };
function buildIcons() {
  const defs = GESTURES.map(g => ({ curl: g.pose.map(e => 1 - e), rot: ROT[ROT_OF[g.anim] || 'up'], alive: g.missing ? [1, 1, 1, 1, 0] : null }));
  defs.push({ curl: [1, 1, 1, 1, 1], rot: ROT.up }, { curl: [0, 0, 0, 0, 0], rot: ROT.up }, { curl: [1, 0, 0, 1, 1], rot: ROT.up });
  const out = scene.handIcons(defs, 128);
  GESTURES.forEach((g, i) => icons[g.id] = out[i].url);
  [icons.piedra, icons.papel, icons.tijera] = out.slice(-3).map(o => o.url);
  $('#gest-menu').innerHTML = GESTURES.map(g => `<button data-g="${g.id}" title="${esc(g.name)}"><img src="${icons[g.id]}" alt=""><span>${esc(g.name)}</span><kbd>${g.k.toUpperCase()}</kbd></button>`).join('');
  $('#btn-gest').innerHTML = `<img src="${icons.bye}" alt="Gestos">`;
}

function myName() { const n = $('#name').value.trim() || 'Jugador'; store.set('sobremesa-name', n); return n; }
const menuMsg = t => $('#menu-msg').textContent = t;

// ---------- modos ----------
function hostSend(to, msg) {
  if (to === null) { onMsg(msg); net?.broadcast(msg); }
  else if (to === myId) onMsg(msg);
  else net?.send(to, msg);
}
function toHost(msg) { if (isHost) game.input(myId, msg); else net?.send(msg); }

function practice() {
  initAudio();
  isHost = true; myId = 'host'; document.body.classList.add('is-host');
  game = new Game(hostSend);
  game.addPlayer(myId, myName());
  for (let i = 0; i < 6; i++) game.addBot();
  $('#lobby-hint').textContent = 'Vos contra bots.';
  $('.share').classList.add('hidden'); $('#lobby-code').textContent = 'Práctica';
}

$('#btn-practice').onclick = practice;
$('#btn-create').onclick = () => {
  initAudio(); menuMsg('Creando la sala…');
  const code = makeCode();
  isHost = true; myId = 'host'; document.body.classList.add('is-host');
  game = new Game(hostSend);
  net = new HostNet(code, {
    onReady: () => {
      $('#lobby-code').textContent = code;
      $('#lobby-hint').textContent = 'Pasales el link. Los lugares vacíos se llenan con bots.';
      $('#share-link').value = location.origin + location.pathname + '?sala=' + code; $('.share').classList.remove('hidden');
      game.addPlayer(myId, myName());
    },
    onMessage: (id, m) => {
      if (m.t === 'join') { if (!game.addPlayer(id, m.name)) net.send(id, { t: 'full' }); }
      else game.input(id, m);
    },
    onLeave: id => game.removePlayer(id),
    onError: e => { menuMsg(e); isHost = false; document.body.classList.remove('is-host'); },
  });
};
$('#btn-join').onclick = () => {
  const code = $('#code').value.trim().toUpperCase();
  if (code.length !== 4) return menuMsg('El código tiene 4 letras');
  initAudio(); menuMsg('Buscando la sala ' + code + '…');
  isHost = false;
  net = new GuestNet(code, {
    onOpen: id => { myId = id; net.send({ t: 'join', name: myName() }); $('#lobby-code').textContent = code; $('#lobby-hint').textContent = 'Esperando al anfitrión.'; $('.share').classList.add('hidden'); },
    onMessage: onMsg,
    onClose: () => { toast('Se cortó la conexión'); setTimeout(() => location.reload(), 2500); },
    onError: menuMsg,
  });
};
$('#btn-bot').onclick = () => game?.addBot();
$('#btn-start').onclick = () => { initAudio(); game?.start(); };
$('#btn-again').onclick = () => game?.start();
$('#btn-leave').onclick = () => { location.href = location.pathname; };
$('#btn-copy').onclick = async e => { try { await navigator.clipboard.writeText($('#share-link').value); e.target.textContent = 'Copiado'; } catch { $('#share-link').select(); } };
const syncMute = () => $('#btn-mute').classList.toggle('off', isMuted());
$('#btn-mute').onclick = () => { initAudio(); setMuted(!isMuted()); store.set('sobremesa-mute', isMuted() ? '1' : '0'); syncMute(); };
syncMute();

// ---------- mensajes ----------
function onMsg(m) {
  if (m.t === 'state') applyState(m);
  else if (m.t === 'feed') feed(m.text);
  else if (m.t === 'fx') onFx(m);
  else if (m.t === 'full') menuMsg('La sala está llena o ya empezó');
}
const me = () => S?.players.find(p => p.id === myId);
const nameOf = id => S?.players.find(p => p.id === id)?.name || '?';

function applyState(st) {
  const prev = S; S = st;
  scene.setPlayers(st.players, myId);
  if (st.phase === 'lobby') renderLobby();
  if (!prev || prev.rid !== st.rid) enterPhase(st);
}
function renderLobby() {
  $('#lobby-list').innerHTML = S.players.map(p => `<li><i style="background:${esc(p.color)}"></i>${esc(p.name)}${p.id === myId ? ' <em>vos</em>' : ''}<small>${p.bot ? 'bot' : ''}</small></li>`).join('');
  $('#btn-start').disabled = S.players.length < 2;
}

function setTimer(ms) { timerDur = ms || 0; timerEnd = performance.now() + (ms || 0); }
(function tick() {
  const left = Math.max(0, timerEnd - performance.now());
  $('#timer').style.transform = `scaleX(${timerDur ? left / timerDur : 0})`;
  requestAnimationFrame(tick);
})();

function title(t, i = '') { $('#title').textContent = t; $('#instr').textContent = i; }
function toast(t, ms = 1400) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), ms); }
function feed(t) { const d = document.createElement('div'); d.textContent = t; $('#feed').prepend(d); while ($('#feed').children.length > 5) $('#feed').lastChild.remove(); }

function resetRound() {
  $('#panel').innerHTML = ''; $('#panel').className = ''; scene.clearTags(); clearInterval(beat); beat = null;
  scene.setTension(0); scene.setLampColor(0);
  for (const ch of scene.chars.values()) { ch.shakeHand = false; ch.ready = false; ch.pressed = false; }
  setTimer(0); play.key = play.keyUp = null;
}

function enterPhase(st) {
  resetRound();
  const alive = st.players.filter(p => !p.out), iAmIn = me() && !me().out;
  $('#round').textContent = st.round ? `Ronda ${st.round}  ·  ${alive.length} en la mesa` : '';
  if (st.phase === 'lobby') return show('#lobby');
  if (st.phase === 'over') {
    const w = st.info.winner;
    $('#end-title').textContent = w ? (w === myId ? 'Ganaste' : nameOf(w) + ' gana') : 'Nadie gana';
    $('#end-sub').textContent = w === myId ? 'Sos el último en la mesa.' : 'Último en la mesa.';
    (w === myId ? sfx.win : sfx.lose)();
    setTimeout(() => show('#end'), 1500);
    return;
  }
  show(null);
  if (st.phase === 'spin') {
    title('Gira la bandeja'); setTimer(st.dur);
    scene.spin(() => sfx.tick());
    setTimeout(() => { if (S.rid === st.rid) { title(GAMES[st.info.next].title, GAMES[st.info.next].instr); toast(GAMES[st.info.next].title); } }, 2900);
  }
  else if (st.phase === 'play') play(st, iAmIn, alive);
  else if (st.phase === 'reveal') {
    const L = st.info.losers; lastLoser = L[0];
    title(L.length > 1 ? 'Pierden ' + L.map(nameOf).join(', ') : 'Pierde ' + nameOf(L[0]));
    setTimer(st.dur);
    for (const p of alive) {
      const r = st.info.res[p.id] || '';
      scene.setTag(p.id, r, L.includes(p.id) ? '#ff5a4a' : '#f1e6d2');
      if (st.game === 'ppt') { const c = r.split(' ')[0]; scene.setPose(p.id, { piedra: [0, 0, 0, 0, 0], papel: [1, 1, 1, 1, 1], tijera: [0, 1, 1, 0, 0] }[c] || [.8, .8, .8, .8, .8], 3.6); }
    }
    if (L.includes(myId)) { toast('Perdiste'); sfx.buzz(); } else sfx.lock();
  }
  else if (st.phase === 'choose') {
    const L = st.info.losers; setTimer(st.dur);
    if (L.includes(myId)) { title('Elegí el dedo', 'Tocalo en la mano.'); fingerPicker(); }
    else title(L.map(nameOf).join(', ') + (L.length > 1 ? ' eligen' : ' elige') + ' el dedo');
  }
  else if (st.phase === 'punish') {
    const v = st.info.victim;
    title(v === myId ? 'Poné la mano' : nameOf(v) + ' pone la mano', `Chau ${FINGERS[st.info.finger]}.`);
    scene.punish(v, st.info.finger); sfx.whoosh();
    setTimeout(() => sfx.lever(), 1600);
  }
}

function fingerPicker() {
  const f = me().fingers;
  const [ic] = scene.handIcons([{ curl: [.1, 0, 0, 0, 0], rot: ROT.up, alive: f, tips: true }], 360);
  const P = $('#panel'); P.className = 'picker';
  P.innerHTML = `<div class="hand"><img src="${ic.url}" alt="Tu mano">${ic.tips.map(([x, y], i) => f[i] ? `<button data-i="${i}" style="left:${x * 100}%;top:${y * 100}%" aria-label="${FINGERS[i]}"><span>${FINGERS[i]}</span></button>` : '').join('')}</div>`;
  P.querySelectorAll('button').forEach(b => b.onclick = () => {
    toHost({ t: 'finger', i: +b.dataset.i }); P.querySelectorAll('button').forEach(x => x.disabled = true); b.classList.add('chosen');
  });
}

function play(st, iAmIn, alive) {
  const g = st.game, P = $('#panel');
  title(GAMES[g].title, iAmIn ? GAMES[g].instr : 'Estás afuera. Mirá.');
  if (g === 'ppt') {
    setTimer(st.dur);
    for (const p of alive) { const ch = scene.chars.get(p.id); if (ch) ch.shakeHand = true; }
    if (!iAmIn) return;
    P.className = 'ppt';
    P.innerHTML = ['piedra', 'papel', 'tijera'].map(c => `<button data-c="${c}"><img src="${icons[c]}" alt=""><span>${c}</span></button>`).join('');
    P.querySelectorAll('button').forEach(b => b.onclick = () => {
      toHost({ t: 'in', c: b.dataset.c }); P.querySelectorAll('button').forEach(x => x.disabled = true); b.classList.add('chosen'); b.disabled = false;
      const ch = scene.chars.get(myId); if (ch) ch.shakeHand = false;
      scene.setPose(myId, { piedra: [0, 0, 0, 0, 0], papel: [1, 1, 1, 1, 1], tijera: [0, 1, 1, 0, 0] }[b.dataset.c], 8);
    });
  } else if (g === 'reflejo') {
    for (const p of alive) { const ch = scene.chars.get(p.id); if (ch) ch.ready = true; }
    const goAt = performance.now() + st.info.delay;
    let sent = false, go = false, btn = null;
    scene.setTension(.4);
    const timer = setTimeout(() => { if (S.rid !== st.rid) return; go = true; scene.setLampColor(0xff1a10); scene.setTension(0); sfx.ding(); btn?.classList.add('go'); if (btn) btn.querySelector('span').textContent = 'Ahora'; }, st.info.delay);
    if (!iAmIn) return;
    P.className = 'one';
    P.innerHTML = '<button class="redbtn"><i></i><span>Esperá</span></button>'; btn = P.firstChild;
    const press = () => {
      if (sent || S.rid !== st.rid) return; sent = true;
      const rt = go ? Math.round(performance.now() - goAt) : -1;
      toHost({ t: 'in', rt }); btn.disabled = true; btn.classList.remove('go'); btn.classList.add('held');
      btn.querySelector('span').textContent = rt < 0 ? 'Te adelantaste' : rt + ' ms';
      if (rt < 0) { sfx.buzz(); clearTimeout(timer); }
    };
    btn.onpointerdown = press; play.key = press;
  } else {
    if (!iAmIn) { startBeat(st); return; }
    P.className = 'one';
    P.innerHTML = '<button class="redbtn"><i></i><span>Mantené apretado</span></button>';
    const btn = P.firstChild, t0 = performance.now(), lab = btn.querySelector('span');
    let pressed = false, released = false;
    const down = e => { e?.preventDefault?.(); if (pressed || released || S.rid !== st.rid) return; pressed = true; btn.classList.add('held'); lab.textContent = 'No sueltes'; toHost({ t: 'in', press: 1 }); scene.pressHand(myId, true); };
    const up = () => { if (!pressed || released || S.rid !== st.rid || play.boomed) return; released = true; btn.classList.remove('held'); btn.disabled = true; const ms = Math.round(performance.now() - t0); lab.textContent = `Soltaste a ${(ms / 1000).toFixed(1)} s`; toHost({ t: 'in', release: ms }); scene.pressHand(myId, false); };
    btn.onpointerdown = down; btn.onpointerup = up; btn.onpointerleave = up; btn.onpointercancel = up;
    play.key = down; play.keyUp = up; play.boomed = false;
    for (const p of alive) if (p.bot) scene.pressHand(p.id, true);
    startBeat(st);
  }
}
function startBeat(st) {
  let rate = 1, tens = 0;
  beat = setInterval(() => { if (S.rid !== st.rid) return clearInterval(beat); sfx.heartbeat(rate); rate = Math.min(3, rate + .08); tens = Math.min(1, tens + .045); scene.setTension(tens); }, 700);
}

function onFx(m) {
  if (m.kind === 'gest') scene.gesture(m.pid, m.id, m.target);
  else if (m.kind === 'lock') { if (S?.phase === 'play' && S.game !== 'gallina') scene.setTag(m.pid, 'listo'); }
  else if (m.kind === 'release') scene.pressHand(m.pid, false);
  else if (m.kind === 'boom') {
    play.boomed = true; clearInterval(beat); scene.setTension(0); scene.boom(); sfx.boom();
    const b = $('#panel .redbtn'); if (b && !b.disabled) { b.disabled = true; b.querySelector('span').textContent = b.classList.contains('held') ? 'Te explotó en la mano' : 'Ni apretaste'; }
    for (const ch of scene.chars.values()) ch.pressed = false;
  }
  else if (m.kind === 'chosen') { if (m.pid !== myId) scene.setTag(m.pid, 'eligió'); }
  else if (m.kind === 'reset') { scene.reset(); lastLoser = null; }
}

// ---------- gestos ----------
const gm = $('#gest-menu');
$('#btn-gest').onclick = () => gm.classList.toggle('hidden');
gm.onclick = e => { const b = e.target.closest('button'); if (b) { doGesture(b.dataset.g); gm.classList.add('hidden'); } };
function doGesture(id) {
  const m = me(); if (!m || !S || S.phase === 'lobby') return;
  if (m.out) return toast('Estás afuera');
  const g = GESTURES.find(g => g.id === id), err = canGesture(g, m.fingers);
  if (err) return toast(err);
  toHost({ t: 'gest', id, target: scene.aimId });
}
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); play.key?.(); return; }
  const g = GESTURES.find(g => g.k === e.key.toLowerCase());
  if (g && !$('#hud').classList.contains('hidden')) doGesture(g.id);
});
addEventListener('keyup', e => { if (e.code === 'Space') play.keyUp?.(); });
console.log('Sobremesa · calidad', QUALITY);
