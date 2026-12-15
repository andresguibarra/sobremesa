// Personajes (Quaternius, CC0) y manos con dedos de verdad (mano WebXR, MIT).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const CHAR_FILES = ['Casual_Male', 'Casual2_Female', 'Worker_Male', 'Suit_Female', 'Casual3_Male', 'Worker_Female', 'OldClassy_Male', 'Casual_Bald'];
const FINGER_BONES = [
  ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal'],
  ['index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal'],
  ['middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal'],
  ['ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal'],
  ['pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal'],
];
const TIPS = ['thumb-tip', 'index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'];
const CURL = [[.25, .55, .7], [1.3, 1.3, 1], [1.3, 1.35, 1], [1.3, 1.3, 1], [1.3, 1.25, .95]];
const CUT_AT = [1, 0, 0, 0, 0]; // qué hueso se corta (índice dentro de FINGER_BONES)

const loader = new GLTFLoader();
export const loadGLB = url => url.startsWith('data:')
  ? new Promise((res, rej) => { const bin = atob(url.split(',')[1]), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); loader.parse(buf.buffer, '', res, rej); })
  : new Promise((res, rej) => loader.load(url, res, undefined, rej));

// ---------- mano ----------
// Convención del controlador: los dedos apuntan a +Z, el dorso a +Y, el pulgar a +X.
const BASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0));
const BASIS_Q = new THREE.Quaternion().setFromRotationMatrix(BASIS);
const X = new THREE.Vector3(1, 0, 0), Zax = new THREE.Vector3(0, 0, 1);

export class Hand {
  constructor(template, skinColor, stumpMat) {
    this.group = new THREE.Group();
    const inner = SkeletonUtils.clone(template);
    inner.quaternion.copy(BASIS_Q);
    this.group.add(inner);
    inner.updateMatrixWorld(true);
    const wrist = inner.getObjectByName('wrist');
    const wp = wrist.getWorldPosition(new THREE.Vector3());
    inner.position.sub(wp);
    // En el modelo WebXR las articulaciones son hermanas: las encadenamos para que doblar una mueva las siguientes.
    const g = n => inner.getObjectByName(n);
    for (const f of ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger']) {
      const chain = f === 'thumb' ? ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']
        : ['wrist', `${f}-metacarpal`, `${f}-phalanx-proximal`, `${f}-phalanx-intermediate`, `${f}-phalanx-distal`, `${f}-tip`];
      for (let k = 1; k < chain.length; k++) g(chain[k - 1]).attach(g(chain[k]));
    }
    inner.updateMatrixWorld(true);
    this.mat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: .55, metalness: 0 });
    inner.traverse(o => { if (o.isMesh) { o.material = this.mat; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    this.bones = FINGER_BONES.map(names => names.map(n => inner.getObjectByName(n)));
    this.rest = this.bones.map(f => f.map(b => b.quaternion.clone()));
    this.tips = TIPS.map(n => inner.getObjectByName(n));
    this.curl = [0, 0, 0, 0, 0]; this.alive = [1, 1, 1, 1, 1];
    this.stumps = this.bones.map((f, i) => {
      const b = f[CUT_AT[i]];
      const s = new THREE.Mesh(new THREE.SphereGeometry(.0085, 10, 8), stumpMat); s.scale.set(1, 1, .55);
      s.position.copy(b.position); s.quaternion.copy(b.quaternion); s.visible = false;
      b.parent.add(s); return s;
    });
    this._q = new THREE.Quaternion();
  }
  setCurl(i, c) {
    this.curl[i] = c;
    this.bones[i].forEach((b, j) => {
      b.quaternion.copy(this.rest[i][j]).multiply(this._q.setFromAxisAngle(i === 0 && j === 0 ? Zax : X, -c * CURL[i][j] * (i === 0 && j === 0 ? -1 : 1)));
    });
  }
  setAlive(i, alive) {
    if (!!this.alive[i] === !!alive) return;
    this.alive[i] = alive ? 1 : 0;
    const b = this.bones[i][CUT_AT[i]];
    b.scale.setScalar(alive ? 1 : .0001);
    this.stumps[i].visible = !alive;
  }
  tipWorld(i, v = new THREE.Vector3()) { return this.tips[i].getWorldPosition(v); }
  baseWorld(i, v = new THREE.Vector3()) { return this.bones[i][CUT_AT[i]].getWorldPosition(v); }
}

// ---------- personaje ----------
export class Character {
  constructor(gltf, opts) {
    this.root = new THREE.Group();
    const model = SkeletonUtils.clone(gltf.scene);
    this.model = model;
    const mats = {};
    model.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        const m = (Array.isArray(o.material) ? o.material : [o.material]).map(m => { const c = m.clone(); c.roughness = Math.max(.55, c.roughness ?? .8); c.metalness = 0; mats[m.name] = c; return c; });
        o.material = Array.isArray(o.material) ? m : m[0];
      }
    });
    this.mats = mats;
    this.skinColor = (mats.Skin?.color || new THREE.Color(0xd9a07a)).clone();
    this.shirtColor = (mats.Shirt?.color || new THREE.Color(0x553333)).clone();
    this.mixer = new THREE.AnimationMixer(model);
    this.clips = gltf.animations;
    this.play('SitDown', true);
    this.bones = {};
    for (const n of ['Head', 'Neck', 'Torso', 'Abdomen', 'UpperArmR', 'LowerArmR', 'FistR', 'ShoulderR', 'Hips']) this.bones[n] = model.getObjectByName(n);
    this.root.add(model);
  }
  play(name, holdLast = false) {
    const clip = this.clips.find(c => c.name === name); if (!clip) return;
    this.mixer.stopAllAction();
    const a = this.mixer.clipAction(clip);
    a.reset(); a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true;
    a.play();
    if (holdLast) { this.mixer.setTime(clip.duration - .001); }
    this.action = a;
  }
}

export async function loadCharacters(base, onEach) {
  const out = {};
  await Promise.all(CHAR_FILES.map(async n => { out[n] = await loadGLB(window.CHAR_URLS?.[n] || `${base}chars/${n}.glb`); onEach?.(); }));
  return out;
}
