// Escena 3D: sótano a la luz de las velas, mesa, La Cortadora, personajes, manos, sangre y efectos.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { woodTex, rustTex, brickTex, concreteTex, drawSplat, fbm } from './tex.js';
import { GESTURES } from './data.js';
import { Hand, Character, CHAR_FILES, loadGLB, loadCharacters } from './chars.js';

const TABLE_Y = 0.78, TABLE_R = 1.4, SEAT_R = 1.95;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const cl = t => Math.max(0, Math.min(1, t));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const REST_POSE = [.25, .12, .1, .14, .2];

const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(innerWidth, innerHeight) < 600;
export const QUALITY = MOBILE ? 'baja' : 'alta';

function flameTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 88, 2, 32, 80, 40);
  gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(.25, 'rgba(255,200,90,.95)'); gr.addColorStop(.6, 'rgba(255,110,20,.5)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(56, 60, 52, 120, 32, 120); g.bezierCurveTo(12, 120, 8, 60, 32, 4); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,170,80,.5)'); gr.addColorStop(.4, 'rgba(255,120,40,.12)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Scene {
  async init(canvas, base, onProgress) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.__TEST__ });
    r.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.25 : 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.25;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const s = this.scene = new THREE.Scene();
    s.fog = new THREE.FogExp2(0x070404, .11);
    s.background = new THREE.Color(0x030202);
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
    s.environmentIntensity = .05;
    this.cam = new THREE.PerspectiveCamera(58, 1, .03, 40);
    this.clock = new THREE.Clock(); this.time = 0; this.timeScale = 1;
    this.chars = new Map(); this.debris = []; this.drops = []; this.anims = []; this.shake = 0;
    this.look = { yaw: 0, pitch: 0 }; this.aimId = null;
    this.stumpMat = new THREE.MeshPhysicalMaterial({ color: 0x5a0303, roughness: .2, clearcoat: 1 });

    this.buildRoom(); this.buildTable(); this.buildLights(); this.buildBlood();
    const files = 2 + CHAR_FILES.length; let done = 0; const step = () => onProgress?.(++done / files);
    const [cort, hand, chars] = await Promise.all([
      loadGLB(window.CORTADORA_URL || base + 'cortadora.glb').then(g => (step(), g)),
      loadGLB(window.HAND_URL || base + 'hand-right.glb').then(g => (step(), g)),
      loadCharacters(base, step),
    ]);
    this.handTemplate = hand.scene; this.charGLTF = chars;
    this.setupCortadora(cort);
    this.buildPost();
    addEventListener('resize', () => this.resize()); this.resize();
    this.camMode = 'seat';
    this.bindLook(canvas);
    r.setAnimationLoop(() => this.frame());
  }

  // ---------- mundo ----------
  buildRoom() {
    const s = this.scene;
    const ft = concreteTex(512); ft.repeat.set(6, 6);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshStandardMaterial({ map: ft, roughness: .9 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
    const bt = brickTex(512); bt.repeat.set(6, 1.5);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 5, 40, 1, true), new THREE.MeshStandardMaterial({ map: bt, roughness: .95, side: THREE.BackSide }));
    wall.position.y = 2.5; s.add(wall);
    const beamMat = new THREE.MeshStandardMaterial({ map: woodTex(256, [20, 12, 8], [60, 36, 20]), roughness: .8 });
    for (let i = -2; i <= 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(11, .25, .3), beamMat); b.position.set(0, 3.4, i * 1.6); s.add(b); }
    const barrelMat = new THREE.MeshStandardMaterial({ map: woodTex(256, [30, 18, 10], [80, 46, 24]), roughness: .7 });
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + .3, b = new THREE.Mesh(new THREE.CylinderGeometry(.35, .38, 1, 16), barrelMat);
      b.position.set(Math.cos(a) * 4.6, .5, Math.sin(a) * 4.6); b.castShadow = b.receiveShadow = true; s.add(b);
    }
  }

  buildTable() {
    const s = this.scene;
    this.tableMat = new THREE.MeshStandardMaterial({ map: woodTex(MOBILE ? 512 : 1024), roughness: .5 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R, .07, 64), this.tableMat);
    top.position.y = TABLE_Y - .035; top.receiveShadow = top.castShadow = true; s.add(top);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R, .035, 10, 64), new THREE.MeshStandardMaterial({ color: 0x2a160c, roughness: .5 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = TABLE_Y - .035; s.add(rim);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.18, .4, TABLE_Y - .07, 16), this.tableMat);
    leg.position.y = (TABLE_Y - .07) / 2; leg.castShadow = true; s.add(leg);
    this.tray = new THREE.Group(); this.tray.position.y = TABLE_Y; s.add(this.tray);
    const { col, rough } = rustTex(256); this.rust = { col, rough };
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(.48, .5, .04, 48), new THREE.MeshStandardMaterial({ map: col, roughnessMap: rough, metalness: .6, roughness: 1 }));
    tray.position.y = .02; tray.castShadow = tray.receiveShadow = true; this.tray.add(tray);

    // velas: son la luz principal de la escena
    this.candles = [];
    const wax = new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: .45, emissive: 0x3a1a05, emissiveIntensity: .25 });
    const fTex = flameTexture(), gTex = glowTexture();
    const N = MOBILE ? 4 : 6, SH = MOBILE ? 0 : 3;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + .26, rr = i % 2 ? .78 : .7, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const h = .09 + ((i * 37) % 10) / 100;
      const g = new THREE.Group(); g.position.set(x, TABLE_Y, z); s.add(g);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(.024, .028, h, 16), wax); c.position.y = h / 2; c.castShadow = true; g.add(c);
      for (let d = 0; d < 3; d++) { const drip = new THREE.Mesh(new THREE.CapsuleGeometry(.006, .03 + Math.random() * .03, 3, 6), wax); const da = Math.random() * 6.28; drip.position.set(Math.cos(da) * .025, h - .03, Math.sin(da) * .025); g.add(drip); }
      const puddle = new THREE.Mesh(new THREE.CylinderGeometry(.05, .055, .006, 16), wax); puddle.position.y = .003; g.add(puddle);
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(.0015, .0015, .012, 4), new THREE.MeshBasicMaterial({ color: 0x111111 })); wick.position.y = h + .006; g.add(wick);
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: fTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      flame.scale.set(.026, .055, 1); flame.position.y = h + .03; g.add(flame);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .9 }));
      glow.scale.set(.32, .32, 1); glow.position.y = h + .03; g.add(glow);
      const L = new THREE.PointLight(0xff8f3a, .95, 6, 1.6); L.position.y = h + .14;
      if (i < SH) { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.bias = -.002; L.shadow.radius = 6; L.shadow.camera.near = .02; }
      g.add(L);
      this.candles.push({ flame, glow, light: L, seed: i * 13.1, base: .95 });
    }
  }

  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x6a5446, 0x120808, .5));
    this.lampPivot = new THREE.Group(); this.lampPivot.position.set(0, 3.3, 0); s.add(this.lampPivot);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    cord.position.y = -.7; this.lampPivot.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(.32, .22, 24, 1, true), new THREE.MeshStandardMaterial({ map: this.rust.col, metalness: .7, roughness: .6, side: THREE.DoubleSide }));
    shade.position.y = -1.45; this.lampPivot.add(shade);
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(.06, 12, 12), new THREE.MeshBasicMaterial({ color: 0x1a1510 }));
    this.bulb.position.y = -1.52; this.lampPivot.add(this.bulb);
    // la lámpara está apagada: solo se prende para avisos (luz roja del Picoteador, explosión)
    const L = this.lamp = new THREE.PointLight(0xff2010, 0, 7, 1.6);
    L.position.y = -1.56; this.lampPivot.add(L);
    this.lampTarget = 0;
    const moon = new THREE.DirectionalLight(0x4a5a80, .12); moon.position.set(-3, 4, -2); s.add(moon);
  }

  setupCortadora(gltf) {
    const root = gltf.scene, R = this.rust;
    const bladeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#c8ccd2'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 40; i++) drawSplat(g, Math.random() * 256, 160 + Math.random() * 110, 12 + Math.random() * 24, .9); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const mats = {
      Hierro: new THREE.MeshStandardMaterial({ map: R.col, roughnessMap: R.rough, metalness: .55, roughness: 1 }),
      Acero: new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 1, roughness: .25 }),
      Cuchilla: new THREE.MeshStandardMaterial({ map: bladeTex, metalness: .9, roughness: .2 }),
      Bronce: new THREE.MeshStandardMaterial({ color: 0x9c6a28, metalness: 1, roughness: .35 }),
      Perilla: new THREE.MeshPhysicalMaterial({ color: 0x8a0a06, roughness: .25, clearcoat: .8 }),
      Cuero: new THREE.MeshStandardMaterial({ color: 0x24120a, roughness: .75 }),
      Madera: new THREE.MeshStandardMaterial({ map: woodTex(256, [30, 16, 8], [90, 50, 24]), roughness: .6 }),
      Vidrio: new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .2, roughness: .05 }),
      Dial: new THREE.MeshStandardMaterial({ color: 0xd8ccaa, roughness: .5 }),
      Sangre: new THREE.MeshPhysicalMaterial({ color: 0x3a0000, roughness: .08, clearcoat: 1 }),
    };
    root.traverse(o => { if (o.isMesh) { o.material = mats[o.material.name] || mats.Hierro; o.castShadow = true; o.receiveShadow = true; } });
    root.scale.setScalar(1.15);
    this.cort = root; this.tray.add(root); root.position.y = .04;
    this.blade = root.getObjectByName('Cuchilla'); this.bladeY = this.blade.position.y;
    this.lever = root.getObjectByName('Palanca'); this.leverRX = this.lever.rotation.x;
    this.needle = root.getObjectByName('Aguja');
    this.mouth = root.getObjectByName('AroCuero');
  }

  buildPost() {
    const comp = this.composer = new EffectComposer(this.renderer);
    comp.addPass(new RenderPass(this.scene, this.cam));
    if (!MOBILE) { this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .4, .5, .9); comp.addPass(this.bloom); }
    this.fxPass = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, time: { value: 0 }, red: { value: 0 }, ca: { value: .0015 }, vig: { value: 1.1 } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform sampler2D tDiffuse;uniform float time,red,ca,vig;varying vec2 vUv;
        float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        void main(){vec2 d=vUv-.5;float l=length(d);vec2 o=d*ca*(1.+red*6.);
        vec3 c=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b);
        c*=1.-smoothstep(.38,.95,l*vig);
        c=mix(c,c*vec3(1.4,.35,.3),red);
        c+=(h(vUv*vec2(913.,577.)+time)-.5)*.04;
        gl_FragColor=vec4(c,1.);}`,
    });
    comp.addPass(this.fxPass);
    comp.addPass(new OutputPass());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.composer?.setSize(w, h);
    this.cam.aspect = w / h; this.cam.fov = w < h ? 70 : 52; this.cam.updateProjectionMatrix();
  }

  // ---------- mirar alrededor (arrastrar) ----------
  bindLook(canvas) {
    let drag = null;
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, yaw: this.look.yaw, pitch: this.look.pitch }; canvas.setPointerCapture?.(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      const k = 2.2 / Math.min(innerWidth, innerHeight);
      this.look.yaw = Math.max(-1.35, Math.min(1.35, drag.yaw - (e.clientX - drag.x) * k));
      this.look.pitch = Math.max(-.45, Math.min(.35, drag.pitch - (e.clientY - drag.y) * k));
    });
    const end = () => drag = null;
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft' || e.key === 'a') this.look.yaw = Math.min(1.35, this.look.yaw + .2);
      if (e.key === 'ArrowRight' || e.key === 'd') this.look.yaw = Math.max(-1.35, this.look.yaw - .2);
    });
  }
  updateAim() {
    const dir = new THREE.Vector3(); this.cam.getWorldDirection(dir);
    let best = null, bestA = .45;
    for (const ch of this.chars.values()) {
      if (ch.id === this.myId || !ch.headW) continue;
      const to = ch.headW.clone().sub(this.cam.position).normalize(), a = to.angleTo(dir);
      if (a < bestA) { bestA = a; best = ch.id; }
    }
    if (best !== this.aimId) { this.aimId = best; this.onAim?.(best); }
  }

  // ---------- sangre ----------
  buildBlood() {
    const c = this.bloodCanvas = document.createElement('canvas'); c.width = c.height = MOBILE ? 1024 : 2048;
    this.bloodG = c.getContext('2d');
    this.bloodTex = new THREE.CanvasTexture(c); this.bloodTex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshPhysicalMaterial({ map: this.bloodTex, transparent: true, roughness: .12, clearcoat: 1, clearcoatRoughness: .1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(TABLE_R, 64), m);
    disc.rotation.x = -Math.PI / 2; disc.position.y = TABLE_Y + .001; disc.receiveShadow = true; this.scene.add(disc);
    const MAX = 800;
    this.dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(.0045, 6, 5), new THREE.MeshPhysicalMaterial({ color: 0x420000, roughness: .3, clearcoat: .4 }), MAX);
    this.dropMesh.count = 0; this.dropMesh.frustumCulled = false; this.scene.add(this.dropMesh);
    this.dropMax = MAX; this.bloodDirty = false;
  }
  paintBlood(x, z, r) {
    if (x * x + z * z > TABLE_R * TABLE_R) return;
    const W = this.bloodCanvas.width, u = (x / TABLE_R + 1) / 2 * W, v = (z / TABLE_R + 1) / 2 * W;
    drawSplat(this.bloodG, u, v, r / (2 * TABLE_R) * W, .95);
    this.bloodDirty = true;
  }
  emitBlood(p, dir, n, speed = 2.4, spread = .9) {
    for (let i = 0; i < n && this.drops.length < this.dropMax; i++) {
      const v = dir.clone().multiplyScalar(speed * (.3 + Math.random())).add(V((Math.random() - .5) * spread * speed, Math.random() * speed * .8, (Math.random() - .5) * spread * speed));
      this.drops.push({ p: p.clone(), v, s: .5 + Math.random() * 1.1 });
    }
  }
  updateBlood(dt) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0), nv = V();
    let k = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.v.y -= 9.8 * dt; d.p.addScaledVector(d.v, dt);
      const onTable = d.p.x * d.p.x + d.p.z * d.p.z < TABLE_R * TABLE_R;
      if ((onTable && d.p.y <= TABLE_Y) || d.p.y <= 0) {
        if (onTable) this.paintBlood(d.p.x, d.p.z, .012 + .02 * d.s * Math.random());
        this.drops.splice(i, 1); continue;
      }
      for (const ch of this.chars.values()) {
        if (ch.headW && d.p.distanceToSquared(ch.headW) < .04) { this.stainChar(ch, d.p); this.drops.splice(i, 1); break; }
      }
    }
    for (const d of this.drops) { const sp = d.v.length(); q.setFromUnitVectors(up, nv.copy(d.v).divideScalar(sp || 1)); m.compose(d.p, q, V(d.s, d.s * (1 + Math.min(sp * .9, 4)), d.s)); this.dropMesh.setMatrixAt(k++, m); }
    this.dropMesh.count = k; this.dropMesh.instanceMatrix.needsUpdate = true;
    if (this.bloodDirty) { this.bloodTex.needsUpdate = true; this.bloodDirty = false; }
  }
  stainChar(ch, worldP) {
    if (ch.stains >= 40) return; ch.stains++;
    const local = ch.root.worldToLocal(worldP.clone());
    const sp = new THREE.Mesh(this.stainGeo ||= new THREE.SphereGeometry(.012, 6, 4), this.stainMat ||= new THREE.MeshPhysicalMaterial({ color: 0x4a0000, roughness: .1, clearcoat: 1 }));
    sp.scale.set(1 + Math.random(), .35, 1 + Math.random()); sp.position.copy(local); sp.lookAt(ch.root.worldToLocal(this.cam.position.clone()));
    ch.root.add(sp); ch.stainMeshes.push(sp);
  }

  // ---------- personajes ----------
  addChar(p, idx) {
    const root = new THREE.Group(); this.scene.add(root);
    const hash = [...p.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
    const file = CHAR_FILES[(idx + hash) % CHAR_FILES.length];
    const c = new Character(this.charGLTF[file]);
    // sentarlo en la silla, de frente a la mesa
    c.model.updateMatrixWorld(true);
    const hipW = c.bones.Hips.getWorldPosition(V()), headW = c.bones.Head.getWorldPosition(V());
    const sc = .5 / (headW.y - hipW.y);
    c.model.scale.setScalar(sc);
    c.model.position.set(-hipW.x * sc, .52 - hipW.y * sc, -.1 - hipW.z * sc);
    const ch = { id: p.id, root, c, stains: 0, stainMeshes: [] };
    const chairMat = this.chairMat ||= new THREE.MeshStandardMaterial({ map: woodTex(256, [26, 14, 8], [70, 40, 20]), roughness: .7 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(.5, .05, .45), chairMat); seat.position.set(0, .44, -.12); seat.castShadow = seat.receiveShadow = true; root.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(.5, .75, .05), chairMat); back.position.set(0, .8, -.37); back.castShadow = true; root.add(back);
    for (const [x, z] of [[-.22, .08], [.22, .08], [-.22, -.33], [.22, -.33]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.04, .44, .04), chairMat); l.position.set(x, .22, z); root.add(l); }
    ch.chair = [seat, back];
    root.add(c.model);
    // el antebrazo derecho del modelo se reemplaza por uno nuestro, con la mano de verdad
    c.bones.LowerArmR?.scale.setScalar(.0001);
    ch.armMat = new THREE.MeshStandardMaterial({ color: c.shirtColor.clone().multiplyScalar(.7), roughness: .9 });
    ch.arm = new THREE.Mesh(new THREE.CapsuleGeometry(.032, 1, 4, 10), ch.armMat); ch.arm.castShadow = true; root.add(ch.arm);
    const hand = new Hand(this.handTemplate, c.skinColor, this.stumpMat);
    hand.group.scale.setScalar(1.15);
    ch.hand = hand; root.add(hand.group);
    ch.rest = { pos: V(-.2, TABLE_Y + .02, .72), rot: new THREE.Euler(0, .15, 0, 'YXZ') };
    hand.group.position.copy(ch.rest.pos); hand.group.rotation.copy(ch.rest.rot);
    ch.handTarget = { pos: ch.rest.pos.clone(), rot: ch.rest.rot.clone(), pose: REST_POSE.slice() };
    ch.headBase = c.bones.Head?.quaternion.clone();
    ch.torsoBase = c.bones.Torso?.quaternion.clone();
    ch.label = this.makeLabel(p.name, p.color); root.add(ch.label);
    ch.tag = null; ch.name = p.name; ch.color = p.color;
    this.chars.set(p.id, ch);
    return ch;
  }

  makeLabel(text, color) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
    g.font = '600 62px Oswald, "Arial Narrow", sans-serif'; g.textAlign = 'center';
    g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 12; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.6)';
    g.strokeText(text, 256, 84); g.fillStyle = color; g.fillText(text, 256, 84);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    sp.scale.set(.5, .125, 1); sp.renderOrder = 10; return sp;
  }
  setTag(pid, text, color = '#f1e6d2') {
    const ch = this.chars.get(pid); if (!ch) return;
    if (ch.tag) { ch.root.remove(ch.tag); ch.tag.material.map.dispose(); ch.tag = null; }
    if (!text) return;
    ch.tag = this.makeLabel(text, color); ch.tag.scale.multiplyScalar(.8); ch.root.add(ch.tag);
  }
  clearTags() { for (const id of this.chars.keys()) this.setTag(id, ''); }

  setPlayers(players, myId) {
    this.myId = myId;
    for (const [id, ch] of this.chars) if (!players.find(p => p.id === id)) { this.scene.remove(ch.root); this.chars.delete(id); }
    const n = players.length, me = Math.max(0, players.findIndex(p => p.id === myId));
    players.forEach((p, i) => {
      const ch = this.chars.get(p.id) || this.addChar(p, i);
      if (ch.name !== p.name) { ch.root.remove(ch.label); ch.label = this.makeLabel(p.name, p.color); ch.root.add(ch.label); ch.name = p.name; }
      const a = ((i - me) / n) * Math.PI * 2;
      ch.angle = a;
      ch.root.position.set(Math.sin(a) * SEAT_R, 0, Math.cos(a) * SEAT_R);
      ch.root.rotation.y = a + Math.PI;
      const isMe = p.id === myId;
      ch.c.model.visible = !isMe; ch.label.visible = !isMe; ch.chair.forEach(o => o.visible = !isMe);
      ch.isMe = isMe;
      ch.out = p.out;
      if (!ch.busy) p.fingers.forEach((f, k) => ch.hand.setAlive(k, !!f));
    });
  }

  seatCam() {
    const me = this.chars.get(this.myId);
    const a = me ? me.angle : 0, d = SEAT_R - .08;
    const pos = V(Math.sin(a) * d, 1.55, Math.cos(a) * d);
    const fwdYaw = a + Math.PI + this.look.yaw, pitch = -.42 + this.look.pitch;
    const look = pos.clone().add(V(Math.sin(fwdYaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(fwdYaw) * Math.cos(pitch)));
    return { pos, look };
  }

  // ---------- gestos ----------
  gesture(pid, gid, targetId) {
    const ch = this.chars.get(pid), g = GESTURES.find(g => g.id === gid);
    if (!ch || !g || ch.busy) return;
    const target = this.chars.get(targetId) || null;
    ch.gest = { g, t: 0, dur: g.anim === 'twist' ? 3 : 2.4, target };
  }
  gestureFrame(ch, dt) {
    const G = ch.gest, T = ch.handTarget;
    if (!G) return;
    G.t += dt; const t = G.t, k = cl(t / .3) * cl((G.dur - t) / .35);
    if (t > G.dur) { ch.gest = null; return; }
    T.pose = G.g.pose.map(e => 1 - e);
    // hacia dónde apunta: el jugador elegido, o al centro de la mesa
    let tgtLocal;
    if (G.target) tgtLocal = ch.root.worldToLocal(G.target.headW ? G.target.headW.clone() : G.target.root.getWorldPosition(V()).add(V(0, 1.2, 0)));
    else if (ch.isMe) { const d = V(); this.cam.getWorldDirection(d); tgtLocal = ch.root.worldToLocal(this.cam.position.clone().addScaledVector(d, 3)); }
    else tgtLocal = V(0, 1.1, SEAT_R);
    const base = ch.isMe ? V(-.14, 1.22, .55) : V(-.2, 1.15, .4);
    const dir = tgtLocal.clone().sub(base); dir.y = 0; dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const reach = ch.isMe ? .25 : .14;
    let pos = base.clone().addScaledVector(dir, reach), rot = new THREE.Euler(-Math.PI / 2, yaw + Math.PI, 0, 'YXZ');
    const side = new THREE.Euler(-.12, yaw, Math.PI / 2, 'YXZ'); // dedos hacia el objetivo
    switch (G.g.anim) {
      case 'raise': pos.y += Math.sin(t * 4) * .012; break;
      case 'twist': rot.y = yaw + Math.PI * 2 - Math.PI * cl((t - .3) / 2); pos.y += .05 * cl(t / 2); break;
      case 'shake': rot.x = -Math.PI / 2.3; pos.y += Math.sin(t * 22) * .035; break;
      case 'point': rot = side; pos.addScaledVector(dir, .06); pos.y -= .1; break;
      case 'look': {
        const a = cl((t - .8) / .3), eyes = ch.isMe ? V(-.08, 1.5, .2) : V(-.1, 1.3, .05);
        pos = eyes.lerp(pos.clone().add(V(0, -.05, 0)), a);
        rot = new THREE.Euler(-.12, lerp(Math.PI, yaw, a), Math.PI / 2, 'YXZ'); break;
      }
      case 'swipe': pos = V(lerp(.14, -.3, ease(cl((t - .3) / .7))), 1.14, ch.isMe ? .35 : -.02); rot = new THREE.Euler(0, -Math.PI / 2, Math.PI / 2, 'YXZ'); break;
      case 'gun': { const rec = t > 1 && t < 1.25 ? (1.25 - t) * 3 : 0; rot = new THREE.Euler(-.12 - rec, yaw, Math.PI / 2, 'YXZ'); pos.y -= .1; if (t > 1 && !G.shot) { G.shot = 1; this.onSfx?.('pew'); } break; }
      case 'thumbup': rot = new THREE.Euler(0, yaw, Math.PI / 2, 'YXZ'); pos.y += Math.sin(t * 4) * .012; break;
      case 'thumbdown': rot = new THREE.Euler(0, yaw, -Math.PI / 2, 'YXZ'); pos.y += -cl(t / 1.5) * .12 + .04; break;
      case 'wave': rot.z = Math.sin(t * 9) * .5; break;
      case 'slap': { const s = Math.abs(Math.sin(t * 3.2)); pos = ch.rest.pos.clone().add(V(0, s * .12, 0)); rot = ch.rest.rot.clone(); if (s < .12 && !G.lastSlap) this.onSfx?.('clap'); G.lastSlap = s < .12; break; }
      case 'drum': pos = ch.rest.pos.clone().add(V(0, .02, 0)); rot = ch.rest.rot.clone(); T.pose = [0, 1, 2, 3, 4].map(i => .45 - .35 * Math.sin(t * 16 - i * 1.1)); break;
      case 'punch': { const ph = cl((t - .2) / .5); pos = ch.rest.pos.clone().add(V(0, Math.sin(ph * Math.PI) * .3, -.05)); rot = new THREE.Euler(-.3, 0, Math.PI / 2, 'YXZ'); if (ph >= 1 && !G.slam) { G.slam = 1; this.onSfx?.('slam'); this.shake = Math.max(this.shake, .5); } break; }
    }
    T.pos.copy(pos).lerp(ch.rest.pos, 1 - k);
    T.rot = new THREE.Euler(lerp(ch.rest.rot.x, rot.x, k), lerpAngle(ch.rest.rot.y, rot.y, k), lerp(ch.rest.rot.z, rot.z, k), 'YXZ');
    if (k < 1) T.pose = T.pose.map((v, i) => lerp(REST_POSE[i], v, k));
  }

  setPose(pid, pose, hold = 0) { const ch = this.chars.get(pid); if (ch) { ch.poseOverride = pose.map(e => 1 - e); ch.poseUntil = this.time + hold; } }
  pressHand(pid, down) { const ch = this.chars.get(pid); if (ch) ch.pressed = down; }

  updateChar(ch, dt) {
    const T = ch.handTarget;
    if (!ch.busy) {
      T.pos.copy(ch.rest.pos); T.rot = ch.rest.rot.clone(); T.pose = REST_POSE.slice();
      if (ch.poseOverride && this.time < ch.poseUntil) T.pose = ch.poseOverride;
      if (ch.shakeHand) { T.pos.y += Math.abs(Math.sin(this.time * 9)) * .12; T.pose = [1, 1, 1, 1, 1]; }
      if (ch.pressed) { T.pos.y -= .004; T.pose = [.1, 0, 0, 0, 0]; }
      if (ch.ready) T.pos.y += .05 + Math.sin(this.time * 3 + ch.angle) * .01;
      this.gestureFrame(ch, dt);
    }
    const h = ch.hand.group, s = Math.min(1, dt * (ch.busy ? 14 : 10));
    h.position.lerp(T.pos, s);
    h.rotation.set(lerp(h.rotation.x, T.rot.x, s), lerpAngle(h.rotation.y, T.rot.y, s), lerp(h.rotation.z, T.rot.z, s), 'YXZ');
    for (let i = 0; i < 5; i++) ch.hand.setCurl(i, lerp(ch.hand.curl[i], T.pose[i] ?? .2, Math.min(1, dt * 14)));
    // cabeza: mira a la acción
    const c = ch.c, head = c.bones.Head;
    if (head && ch.headBase) {
      const look = this.lookAt || V(0, TABLE_Y + .2, 0);
      const lp = ch.root.worldToLocal(look.clone());
      const yaw = Math.max(-.7, Math.min(.7, Math.atan2(lp.x, lp.z)));
      let q = ch.headBase.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(ch.out ? .6 : 0, yaw * .8, 0)));
      if (ch.scream > 0) { ch.scream -= dt; q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.35 * Math.min(1, ch.scream) + Math.sin(this.time * 45) * .05, 0, Math.sin(this.time * 31) * .06))); }
      head.quaternion.slerp(q, Math.min(1, dt * 6));
    }
    if (c.bones.Torso && ch.torsoBase) c.bones.Torso.quaternion.slerp(ch.torsoBase.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(ch.out ? .45 : 0, 0, 0))), Math.min(1, dt * 3));
    c.model.updateMatrixWorld(true);
    // antebrazo: del codo del modelo a la muñeca de nuestra mano
    const elbowW = (c.bones.LowerArmR || c.bones.UpperArmR).getWorldPosition(V());
    const a = ch.isMe ? V(-.22, 1.05, .1) : ch.root.worldToLocal(elbowW);
    const wrist = h.position.clone().add(V(0, .012, -.05).applyEuler(h.rotation));
    const mid = a.clone().add(wrist).multiplyScalar(.5), d = wrist.clone().sub(a), L = d.length();
    ch.arm.position.copy(mid); ch.arm.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); ch.arm.scale.set(1, Math.max(.05, (L - .06) / 1.08), 1);
    const hw = head ? head.getWorldPosition(V()) : ch.root.getWorldPosition(V()).add(V(0, 1.3, 0));
    ch.headW = hw;
    const hl = ch.root.worldToLocal(hw.clone());
    ch.label.position.set(hl.x, hl.y + .36, hl.z);
    if (ch.tag) ch.tag.position.set(hl.x, hl.y + .5, hl.z);
  }

  // ---------- íconos de manos (para la interfaz) ----------
  handIcons(defs, size = 160) {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setSize(size, size, false); r.setPixelRatio(1); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xfff0e0, 0x302020, 1.1));
    const key = new THREE.DirectionalLight(0xffd0a0, 2.2); key.position.set(1, 2, 3); sc.add(key);
    const cam = new THREE.PerspectiveCamera(30, 1, .01, 10); cam.position.set(0, 0, .75); cam.lookAt(0, 0, 0);
    const hand = new Hand(this.handTemplate, 0xd9a07a, this.stumpMat);
    const piv = new THREE.Group(); piv.add(hand.group); sc.add(piv);
    const out = defs.map(d => {
      for (let i = 0; i < 5; i++) { hand.setAlive(i, d.alive ? d.alive[i] : 1); hand.setCurl(i, d.curl[i]); }
      d.fn?.(hand);
      hand.group.rotation.copy(d.rot); hand.group.position.set(0, 0, 0);
      piv.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(hand.group, true), c = box.getCenter(V());
      hand.group.position.sub(c);
      const s = box.getSize(V()); cam.position.z = Math.max(s.x, s.y) * 2.1 + .02;
      r.render(sc, cam);
      let tips = null;
      if (d.tips) {
        piv.updateMatrixWorld(true);
        tips = [0, 1, 2, 3, 4].map(i => { const p = hand.tipWorld(i).lerp(hand.baseWorld(i), .18).project(cam); return [(p.x + 1) / 2, (1 - p.y) / 2]; });
      }
      return { url: r.domElement.toDataURL('image/png'), tips };
    });
    r.dispose();
    return out;
  }

  // ---------- acciones ----------
  spin(onTick) {
    const start = this.tray.rotation.y, end = start + Math.PI * (6 + Math.random() * 4);
    let last = start;
    this.anim(3, t => {
      this.tray.rotation.y = lerp(start, end, 1 - Math.pow(1 - t, 3));
      if (Math.floor(this.tray.rotation.y / .6) !== Math.floor(last / .6)) onTick?.();
      last = this.tray.rotation.y;
    });
  }
  anim(dur, fn, done) { this.anims.push({ t: 0, dur, fn, done }); }

  punish(pid, fi) {
    const ch = this.chars.get(pid); if (!ch) return;
    ch.busy = true; ch.gest = null;
    const T = ch.handTarget;
    const trayStart = this.tray.rotation.y;
    const dy = ((ch.angle - trayStart) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    const camFrom = this.cam.position.clone();
    let cut = false;
    this.camMode = 'cine';
    this.anim(4.5, t => {
      const time = t * 4.5;
      this.tray.rotation.y = trayStart + dy * ease(cl(time / .9));
      this.cort.updateMatrixWorld(true);
      const mouthW = this.mouth.getWorldPosition(V());
      const fwd = V(Math.sin(this.tray.rotation.y), 0, Math.cos(this.tray.rotation.y));
      this.lookAt = mouthW.clone();
      const inP = mouthW.clone().addScaledVector(fwd, .2).add(V(0, -.03, 0));
      const local = ch.root.worldToLocal(inP);
      const k = ease(cl((time - .8) / .7)) * (1 - ease(cl((time - 3.1) / .6)));
      T.pos.copy(ch.rest.pos).lerp(local, k);
      T.rot = new THREE.Euler(0, lerp(ch.rest.rot.y, 0, k), 0, 'YXZ');
      T.pose = [0, 1, 2, 3, 4].map(i => i === fi ? 0 : lerp(REST_POSE[i], .95, k));
      this.lever.rotation.x = this.leverRX + ease(cl((time - 1.6) / .4)) * 1.1 * (1 - cl((time - 3.4) / .6));
      const drop = time < 2.15 ? 0 : time < 2.3 ? ease((time - 2.15) / .15) : 1 - ease(cl((time - 3.2) / .9));
      this.blade.position.y = this.bladeY - drop * .2;
      this.needle.rotation.y = 1.2 - k * 2.4 + Math.sin(this.time * 30) * k * .1;
      if (time >= 2.3 && !cut) {
        cut = true;
        const cutP = ch.hand.baseWorld(fi);
        ch.hand.setAlive(fi, false);
        this.spawnFinger(ch, cutP, fwd);
        this.emitBlood(cutP, fwd.clone().add(V(0, .6, 0)), 260, 2.6, 1.3);
        this.emitBlood(cutP, fwd.clone().multiplyScalar(-1).add(V(0, .9, 0)), 120, 2.0, 1.4);
        for (let i = 0; i < 9; i++) this.paintBlood(cutP.x + fwd.x * (.1 + i * .04) + (Math.random() - .5) * .08, cutP.z + fwd.z * (.1 + i * .04) + (Math.random() - .5) * .08, .03 + Math.random() * .05);
        this.shake = 1.4; this.timeScale = .3; ch.scream = 1.6;
        this.fxPass.uniforms.red.value = 1;
        this.candles.forEach(c => c.kick = 1);
        this.onCut?.(pid === this.myId);
      }
      if (cut && time < 3.6) { const sp = ch.hand.baseWorld(fi); if (Math.random() < .6) this.emitBlood(sp, V(0, -.2, 0), 2, .5, 1); if (Math.random() < .08) this.paintBlood(sp.x, sp.z, .02); }
      if (time > 2.55) this.timeScale = lerp(this.timeScale, 1, .08);
      const side = V(-fwd.z, 0, fwd.x);
      const cinePos = mouthW.clone().addScaledVector(side, .85).addScaledVector(fwd, .75).add(V(0, .4, 0));
      if (time < .5) this.cam.position.lerpVectors(camFrom, cinePos, ease(time / .5));
      else if (time < 3.7) this.cam.position.copy(cinePos).addScaledVector(side, -(time - .5) * .06);
      this.camLook = mouthW.clone().addScaledVector(fwd, .12);
      if (time > 3.7) this.camMode = 'seat';
    }, () => { ch.busy = false; this.timeScale = 1; this.camMode = 'seat'; this.lookAt = null; });
  }

  spawnFinger(ch, p, fwd) {
    const mat = ch.hand.mat, g = new THREE.Group();
    const lens = [.042, .028, .022];
    let z = 0;
    lens.forEach((l, j) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(.0085 - j * .0008, l - .008, 4, 8), mat); m.rotation.x = Math.PI / 2; m.position.z = z + l / 2; z += l; m.castShadow = true; g.add(m); });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.0088, 8, 6), this.stumpMat); cap.scale.z = .5; g.add(cap);
    g.position.copy(p); this.scene.add(g);
    this.debris.push({ g, v: fwd.clone().multiplyScalar(1.6).add(V((Math.random() - .5) * .8, 2.2, (Math.random() - .5) * .8)), w: V(Math.random() * 14, Math.random() * 14, Math.random() * 14), rest: false });
    if (this.debris.length > 45) this.scene.remove(this.debris.shift().g);
  }
  updateDebris(dt) {
    for (const d of this.debris) {
      if (d.rest) continue;
      d.v.y -= 9.8 * dt; d.g.position.addScaledVector(d.v, dt);
      d.g.rotation.x += d.w.x * dt; d.g.rotation.y += d.w.y * dt; d.g.rotation.z += d.w.z * dt;
      if (Math.random() < .4) this.emitBlood(d.g.position, V(0, -.1, 0), 1, .3, .5);
      const p = d.g.position, onTable = p.x * p.x + p.z * p.z < TABLE_R * TABLE_R, floor = onTable ? TABLE_Y + .009 : .009;
      if (p.y < floor) {
        p.y = floor; d.v.y *= -.3; d.v.x *= .6; d.v.z *= .6; d.w.multiplyScalar(.5);
        if (onTable) this.paintBlood(p.x, p.z, .025);
        if (d.v.length() < .15) { d.rest = true; d.g.rotation.set(0, d.g.rotation.y, 0); }
      }
    }
  }

  boom() {
    this.shake = 1.8; this.fxPass.uniforms.red.value = .6;
    this.lamp.color.set(0xffe0b0); this.lamp.intensity = 90; this.lampTarget = 0;
    this.candles.forEach(c => c.kick = 2);
    this.emitBlood(V(0, TABLE_Y + .4, 0), V(0, 1, 0), 40, 3, 2);
  }
  setLampColor(c) { this.lamp.color.set(c); this.lampTarget = c === 0xff1a10 ? 14 : 0; this.bulb.material.color.set(this.lampTarget ? c : 0x1a1510); }
  setTension(x) { this.tension = x; }

  reset() {
    this.bloodG.clearRect(0, 0, this.bloodCanvas.width, this.bloodCanvas.height); this.bloodDirty = true;
    for (const d of this.debris) this.scene.remove(d.g); this.debris = []; this.drops = [];
    for (const ch of this.chars.values()) { ch.stainMeshes.forEach(m => ch.root.remove(m)); ch.stainMeshes = []; ch.stains = 0; }
  }

  // ---------- loop ----------
  frame() {
    const rdt = Math.min(this.clock.getDelta(), .1), dt = rdt * this.timeScale;
    this.time += dt;
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dt; a.fn(Math.min(1, a.t / a.dur));
      if (a.t >= a.dur) { this.anims.splice(i, 1); a.done?.(); }
    }
    for (const ch of this.chars.values()) this.updateChar(ch, dt);
    this.updateBlood(dt); this.updateDebris(dt);
    const tens = this.tension || 0;
    // velas: parpadeo independiente, se agitan con la tensión y con los golpes
    for (const c of this.candles) {
      c.kick = Math.max(0, (c.kick || 0) - rdt * 1.5);
      const n = fbm(this.time * 3.1 + c.seed, c.seed, 3), n2 = fbm(this.time * 11 + c.seed, 2.7, 2);
      const f = .78 + n * .35 + (n2 - .5) * (.12 + tens * .5 + c.kick * .6);
      c.light.intensity = c.base * Math.max(.25, f);
      c.flame.scale.set(.024 + (n2 - .5) * .006, .05 * (.85 + n * .4 + tens * .5 + c.kick * .4), 1);
      c.flame.material.rotation = (n2 - .5) * (.3 + c.kick);
      c.glow.material.opacity = .3 + f * .25;
    }
    this.lamp.intensity = lerp(this.lamp.intensity, this.lampTarget, .12);
    this.lampPivot.rotation.z = Math.sin(this.time * .7) * (.02 + this.shake * .03); this.lampPivot.rotation.x = Math.cos(this.time * .5) * .015;
    if (this.camMode === 'seat') {
      const seat = this.seatCam();
      this.cam.position.lerp(seat.pos.add(V(Math.sin(this.time * .4) * .015, Math.sin(this.time * .6) * .008, 0)), .08);
      this.camLook = (this.camLook || seat.look.clone()).lerp(seat.look, .15);
    }
    this.shake = Math.max(0, this.shake - rdt * 2.2);
    this.cam.lookAt(this.camLook);
    if (this.shake > 0) { this.cam.rotation.z += (Math.random() - .5) * this.shake * .05; this.cam.position.y += (Math.random() - .5) * this.shake * .02; }
    this.updateAim();
    const u = this.fxPass.uniforms; u.time.value = this.time % 100; u.red.value = Math.max(0, u.red.value - rdt * .9);
    u.ca.value = .0015 + tens * .004;
    this.composer.render();
  }
}
function lerpAngle(a, b, t) { let d = ((b - a) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; return a + d * t; }
