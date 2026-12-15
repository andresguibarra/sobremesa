// Escena 3D: sótano, mesa, La Cortadora, personajes, manos con dedos, sangre y efectos.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { woodTex, rustTex, brickTex, concreteTex, drawSplat, fbm } from './tex.js';
import { GESTURES } from './data.js';

const TABLE_Y = 0.78, TABLE_R = 1.4, SEAT_R = 1.95;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const cl = t => Math.max(0, Math.min(1, t));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const MOBILE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(innerWidth, innerHeight) < 600;
export const QUALITY = MOBILE ? 'baja' : 'alta';

export class Scene {
  async init(canvas, glbUrl, onProgress) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.__TEST__ });
    r.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.25 : 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .95;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const s = this.scene = new THREE.Scene();
    s.fog = new THREE.FogExp2(0x0a0606, .09);
    s.background = new THREE.Color(0x050303);
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
    s.environmentIntensity = .1;
    this.cam = new THREE.PerspectiveCamera(58, 1, .03, 40);
    this.clock = new THREE.Clock(); this.time = 0; this.timeScale = 1;
    this.chars = new Map(); this.debris = []; this.drops = []; this.anims = []; this.shake = 0;

    this.buildRoom(); this.buildTable(); this.buildLights(); this.buildBlood();
    await this.loadCortadora(glbUrl, onProgress);
    this.buildPost();
    addEventListener('resize', () => this.resize()); this.resize();
    this.camMode = 'seat';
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
    // vigas del techo
    const beamMat = new THREE.MeshStandardMaterial({ map: woodTex(256, [20, 12, 8], [60, 36, 20]), roughness: .8 });
    for (let i = -2; i <= 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(11, .25, .3), beamMat); b.position.set(0, 3.4, i * 1.6); s.add(b); }
    // barriles y estantes de fondo
    const barrelMat = new THREE.MeshStandardMaterial({ map: woodTex(256, [30, 18, 10], [80, 46, 24]), roughness: .7 });
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + .3, b = new THREE.Mesh(new THREE.CylinderGeometry(.35, .38, 1, 16), barrelMat);
      b.position.set(Math.cos(a) * 4.6, .5, Math.sin(a) * 4.6); b.castShadow = b.receiveShadow = true; s.add(b);
    }
  }

  buildTable() {
    const s = this.scene;
    const wt = woodTex(MOBILE ? 512 : 1024);
    this.tableMat = new THREE.MeshStandardMaterial({ map: wt, roughness: .55 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R, .07, 64), this.tableMat);
    top.position.y = TABLE_Y - .035; top.receiveShadow = top.castShadow = true; s.add(top);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R, .035, 10, 64), new THREE.MeshStandardMaterial({ color: 0x2a160c, roughness: .5 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = TABLE_Y - .035; s.add(rim);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.18, .4, TABLE_Y - .07, 16), this.tableMat);
    leg.position.y = (TABLE_Y - .07) / 2; leg.castShadow = true; s.add(leg);
    // bandeja giratoria
    this.tray = new THREE.Group(); this.tray.position.y = TABLE_Y; s.add(this.tray);
    const { col, rough } = rustTex(256);
    this.rust = { col, rough };
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(.48, .5, .04, 48), new THREE.MeshStandardMaterial({ map: col, roughnessMap: rough, metalness: .6, roughness: 1 }));
    tray.position.y = .02; tray.castShadow = tray.receiveShadow = true; this.tray.add(tray);
    // velas
    this.flames = [];
    const candleMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: .6 });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb04a });
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + .4, x = Math.cos(a) * .95, z = Math.sin(a) * .95;
      const h = .1 + Math.random() * .08;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(.025, .028, h, 12), candleMat); c.position.set(x, TABLE_Y + h / 2, z); c.castShadow = true; s.add(c);
      const f = new THREE.Mesh(new THREE.SphereGeometry(.014, 8, 8), flameMat); f.scale.set(1, 2.2, 1); f.position.set(x, TABLE_Y + h + .025, z); s.add(f);
      this.flames.push(f);
    }
  }

  buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0x3a4a6a, 0x120808, .16));
    // lámpara colgante
    this.lampPivot = new THREE.Group(); this.lampPivot.position.set(0, 3.3, 0); s.add(this.lampPivot);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    cord.position.y = -.7; this.lampPivot.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(.32, .22, 24, 1, true), new THREE.MeshStandardMaterial({ map: this.rust.col, metalness: .7, roughness: .6, side: THREE.DoubleSide }));
    shade.position.y = -1.45; this.lampPivot.add(shade);
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(.06, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
    this.bulb.position.y = -1.52; this.lampPivot.add(this.bulb);
    const L = this.lamp = new THREE.PointLight(0xffb070, 11, 7, 2);
    L.position.y = -1.56; L.castShadow = true;
    L.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048); L.shadow.bias = -.0006; L.shadow.radius = 4;
    this.lampPivot.add(L);
    this.lampBase = 11; this.lampColor = new THREE.Color(0xffb070);
    this.candleLight = new THREE.PointLight(0xff8a3a, 1, 3, 2); this.candleLight.position.set(0, TABLE_Y + 1.1, 0); s.add(this.candleLight);
    const rimL = new THREE.DirectionalLight(0x6070a0, .25); rimL.position.set(-3, 4, -2); s.add(rimL);
  }

  async loadCortadora(url, onProgress) {
    const loader = new GLTFLoader();
    const gltf = url.startsWith('data:')
      ? await new Promise((res, rej) => { const bin = atob(url.split(',')[1]), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); loader.parse(buf.buffer, '', res, rej); })
      : await new Promise((res, rej) => loader.load(url, res, e => e.total && onProgress?.(e.loaded / e.total), rej));
    const root = gltf.scene;
    const R = this.rust;
    const bladeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#c8ccd2'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 40; i++) drawSplat(g, Math.random() * 256, 160 + Math.random() * 110, 12 + Math.random() * 24, .9); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const mats = {
      Hierro: new THREE.MeshStandardMaterial({ map: R.col, roughnessMap: R.rough, metalness: .55, roughness: 1 }),
      Acero: new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 1, roughness: .25 }),
      Cuchilla: new THREE.MeshStandardMaterial({ map: bladeTex, metalness: .9, roughness: .2 }),
      Bronce: new THREE.MeshStandardMaterial({ color: 0x9c6a28, metalness: 1, roughness: .35 }),
      Perilla: new THREE.MeshPhysicalMaterial({ color: 0x8a0a06, roughness: .25, clearcoat: .8 }),
      Cuero: new THREE.MeshStandardMaterial({ color: 0x24120a, roughness: .75 }),
      Madera: new THREE.MeshStandardMaterial({ map: woodTex(256, [30, 16, 8], [90, 50, 24]), roughness: .6 }),
      Vidrio: new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .2, roughness: .05, metalness: 0 }),
      Dial: new THREE.MeshStandardMaterial({ color: 0xd8ccaa, roughness: .5 }),
      Sangre: new THREE.MeshPhysicalMaterial({ color: 0x3a0000, roughness: .08, clearcoat: 1 }),
    };
    root.traverse(o => {
      if (o.isMesh) { o.material = mats[o.material.name] || mats.Hierro; o.castShadow = true; o.receiveShadow = true; }
    });
    const scale = 1.15;
    root.scale.setScalar(scale);
    this.cort = root; this.tray.add(root); root.position.y = .04;
    this.blade = root.getObjectByName('Cuchilla'); this.bladeY = this.blade.position.y;
    this.lever = root.getObjectByName('Palanca'); this.leverRX = this.lever.rotation.x;
    this.needle = root.getObjectByName('Aguja');
    this.mouth = root.getObjectByName('AroCuero');
  }

  buildPost() {
    const r = this.renderer, comp = this.composer = new EffectComposer(r);
    comp.addPass(new RenderPass(this.scene, this.cam));
    if (!MOBILE) { this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .45, .5, .92); comp.addPass(this.bloom); }
    this.fxPass = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, time: { value: 0 }, red: { value: 0 }, ca: { value: .0015 }, vig: { value: 1.1 } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform sampler2D tDiffuse;uniform float time,red,ca,vig;varying vec2 vUv;
        float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        void main(){vec2 d=vUv-.5;float l=length(d);vec2 o=d*ca*(1.+red*6.);
        vec3 c=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b);
        c*=1.-smoothstep(.35,.95,l*vig);
        c=mix(c,c*vec3(1.4,.35,.3),red);
        c+=(h(vUv*vec2(913.,577.)+time)-.5)*.045;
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

  // ---------- sangre ----------
  buildBlood() {
    const c = this.bloodCanvas = document.createElement('canvas'); c.width = c.height = MOBILE ? 1024 : 2048;
    this.bloodG = c.getContext('2d');
    this.bloodTex = new THREE.CanvasTexture(c); this.bloodTex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshPhysicalMaterial({ map: this.bloodTex, transparent: true, roughness: .12, clearcoat: 1, clearcoatRoughness: .1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const disc = this.bloodDisc = new THREE.Mesh(new THREE.CircleGeometry(TABLE_R, 64), m);
    disc.rotation.x = -Math.PI / 2; disc.position.y = TABLE_Y + .001; disc.receiveShadow = true; this.scene.add(disc);
    const MAX = 700;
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
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    let k = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.v.y -= 9.8 * dt; d.p.addScaledVector(d.v, dt);
      const onTable = d.p.x * d.p.x + d.p.z * d.p.z < TABLE_R * TABLE_R;
      if ((onTable && d.p.y <= TABLE_Y) || d.p.y <= 0) {
        if (onTable) this.paintBlood(d.p.x, d.p.z, .012 + .02 * d.s * Math.random());
        this.drops.splice(i, 1); continue;
      }
      // salpica a los personajes cercanos
      for (const ch of this.chars.values()) {
        if (ch.headW && d.p.distanceToSquared(ch.headW) < .03) { this.stainChar(ch, d.p); this.drops.splice(i, 1); break; }
      }
    }
    const up = V(0, 1, 0), nv = V();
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
  makeHand(skinMat) {
    const hand = new THREE.Group(), S = 1.3;
    hand.scale.setScalar(S);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(.05, 18, 12), skinMat);
    palm.scale.set(.92, .34, 1); palm.position.set(0, 0, .048); palm.castShadow = true; hand.add(palm);
    const knuck = new THREE.Mesh(new THREE.CapsuleGeometry(.016, .06, 4, 8), skinMat); knuck.rotation.z = Math.PI / 2; knuck.position.set(0, 0, .088); hand.add(knuck);
    const defs = [ // [x, z, largos de falanges, eje]
      [.046, .03, [.032, .028], true],
      [.031, .092, [.04, .026, .022]],
      [.01, .095, [.045, .03, .024]],
      [-.011, .093, [.042, .028, .022]],
      [-.032, .088, [.032, .022, .019]],
    ];
    const fingers = [];
    const stumpMat = this.stumpMat ||= new THREE.MeshPhysicalMaterial({ color: 0x6a0303, roughness: .15, clearcoat: 1 });
    defs.forEach(([x, z, lens, thumb], i) => {
      const base = new THREE.Group(); base.position.set(x, 0, z);
      if (thumb) base.rotation.y = .9;
      hand.add(base);
      let parent = base; const segs = [];
      lens.forEach((len, j) => {
        const g = new THREE.Group(); g.position.z = j === 0 ? 0 : lens[j - 1];
        const r = (thumb ? .011 : .0095) * (1 - j * .1);
        const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - r, 4, 8), skinMat);
        m.rotation.x = Math.PI / 2; m.position.z = len / 2; m.castShadow = true;
        g.add(m); parent.add(g); parent = g; segs.push(g);
      });
      const stump = new THREE.Mesh(new THREE.CapsuleGeometry(.01, .006, 4, 8), skinMat); stump.rotation.x = Math.PI / 2; stump.position.z = .006;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(.0105, 8, 6), stumpMat); cap.scale.z = .5; cap.position.z = .013; stump.add(cap);
      stump.visible = false; base.add(stump);
      fingers.push({ base, segs, lens, thumb, stump, ext: 1, alive: true });
    });
    return { hand, fingers };
  }

  addChar(p) {
    const root = new THREE.Group(); this.scene.add(root);
    const skinTones = [0xd9a07a, 0xc68a62, 0x9a6648, 0xe8bc96, 0x7d5038, 0xb77b55];
    const hash = [...p.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
    const skin = new THREE.MeshStandardMaterial({ color: skinTones[hash % skinTones.length], roughness: .62 });
    const cloth = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.color).multiplyScalar(.55), roughness: .85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: .8 });
    const ch = { id: p.id, root, skin, stains: 0, stainMeshes: [] };
    // silla
    const chairMat = this.chairMat ||= new THREE.MeshStandardMaterial({ map: woodTex(256, [26, 14, 8], [70, 40, 20]), roughness: .7 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(.5, .06, .45), chairMat); seat.position.set(0, .48, -.12); seat.castShadow = true; root.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(.5, .7, .06), chairMat); back.position.set(0, .85, -.36); back.castShadow = true; root.add(back);
    // cuerpo
    const body = ch.body = new THREE.Group(); root.add(body);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.2, .34, 6, 14), cloth); torso.position.set(0, .86, -.12); torso.scale.set(1.15, 1, .8); torso.castShadow = true; body.add(torso);
    const head = ch.head = new THREE.Group(); head.position.set(0, 1.37, -.08); body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(.15, 24, 18), skin); skull.scale.set(1, 1.12, .98); skull.castShadow = true; head.add(skull);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(.03, 10, 8), skin); nose.scale.set(.9, 1, 1.3); nose.position.set(0, -.01, .145); head.add(nose);
    const eyeW = new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: .3 }), pupilM = new THREE.MeshBasicMaterial({ color: 0x080404 });
    ch.pupils = [];
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 10), eyeW); e.position.set(sx * .055, .035, .12); head.add(e);
      const pu = new THREE.Mesh(new THREE.SphereGeometry(.013, 8, 6), pupilM); pu.position.set(0, 0, .024); e.add(pu); ch.pupils.push(pu);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(.055, .012, .015), dark); brow.position.set(sx * .055, .085, .135); brow.rotation.z = sx * -.25; head.add(brow);
    }
    const mouth = ch.mouth = new THREE.Mesh(new THREE.SphereGeometry(.03, 10, 8), new THREE.MeshBasicMaterial({ color: 0x1a0505 })); mouth.scale.set(1.3, .25, .5); mouth.position.set(0, -.07, .13); head.add(mouth);
    const style = hash % 4;
    const hatMat = new THREE.MeshStandardMaterial({ color: [0x2a2420, new THREE.Color(p.color).multiplyScalar(.4), 0x161210, 0x3b2a1a][style], roughness: .9 });
    if (style !== 2) { const hair = new THREE.Mesh(new THREE.SphereGeometry(.157, 20, 12, 0, Math.PI * 2, 0, style === 1 ? 1.25 : 1.1), hatMat); hair.position.y = .02; hair.rotation.x = -.2; head.add(hair); }
    if (style === 1) { const pom = new THREE.Mesh(new THREE.SphereGeometry(.04, 8, 8), hatMat); pom.position.set(0, .18, -.02); head.add(pom); }
    if (style === 3) { const visor = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .01, 16, 1, false, 0, Math.PI), hatMat); visor.position.set(0, .09, .1); visor.rotation.y = Math.PI / 2; head.add(visor); }
    // brazo izquierdo apoyado
    const lArm = new THREE.Mesh(new THREE.CapsuleGeometry(.05, .62, 4, 8), cloth); lArm.position.set(.2, .84, .28); lArm.rotation.set(1.25, 0, .1); lArm.castShadow = true; body.add(lArm);
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(.055, 12, 10), skin); lHand.scale.set(1, .6, 1.3); lHand.position.set(.2, TABLE_Y + .03, .62); lHand.castShadow = true; root.add(lHand);
    // brazo derecho + mano con dedos
    ch.arm = new THREE.Mesh(new THREE.CapsuleGeometry(.05, 1, 4, 8), cloth); ch.arm.castShadow = true; root.add(ch.arm);
    ch.shoulder = V(-.21, 1.08, -.1);
    const { hand, fingers } = this.makeHand(skin);
    ch.hand = hand; ch.fingers = fingers; root.add(hand);
    ch.rest = { pos: V(-.17, TABLE_Y + .018, .72), rot: new THREE.Euler(0, .12, 0, 'YXZ') };
    hand.position.copy(ch.rest.pos); hand.rotation.copy(ch.rest.rot);
    ch.handTarget = { pos: ch.rest.pos.clone(), rot: ch.rest.rot.clone(), pose: [.85, .92, .95, .92, .88] };
    // cartel con nombre
    ch.label = this.makeLabel(p.name, p.color); ch.label.position.set(0, 1.78, -.08); root.add(ch.label);
    ch.tag = null; ch.name = p.name; ch.color = p.color;
    this.chars.set(p.id, ch);
    return ch;
  }

  makeLabel(text, color, sub = '') {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d');
    g.font = '800 64px Archivo, sans-serif'; g.textAlign = 'center';
    g.fillStyle = 'rgba(0,0,0,.55)'; const w = Math.min(500, g.measureText(text).width + 50); g.beginPath(); g.roundRect?.(256 - w / 2, 18, w, 84, 40); g.fill();
    g.fillStyle = color; g.fillText(text, 256, 82);
    if (sub) { g.font = '700 40px Archivo, sans-serif'; g.fillStyle = '#f1e6d2'; g.fillText(sub, 256, 145); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    sp.scale.set(.6, .19, 1); sp.renderOrder = 10; return sp;
  }
  setTag(pid, text, color = '#f1e6d2') {
    const ch = this.chars.get(pid); if (!ch) return;
    if (ch.tag) { ch.root.remove(ch.tag); ch.tag.material.map.dispose(); ch.tag = null; }
    if (!text) return;
    ch.tag = this.makeLabel(text, color); ch.tag.position.set(0, 1.98, -.08); ch.tag.scale.multiplyScalar(.85); ch.root.add(ch.tag);
  }
  clearTags() { for (const id of this.chars.keys()) this.setTag(id, ''); }

  setPlayers(players, myId) {
    this.myId = myId;
    for (const [id, ch] of this.chars) if (!players.find(p => p.id === id)) { this.scene.remove(ch.root); this.chars.delete(id); }
    const n = players.length, me = Math.max(0, players.findIndex(p => p.id === myId));
    players.forEach((p, i) => {
      const ch = this.chars.get(p.id) || this.addChar(p);
      if (ch.name !== p.name) { ch.root.remove(ch.label); ch.label = this.makeLabel(p.name, p.color); ch.label.position.set(0, 1.78, -.08); ch.root.add(ch.label); ch.name = p.name; }
      const a = ((i - me) / n) * Math.PI * 2;
      ch.angle = a;
      ch.root.position.set(Math.sin(a) * SEAT_R, 0, Math.cos(a) * SEAT_R);
      ch.root.rotation.y = a + Math.PI; // mira al centro
      const isMe = p.id === myId;
      ch.body.visible = !isMe; ch.label.visible = !isMe; ch.arm.visible = !isMe;
      ch.root.children.forEach(o => { if (o.isMesh && o !== ch.arm && o !== ch.hand) o.visible = !isMe || o.position.y < TABLE_Y + .1 && o.position.z > .3; });
      ch.out = p.out;
      ch.body.rotation.x = p.out ? .35 : 0; ch.head.rotation.x = p.out ? .5 : 0;
      if (!ch.busy) p.fingers.forEach((f, k) => this.setFinger(ch, k, !!f));
    });
  }
  setFinger(ch, k, alive) {
    const f = ch.fingers[k]; if (f.alive === alive) return;
    f.alive = alive; f.segs[0].visible = alive; f.stump.visible = !alive;
  }

  seatCam() {
    const me = this.chars.get(this.myId);
    const a = me ? me.angle : 0, d = SEAT_R - .05;
    return { pos: V(Math.sin(a) * d, 1.62, Math.cos(a) * d), look: V(0, TABLE_Y + .1, 0).lerp(V(Math.sin(a) * d, TABLE_Y, Math.cos(a) * d), .08) };
  }

  // ---------- gestos ----------
  gesture(pid, gid, targetId) {
    const ch = this.chars.get(pid), g = GESTURES.find(g => g.id === gid);
    if (!ch || !g || ch.busy) return;
    const target = this.chars.get(targetId) || [...this.chars.values()].find(c => c !== ch) || ch;
    ch.gest = { g, t: 0, dur: g.anim === 'twist' ? 3 : 2.3, target };
  }
  gestureFrame(ch, dt) {
    const G = ch.gest, T = ch.handTarget;
    if (!G) return;
    G.t += dt; const t = G.t, k = cl(t / .35) * cl((G.dur - t) / .35);
    if (t > G.dur) { ch.gest = null; return; }
    T.pose = G.g.pose.slice();
    const up = ch.id === this.myId ? V(-.12, 1.3, .85) : V(-.2, 1.2, .42), rest = ch.rest.pos;
    const tgtLocal = ch.root.worldToLocal(G.target.root.getWorldPosition(V()).add(V(0, 1.3, 0)));
    const yaw = Math.atan2(tgtLocal.x - up.x, tgtLocal.z - up.z);
    let pos = up.clone(), rot = new THREE.Euler(-Math.PI / 2, Math.PI, 0, 'YXZ');
    switch (G.g.anim) {
      case 'raise': pos.y += Math.sin(t * 4) * .015; break;
      case 'twist': rot.y = Math.PI * cl((t - .3) / 2) + Math.PI; pos.y += .05 * cl(t / 2); break;
      case 'shake': rot.set(-Math.PI / 2.3, Math.PI, 0, 'YXZ'); pos.y += Math.sin(t * 22) * .04; break;
      case 'point': pos = V(-.2, 1.0, .5); rot.set(-.15, yaw, Math.PI / 2, 'YXZ'); pos.z += Math.sin(t * 6) * .01; break;
      case 'look': { const a = cl((t - .8) / .3); pos = V(-.12, 1.37, .05).lerp(V(-.2, 1.15, .45), a); rot.set(-.1, lerp(Math.PI, yaw, a), Math.PI / 2, 'YXZ'); if (a > 0) T.pose = [0, 0, 1, 0, 0].map((v, i) => i === 1 || i === 2 ? 1 : 0); break; }
      case 'swipe': pos = V(lerp(.12, -.28, ease(cl((t - .3) / .7))), 1.18, -.02); rot.set(0, -Math.PI / 2, Math.PI / 2, 'YXZ'); break;
      case 'gun': { pos = V(-.2, 1.08, .48); const rec = t > 1 && t < 1.25 ? (1.25 - t) * 3 : 0; rot.set(-rec, yaw, Math.PI / 2, 'YXZ'); if (t > 1 && !G.shot) { G.shot = 1; this.onSfx?.('pew'); } break; }
      case 'thumbdown': rot.set(0, 0, -Math.PI / 2, 'YXZ'); pos.y += -cl(t / 1.5) * .12 + .05; break;
      case 'wave': rot.set(-Math.PI / 2, Math.PI, Math.sin(t * 9) * .5, 'YXZ'); break;
      case 'slap': { const s = Math.abs(Math.sin(t * 3.2)); pos = rest.clone().add(V(0, s * .12, 0)); rot = ch.rest.rot.clone(); if (s < .12 && !G.lastSlap) { this.onSfx?.('clap'); } G.lastSlap = s < .12; break; }
      case 'drum': pos = rest.clone().add(V(0, .02, 0)); rot = ch.rest.rot.clone(); T.pose = [0, 1, 2, 3, 4].map(i => .55 + .35 * Math.sin(t * 16 - i * 1.1)); break;
      case 'punch': { const ph = cl((t - .2) / .5); pos = rest.clone().add(V(0, Math.sin(ph * Math.PI) * .32, -.05)); rot = new THREE.Euler(-.3, 0, Math.PI / 2, 'YXZ'); if (ph >= 1 && !G.slam) { G.slam = 1; this.onSfx?.('slam'); this.shake = Math.max(this.shake, .5); } break; }
    }
    T.pos.lerpVectors(T.pos, pos, 1).lerp(rest, 1 - k);
    T.rot = new THREE.Euler(lerp(ch.rest.rot.x, rot.x, k), lerp(ch.rest.rot.y, rot.y, k), lerp(ch.rest.rot.z, rot.z, k), 'YXZ');
    if (k < 1) T.pose = T.pose.map((v, i) => lerp(.9, v, k));
  }

  setPose(pid, pose, hold = 0) { const ch = this.chars.get(pid); if (ch) { ch.poseOverride = pose; ch.poseUntil = this.time + hold; } }
  pressHand(pid, down) { const ch = this.chars.get(pid); if (ch) ch.pressed = down; }

  updateChar(ch, dt) {
    const T = ch.handTarget;
    if (!ch.busy) {
      T.pos.copy(ch.rest.pos); T.rot = ch.rest.rot.clone(); T.pose = [.85, .92, .95, .92, .88];
      if (ch.poseOverride && this.time < ch.poseUntil) T.pose = ch.poseOverride;
      if (ch.shakeHand) { T.pos.y += Math.abs(Math.sin(this.time * 9)) * .12; T.pose = [0, 0, 0, 0, 0]; }
      if (ch.pressed) { T.pos.y -= .006; T.pose = [.9, 1, 1, 1, 1]; }
      if (ch.ready) T.pos.y += .05 + Math.sin(this.time * 3 + ch.angle) * .01;
      this.gestureFrame(ch, dt);
    }
    const h = ch.hand, s = Math.min(1, dt * (ch.busy ? 14 : 10));
    h.position.lerp(T.pos, s);
    h.rotation.set(lerp(h.rotation.x, T.rot.x, s), lerp(h.rotation.y, T.rot.y, s), lerp(h.rotation.z, T.rot.z, s), 'YXZ');
    ch.fingers.forEach((f, i) => {
      f.ext = lerp(f.ext, T.pose[i] ?? .9, Math.min(1, dt * 14));
      const c = 1 - f.ext;
      f.segs.forEach((g, j) => { g.rotation.x = c * (f.thumb ? [.5, .9][j] : [1.35, 1.6, 1.0][j]); });
      if (f.thumb) f.base.rotation.set(c * .4, .9 - c * .7, 0);
    });
    // brazo del hombro a la muñeca
    const a = ch.shoulder, b = h.position, mid = a.clone().add(b).multiplyScalar(.5), d = b.clone().sub(a), L = d.length();
    ch.arm.position.copy(mid); ch.arm.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); ch.arm.scale.set(1, (L - .05) / 1.1, 1);
    // mirada
    const look = this.lookAt || V(0, TABLE_Y + .2, 0);
    const lp = ch.head.worldToLocal(look.clone()).normalize().multiplyScalar(.012);
    ch.pupils.forEach(p => p.position.set(lp.x, lp.y, .024));
    ch.headW = ch.head.getWorldPosition(ch.headW || V());
    if (ch.scream) { ch.scream -= dt; ch.mouth.scale.y = .25 + Math.min(1, ch.scream) * 1.3 + Math.sin(this.time * 40) * .1; } else ch.mouth.scale.y = .25;
    if (ch.out) ch.root.position.y = lerp(ch.root.position.y, 0, s);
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
    const T = ch.handTarget, f = ch.fingers[fi];
    const trayStart = this.tray.rotation.y;
    const targetYaw = ch.angle;
    let dy = ((targetYaw - trayStart) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    const camFrom = this.cam.position.clone();
    this.lookAt = null;
    let cut = false;
    this.camMode = 'cine';
    this.anim(4.5, t => {
      const time = t * 4.5;
      // 1) la bandeja gira hacia la víctima
      this.tray.rotation.y = trayStart + dy * ease(cl(time / .9));
      this.cort.updateMatrixWorld(true);
      const mouthW = this.mouth.getWorldPosition(V());
      const fwd = V(Math.sin(this.tray.rotation.y), 0, Math.cos(this.tray.rotation.y));
      this.lookAt = mouthW.clone();
      // 2) la mano entra a la boca
      const inP = mouthW.clone().addScaledVector(fwd, .2).add(V(0, -.03, 0));
      const local = ch.root.worldToLocal(inP);
      const k = ease(cl((time - .8) / .7)) * (1 - ease(cl((time - 3.1) / .6)));
      T.pos.copy(ch.rest.pos).lerp(local, k);
      T.rot = new THREE.Euler(0, lerp(ch.rest.rot.y, 0, k), 0, 'YXZ');
      T.pose = [0, 1, 2, 3, 4].map(i => i === fi ? 1 : lerp(.9, .1, k));
      // 3) palanca y cuchilla
      this.lever.rotation.x = this.leverRX + ease(cl((time - 1.6) / .4)) * 1.1 * (1 - cl((time - 3.4) / .6));
      const drop = time < 2.15 ? 0 : time < 2.3 ? ease((time - 2.15) / .15) : 1 - ease(cl((time - 3.2) / .9));
      this.blade.position.y = this.bladeY - drop * .2;
      this.needle.rotation.y = 1.2 - k * 2.4 + Math.sin(this.time * 30) * k * .1;
      if (time >= 2.3 && !cut) {
        cut = true;
        this.setFinger(ch, fi, false);
        const tip = f.base.getWorldPosition(V());
        const cutP = mouthW.clone().addScaledVector(fwd, .06).add(V(0, .02, 0));
        this.spawnFinger(f, cutP, fwd);
        this.emitBlood(cutP, fwd.clone().add(V(0, .6, 0)), 260, 2.6, 1.3);
        this.emitBlood(cutP, fwd.clone().multiplyScalar(-1).add(V(0, .9, 0)), 120, 2.0, 1.4);
        for (let i = 0; i < 9; i++) this.paintBlood(cutP.x + fwd.x * (.1 + i * .04) + (Math.random() - .5) * .08, cutP.z + fwd.z * (.1 + i * .04) + (Math.random() - .5) * .08, .03 + Math.random() * .05);
        this.shake = 1.4; this.timeScale = .3; ch.scream = 1.6;
        this.fxPass.uniforms.red.value = 1;
        this.onCut?.(pid === this.myId);
      }
      if (cut && time < 3.6) { const sp = f.base.getWorldPosition(V()); if (Math.random() < .6) this.emitBlood(sp, V(0, -.2, 0), 2, .5, 1); if (Math.random() < .08) this.paintBlood(sp.x, sp.z, .02); }
      if (time > 2.55) this.timeScale = lerp(this.timeScale, 1, .08);
      // cámara de cine
      const side = V(-fwd.z, 0, fwd.x);
      const cinePos = mouthW.clone().addScaledVector(side, .85).addScaledVector(fwd, .75).add(V(0, .4, 0));
      if (time < .5) this.cam.position.lerpVectors(camFrom, cinePos, ease(time / .5));
      else if (time < 3.7) this.cam.position.copy(cinePos).add(V(0, 0, 0).addScaledVector(side, -(time - .5) * .06));
      this.camLook = mouthW.clone().addScaledVector(fwd, .12);
      if (time > 3.7) this.camMode = 'seat';
    }, () => { ch.busy = false; this.timeScale = 1; this.camMode = 'seat'; this.lookAt = null; });
  }

  spawnFinger(f, p, fwd) {
    const g = new THREE.Group();
    f.segs.forEach((s, j) => { const m = s.children[0].clone(); m.position.z = f.lens.slice(0, j).reduce((a, b) => a + b, 0) + f.lens[j] / 2; g.add(m); });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.0105, 8, 6), this.stumpMat); cap.scale.z = .5; g.add(cap);
    g.scale.setScalar(1.3); g.position.copy(p);
    this.scene.add(g);
    this.debris.push({ g, v: fwd.clone().multiplyScalar(1.6).add(V((Math.random() - .5) * .8, 2.2, (Math.random() - .5) * .8)), w: V(Math.random() * 14, Math.random() * 14, Math.random() * 14), rest: false });
    if (this.debris.length > 45) this.scene.remove(this.debris.shift().g);
  }
  updateDebris(dt) {
    for (const d of this.debris) {
      if (d.rest) continue;
      d.v.y -= 9.8 * dt; d.g.position.addScaledVector(d.v, dt);
      d.g.rotation.x += d.w.x * dt; d.g.rotation.y += d.w.y * dt; d.g.rotation.z += d.w.z * dt;
      if (Math.random() < .4) this.emitBlood(d.g.position, V(0, -.1, 0), 1, .3, .5);
      const p = d.g.position, onTable = p.x * p.x + p.z * p.z < TABLE_R * TABLE_R, floor = onTable ? TABLE_Y + .012 : .012;
      if (p.y < floor) {
        p.y = floor; d.v.y *= -.3; d.v.x *= .6; d.v.z *= .6; d.w.multiplyScalar(.5);
        if (onTable) this.paintBlood(p.x, p.z, .025);
        d.g.rotation.x = Math.PI / 2 * Math.round(d.g.rotation.x / (Math.PI / 2)) * 0 + d.g.rotation.x * .5;
        if (d.v.length() < .15) { d.rest = true; d.g.rotation.x = Math.PI / 2; }
      }
    }
  }

  boom() {
    this.shake = 1.8; this.fxPass.uniforms.red.value = .6;
    const p = V(0, TABLE_Y + .4, 0);
    this.lamp.intensity = 120; this.bulb.material.color.set(0xffffff);
    this.emitBlood(p, V(0, 1, 0), 40, 3, 2);
  }

  setLampColor(c) { this.lampColor.set(c); }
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
    // luces
    const fl = fbm(this.time * 2.5, 3.3, 3);
    const tens = this.tension || 0;
    this.lamp.intensity = lerp(this.lamp.intensity, this.lampBase * (.8 + fl * .4) * (1 - tens * .25 + Math.random() * tens * .5), .2);
    this.lamp.color.lerp(this.lampColor, .1);
    this.bulb.material.color.lerp(new THREE.Color(this.lampColor).lerp(new THREE.Color(0xffffff), .5), .1);
    this.lampPivot.rotation.z = Math.sin(this.time * .7) * (.02 + this.shake * .03); this.lampPivot.rotation.x = Math.cos(this.time * .5) * .015;
    this.candleLight.intensity = .9 + Math.sin(this.time * 13) * .3 + fl * .6;
    this.flames.forEach((f, i) => { f.scale.set(1, 2 + Math.sin(this.time * 17 + i) * .4 + tens * 1.5, 1); });
    // cámara
    const seat = this.seatCam();
    if (this.camMode === 'seat') {
      this.cam.position.lerp(seat.pos.add(V(Math.sin(this.time * .4) * .02, Math.sin(this.time * .6) * .01, 0)), .06);
      this.camLook = (this.camLook || seat.look.clone()).lerp(seat.look, .06);
    }
    this.shake = Math.max(0, this.shake - rdt * 2.2);
    this.cam.lookAt(this.camLook);
    if (this.shake > 0) { this.cam.rotation.z += (Math.random() - .5) * this.shake * .05; this.cam.position.y += (Math.random() - .5) * this.shake * .02; }
    const u = this.fxPass.uniforms; u.time.value = this.time % 100; u.red.value = Math.max(0, u.red.value - rdt * .9);
    u.ca.value = .0015 + tens * .004;
    this.composer.render();
  }
}
