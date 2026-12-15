// Interfaz, red y conexión entre la lógica del juego y la escena.
import { Scene, QUALITY } from './scene.js';
import { Game } from './game.js';
import { HostNet, GuestNet, makeCode } from './net.js';
import { GESTURES, GAMES, FINGERS, canGesture } from './data.js';
import { initAudio, sfx } from './audio.js';
import { screenSplat } from './tex.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const show = id => { for (const s of ['#menu', '#lobby', '#end', '#loading']) $(s).classList.toggle('hidden', s !== id); $('#hud').classList.toggle('hidden', id !== null); };

const scene = new Scene();
let game = null, net = null, myId = 'host', isHost = false, S = null, lastLoser = null;
let timerEnd = 0, timerDur = 0, beat = null;
window.__sob = { scene, get game() { return game; }, get state() { return S; } };

// ---------- arranque ----------
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
$('#name').value = store.get('sobremesa-name') || '';
const params = new URLSearchParams(location.search);
if (params.get('sala')) $('#code').value = params.get('sala').toUpperCase();

scene.onSfx = n => sfx[n]?.();
scene.onCut = isMe => {
  sfx.chop(); setTimeout(() => sfx.scream(Math.random() < .4), 80);
  if (isMe) {
    const b = $('#blood-screen'); b.style.transition = 'none'; b.style.backgroundImage = `url(${screenSplat(innerWidth, innerHeight)})`; b.style.opacity = 1;
    setTimeout(() => { b.style.transition = 'opacity 3s'; b.style.opacity = 0; }, 2200);
    const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = .55; requestAnimationFrame(() => { f.style.transition = 'opacity .8s'; f.style.opacity = 0; });
  }
};

if (window.self !== window.top) {
  for (const s of ['#btn-create', '.join']) $(s).classList.add('hidden');
  $('#menu-msg').textContent = 'En esta vista previa solo se puede practicar contra bots. Para jugar online con amigos, abrí el link del juego publicado.';
}
scene.init($('#c'), window.CORTADORA_URL || 'assets/cortadora.glb', p => $('#load-pct').textContent = Math.round(p * 100) + '%')
  .then(() => { show('#menu'); if (params.get('test') === 'practica') practice(); })
  .catch(e => { $('#loading p').textContent = 'No se pudo cargar la escena: ' + e.message; });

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
  $('#lobby-hint').textContent = 'Práctica: estás vos contra bots. Podés agregar más o empezar.';
  $('.share').classList.add('hidden'); $('#lobby-code').textContent = 'de práctica';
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
      $('#lobby-hint').textContent = 'Pasales el link o el código a tus amigos. Los lugares vacíos se pueden llenar con bots.';
      const link = location.origin + location.pathname + '?sala=' + code;
      $('#share-link').value = link; $('.share').classList.remove('hidden');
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
    onOpen: id => { myId = id; net.send({ t: 'join', name: myName() }); $('#lobby-code').textContent = code; $('#lobby-hint').textContent = 'Ya estás adentro.'; $('.share').classList.add('hidden'); },
    onMessage: onMsg,
    onClose: () => { toast('Se cortó la conexión con el anfitrión'); setTimeout(() => location.reload(), 2500); },
    onError: menuMsg,
  });
};
$('#btn-bot').onclick = () => game?.addBot();
$('#btn-start').onclick = () => game?.start();
$('#btn-again').onclick = () => game?.start();
$('#btn-leave').onclick = () => { location.href = location.pathname; };
$('#btn-copy').onclick = async e => { try { await navigator.clipboard.writeText($('#share-link').value); e.target.textContent = '¡Copiado!'; } catch { $('#share-link').select(); } };

// ---------- mensajes ----------
function onMsg(m) {
  if (m.t === 'state') applyState(m);
  else if (m.t === 'feed') feed(m.text);
  else if (m.t === 'fx') onFx(m);
  else if (m.t === 'full') menuMsg('La sala está llena o la partida ya empezó');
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
  $('#lobby-list').innerHTML = S.players.map(p => `<li><i style="background:${esc(p.color)}"></i>${esc(p.name)}${p.id === myId ? ' (vos)' : ''}<small>${p.bot ? 'bot' : p.id === 'host' ? 'anfitrión' : ''}</small></li>`).join('');
  $('#btn-start').disabled = S.players.length < 2;
}

function setTimer(ms) { timerDur = ms || 0; timerEnd = performance.now() + (ms || 0); }
(function tick() {
  const left = Math.max(0, timerEnd - performance.now());
  $('#timer i').style.width = timerDur ? (left / timerDur * 100) + '%' : '0%';
  requestAnimationFrame(tick);
})();

function title(t, i = '') { $('#title').textContent = t; $('#instr').textContent = i; }
function toast(t, ms = 1400) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), ms); }
function feed(t) { const d = document.createElement('div'); d.textContent = t; $('#feed').prepend(d); while ($('#feed').children.length > 6) $('#feed').lastChild.remove(); }

function resetRound() {
  $('#panel').innerHTML = ''; scene.clearTags(); clearInterval(beat); beat = null;
  scene.setTension(0); scene.setLampColor(0xffb070);
  for (const ch of scene.chars.values()) { ch.shakeHand = false; ch.ready = false; ch.pressed = false; }
  setTimer(0); play.key = play.keyUp = null;
}

function enterPhase(st) {
  resetRound();
  const alive = st.players.filter(p => !p.out), iAmIn = me() && !me().out;
  $('#round').textContent = st.round ? `Ronda ${st.round} · quedan ${alive.length}` : '';
  if (st.phase === 'lobby') return show('#lobby');
  if (st.phase === 'over') {
    const w = st.info.winner;
    $('#end-title').innerHTML = w ? (w === myId ? '¡Ganaste<span>!</span>' : esc(nameOf(w)) + ' <span>gana</span>') : 'Nadie <span>gana</span>';
    $('#end-sub').textContent = w === myId ? 'Sos el último sentado a la mesa.' : 'Fue el último que quedó sentado a la mesa.';
    (w === myId ? sfx.win : sfx.lose)();
    setTimeout(() => show('#end'), 1500);
    return;
  }
  show(null);
  if (st.phase === 'spin') {
    title('La bandeja elige…', 'Preparate.'); setTimer(st.dur);
    scene.spin(() => sfx.tick());
    setTimeout(() => { if (S.rid === st.rid) { title(GAMES[st.info.next].title, GAMES[st.info.next].instr); toast(GAMES[st.info.next].title); } }, 2900);
  }
  else if (st.phase === 'play') play(st, iAmIn, alive);
  else if (st.phase === 'reveal') {
    const L = st.info.losers;
    lastLoser = L[0];
    title(L.length > 1 ? 'Pierden ' + L.map(nameOf).join(', ') : 'Pierde ' + nameOf(L[0]), '');
    setTimer(st.dur);
    for (const p of alive) {
      const r = st.info.res[p.id] || '';
      scene.setTag(p.id, r, L.includes(p.id) ? '#ff5a4a' : '#f1e6d2');
      if (st.game === 'ppt') { const c = r.split(' ')[0]; scene.setPose(p.id, { piedra: [0, 0, 0, 0, 0], papel: [1, 1, 1, 1, 1], tijera: [0, 1, 1, 0, 0] }[c] || [.9, .9, .9, .9, .9], 3.6); }
    }
    if (L.includes(myId)) { toast('Perdiste'); sfx.buzz(); } else sfx.lock();
  }
  else if (st.phase === 'choose') {
    const L = st.info.losers; setTimer(st.dur);
    if (L.includes(myId)) {
      title('Elegí qué dedo dejás', 'Pensalo: sin el mayor no hay fuck you, sin el índice no señalás.');
      const f = me().fingers;
      $('#panel').innerHTML = FINGERS.map((n, i) => f[i] ? `<button data-i="${i}">${n}</button>` : '').join('');
      $('#panel').querySelectorAll('button').forEach(b => b.onclick = () => { toHost({ t: 'finger', i: +b.dataset.i }); $('#panel').querySelectorAll('button').forEach(x => x.disabled = true); b.classList.add('chosen'); });
    } else title(L.map(nameOf).join(', ') + (L.length > 1 ? ' eligen' : ' elige') + ' qué dedo pierde', 'Aprovechá para bardear (✋).');
  }
  else if (st.phase === 'punish') {
    const v = st.info.victim;
    title(v === myId ? 'Poné la mano' : nameOf(v) + ' pone la mano', `Se despide del ${FINGERS[st.info.finger]}.`);
    scene.punish(v, st.info.finger); sfx.whoosh();
    setTimeout(() => sfx.lever(), 1600);
  }
}

function play(st, iAmIn, alive) {
  const g = st.game, P = $('#panel');
  title(GAMES[g].title, iAmIn ? GAMES[g].instr : 'Estás afuera: mirá y bardeá.');
  if (g === 'ppt') {
    setTimer(st.dur);
    for (const p of alive) { const ch = scene.chars.get(p.id); if (ch) ch.shakeHand = true; }
    if (!iAmIn) return;
    P.innerHTML = ['piedra', 'papel', 'tijera'].map(c => `<button data-c="${c}">${c[0].toUpperCase() + c.slice(1)}</button>`).join('');
    P.querySelectorAll('button').forEach(b => b.onclick = () => {
      toHost({ t: 'in', c: b.dataset.c }); P.querySelectorAll('button').forEach(x => x.disabled = true); b.classList.add('chosen'); b.disabled = false;
    });
  } else if (g === 'reflejo') {
    for (const p of alive) { const ch = scene.chars.get(p.id); if (ch) ch.ready = true; }
    const start = performance.now(), goAt = start + st.info.delay;
    let sent = false, go = false;
    scene.setTension(.4);
    const timer = setTimeout(() => { if (S.rid !== st.rid) return; go = true; scene.setLampColor(0xff1a10); scene.setTension(0); sfx.ding(); if (btn) { btn.textContent = '¡AHORA!'; btn.classList.add('go'); } }, st.info.delay);
    let btn = null;
    if (!iAmIn) return;
    P.innerHTML = '<button class="big">Esperá…</button>'; btn = P.firstChild;
    const press = () => {
      if (sent || S.rid !== st.rid) return; sent = true;
      const rt = go ? Math.round(performance.now() - goAt) : -1;
      toHost({ t: 'in', rt }); btn.disabled = true; btn.classList.remove('go');
      btn.textContent = rt < 0 ? '¡Te adelantaste!' : rt + ' ms';
      if (rt < 0) { sfx.buzz(); clearTimeout(timer); }
    };
    btn.onpointerdown = press; play.key = press;
  } else {
    if (!iAmIn) { startBeat(st); return; }
    P.innerHTML = '<button class="big">MANTENÉ APRETADO</button>';
    const btn = P.firstChild, t0 = performance.now();
    let pressed = false, released = false;
    const down = e => { e?.preventDefault?.(); if (pressed || released || S.rid !== st.rid) return; pressed = true; btn.classList.add('held'); btn.textContent = 'NO SUELTES'; toHost({ t: 'in', press: 1 }); scene.pressHand(myId, true); };
    const up = () => { if (!pressed || released || S.rid !== st.rid || play.boomed) return; released = true; btn.classList.remove('held'); btn.disabled = true; const ms = Math.round(performance.now() - t0); btn.textContent = `Soltaste a ${(ms / 1000).toFixed(1)} s`; toHost({ t: 'in', release: ms }); scene.pressHand(myId, false); };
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
  if (m.kind === 'gest') {
    const tgt = m.pid === lastLoser ? null : lastLoser;
    scene.gesture(m.pid, m.id, tgt && tgt !== m.pid ? tgt : null);
  } else if (m.kind === 'lock') { if (S?.phase === 'play' && S.game !== 'gallina') scene.setTag(m.pid, '✓ listo'); }
  else if (m.kind === 'release') scene.pressHand(m.pid, false);
  else if (m.kind === 'boom') {
    play.boomed = true; clearInterval(beat); scene.setTension(0); scene.boom(); sfx.boom();
    const b = $('#panel .big'); if (b && !b.disabled) { b.disabled = true; b.textContent = b.classList.contains('held') ? '¡TE EXPLOTÓ EN LA MANO!' : 'Ni apretaste'; }
    for (const ch of scene.chars.values()) ch.pressed = false;
  }
  else if (m.kind === 'chosen') { if (m.pid !== myId) scene.setTag(m.pid, 'eligió'); }
  else if (m.kind === 'reset') { scene.reset(); lastLoser = null; }
}

// ---------- gestos ----------
const gm = $('#gest-menu');
gm.innerHTML = GESTURES.map(g => `<button data-g="${g.id}"><kbd>${g.k.toUpperCase()}</kbd>${esc(g.name)}</button>`).join('');
$('#btn-gest').onclick = () => gm.classList.toggle('hidden');
gm.onclick = e => { const b = e.target.closest('button'); if (b) { doGesture(b.dataset.g); gm.classList.add('hidden'); } };
function doGesture(id) {
  const m = me(); if (!m || !S || S.phase === 'lobby') return;
  if (m.out) return toast('Estás afuera');
  const g = GESTURES.find(g => g.id === id), err = canGesture(g, m.fingers);
  if (err) return toast(err);
  toHost({ t: 'gest', id });
}
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); play.key?.(); return; }
  const g = GESTURES.find(g => g.k === e.key.toLowerCase());
  if (g && !$('#hud').classList.contains('hidden')) doGesture(g.id);
});
addEventListener('keyup', e => { if (e.code === 'Space') play.keyUp?.(); });
console.log('Sobremesa · calidad', QUALITY);
