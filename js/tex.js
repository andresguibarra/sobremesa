// Texturas procedurales (todo se genera en el navegador, nada se descarga).
import * as THREE from 'three';

const P = new Uint8Array(512);
{ const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const fade = t => t * t * (3 - 2 * t);
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (a, b) => P[(P[(a & 255)] + b) & 511] / 255;
  const a = h(xi, yi & 255), b = h(xi + 1, yi & 255), c = h(xi, (yi + 1) & 255), d = h(xi + 1, (yi + 1) & 255);
  const u = fade(xf), v = fade(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 4) { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= .5; } return s / (1 - Math.pow(.5, o)); }

function canvasTex(size, fn, { srgb = true, repeat = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gg, b] = fn(x / size, y / size), i = (y * size + x) * 4;
    d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const cl = t => Math.max(0, Math.min(1, t));

export function woodTex(size, dark = [38, 20, 12], light = [110, 62, 32]) {
  const planks = 7;
  return canvasTex(size, (u, v) => {
    const pk = Math.floor(u * planks), off = pk * 13.7;
    const grain = fbm(u * 6 + off, v * 60 + off, 4);
    const ring = (Math.sin((grain * 9 + u * 30) * 3.1) + 1) / 2;
    let c = mix(dark, light, cl(.25 + ring * .5 + (fbm(u * 3 + off, v * 4) - .5) * .6));
    const edge = Math.min(u * planks - pk, 1 - (u * planks - pk));
    if (edge < .015) c = c.map(x => x * .35);
    const scratch = fbm(u * 80, v * 5, 2) > .78 ? .8 : 1;
    return c.map(x => x * scratch * (.85 + fbm(u * 2, v * 2) * .3));
  });
}

export function rustTex(size) {
  const col = canvasTex(size, (u, v) => {
    const n = fbm(u * 6, v * 6, 5), n2 = fbm(u * 30 + 7, v * 30, 3);
    const rust = cl((n - .48) * 6);
    const base = mix([28, 26, 25], [52, 48, 44], n2);
    return mix(base, mix([92, 36, 12], [140, 66, 24], n2), rust);
  });
  const rough = canvasTex(size, (u, v) => { const r = 120 + fbm(u * 6, v * 6, 5) * 120; return [r, r, r]; }, { srgb: false });
  return { col, rough };
}

export function brickTex(size) {
  return canvasTex(size, (u, v) => {
    const rows = 10, row = Math.floor(v * rows), off = (row % 2) * .5;
    const cu = u * 5 + off, cv = v * rows;
    const mortar = (cu % 1) < .04 || (cv % 1) < .08;
    const id = Math.floor(cu) * 7.3 + row * 3.1;
    const n = fbm(u * 20 + id, v * 20, 3);
    const damp = fbm(u * 3, v * 2, 3);
    let c = mortar ? [40, 36, 32] : mix([58, 24, 18], [96, 44, 30], fbm(id, id * .3, 1) * .7 + n * .3);
    return c.map(x => x * (.5 + damp * .6));
  }, { repeat: 1 });
}

export function concreteTex(size) {
  return canvasTex(size, (u, v) => { const n = fbm(u * 8, v * 8, 5), s = fbm(u * 2, v * 2, 3); const k = 30 + n * 30 + (s > .62 ? -14 : 0); return [k, k * .95, k * .92]; });
}

// Mancha de sangre en un canvas (para pintar sobre la mesa o la pantalla).
export function drawSplat(g, x, y, r, alpha = 1) {
  g.save(); g.translate(x, y); g.rotate(Math.random() * 6.28);
  const col = () => `rgba(${70 + Math.random() * 50 | 0},0,${Math.random() * 6 | 0},${alpha * (.75 + Math.random() * .25)})`;
  g.fillStyle = col();
  g.beginPath(); g.arc(0, 0, r * .6, 0, 6.28); g.fill();
  const n = 8 + Math.random() * 12 | 0;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, d = r * (.4 + Math.random() * 1.3), s = r * (.06 + Math.random() * .22);
    g.fillStyle = col();
    g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, s, 0, 6.28); g.fill();
    if (Math.random() < .5) { g.strokeStyle = col(); g.lineWidth = s * .8; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * d, Math.sin(a) * d); g.stroke(); }
  }
  g.restore();
}

export function screenSplat(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  for (let i = 0; i < 14; i++) {
    const edge = Math.random() < .5, x = edge ? (Math.random() < .5 ? 0 : w) + (Math.random() - .5) * w * .3 : Math.random() * w, y = edge ? Math.random() * h : (Math.random() < .5 ? 0 : h) + (Math.random() - .5) * h * .3;
    drawSplat(g, x, y, (w + h) * (.03 + Math.random() * .07), .85);
  }
  for (let i = 0; i < 8; i++) { const x = Math.random() * w, y0 = Math.random() * h * .4; g.fillStyle = 'rgba(90,0,0,.7)'; g.fillRect(x, y0, 3 + Math.random() * 5, h * (.1 + Math.random() * .3)); }
  return c.toDataURL('image/png');
}
