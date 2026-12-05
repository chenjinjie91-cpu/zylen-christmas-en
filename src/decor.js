// 粒子以外的实体元素：树下的礼物堆、雪人，以及挂在树上的彩球和拐杖糖。
// 都放在 root 里跟着树一起转，只在圣诞树状态出现（弹出来），切到别的形状时收起来。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TREE } from './shapes.js';

const { H, R, BASE_Y } = TREE;
const TAU = Math.PI * 2;
const rand = Math.random;
const FLOOR_Y = BASE_Y - 0.2; // 树底那圈光环的高度，礼物和雪人就站在这儿

// ---------- 灯光：月光 + 树里透出来的暖光 + 反光用的环境 ----------
export function setupLighting(scene, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1a2433, 0.35));
  const moon = new THREE.DirectionalLight(0xcfe0ff, 0.5);
  moon.position.set(-6, 10, 8);
  scene.add(moon);
  const warm = new THREE.PointLight(0xffb860, 7, 13, 2);
  warm.position.set(0, -2.2, 0.6);
  scene.add(warm);
}

const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// 一组会"弹出来 / 收回去"的东西：每个有自己的延迟，错落着出现
class Pop {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = [];
    this.mix = 0;
    this.updaters = [];
  }
  add(obj, delay = 0) {
    this.group.add(obj);
    this.items.push({ obj, delay, base: obj.scale.clone() });
    return obj;
  }
  update(dt, t, show) {
    this.mix += ((show ? 1 : 0) - this.mix) * (1 - Math.exp(-dt * (show ? 1.6 : 4)));
    if (show && this.mix > 0.995) this.mix = 1;
    this.group.visible = this.mix > 0.01;
    if (!this.group.visible) return;
    for (const it of this.items) {
      const k = clamp01((this.mix - it.delay) / 0.45);
      const s = k <= 0 ? 0.0001 : easeOutBack(k);
      it.obj.scale.copy(it.base).multiplyScalar(Math.max(0.0001, s));
    }
    for (const fn of this.updaters) fn(t);
  }
  snap(show) {
    this.mix = show ? 0.999 : 0;
  }
}

// ---------- 礼物堆 + 雪人 ----------
function giftBox(w, h, d, color, ribbon) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
  box.position.y = h / 2;
  const rm = new THREE.MeshStandardMaterial({ color: ribbon, roughness: 0.3, metalness: 0.55 });
  const band = 0.17 * Math.min(w, d);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, band), rm);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(band, h + 0.02, d + 0.02), rm);
  b1.position.y = b2.position.y = h / 2;
  g.add(box, b1, b2);
  // 蝴蝶结：两个圈 + 一个结
  const lr = 0.13 * Math.min(w, d) + 0.05;
  const loop = new THREE.TorusGeometry(lr, 0.032, 8, 24);
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(loop, rm);
    l.position.set(s * lr * 0.85, h + lr * 0.55, 0);
    l.rotation.set(0, 0, s * 0.55);
    l.scale.set(1, 0.75, 1);
    g.add(l);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), rm);
  knot.position.y = h + 0.03;
  g.add(knot);
  return g;
}

function snowman() {
  const g = new THREE.Group();
  const snow = new THREE.MeshStandardMaterial({ color: 0xf1f5fc, roughness: 0.85 });
  const coal = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.6 });
  const ball = (r, y) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), snow);
    m.position.y = y;
    m.scale.y = 0.94;
    g.add(m);
  };
  ball(0.62, 0.55);
  ball(0.46, 1.36);
  ball(0.34, 2.0);
  const onSphere = (cy, r, x, y, z0 = 0) => [x, y, Math.sqrt(Math.max(0, r * r - x * x - (y - cy) ** 2)) * 0.97 + z0];
  const dot = (p, r) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), coal);
    m.position.set(...p);
    g.add(m);
  };
  dot(onSphere(2.0, 0.34, -0.11, 2.07), 0.045);
  dot(onSphere(2.0, 0.34, 0.11, 2.07), 0.045);
  for (let k = -2; k <= 2; k++) dot(onSphere(2.0, 0.34, k * 0.065, 1.89 + k * k * 0.012), 0.024);
  for (const y of [1.2, 1.38, 1.56]) dot(onSphere(1.36, 0.46, 0, y), 0.04);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.34, 14), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.6 }));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.99, 0.48);
  g.add(nose);
  // 红围巾
  const red = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.7 });
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.075, 10, 28), red);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.72;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.48, 0.06), red);
  tail.position.set(0.2, 1.5, 0.36);
  tail.rotation.set(0.25, 0, 0.18);
  g.add(scarf, tail);
  // 黑礼帽
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.5 });
  const hat = new THREE.Group();
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 28), hatMat);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.25, 0.42, 28), hatMat);
  crown.position.y = 0.22;
  const bandM = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.262, 0.08, 28), red);
  bandM.position.y = 0.07;
  hat.add(brim, crown, bandM);
  hat.position.set(0.02, 2.27, 0);
  hat.rotation.z = -0.14;
  g.add(hat);
  // 树枝手臂
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 });
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.035, 0.95, 8), wood);
    arm.position.set(s * 0.72, 1.6, 0);
    arm.rotation.z = -s * 1.0;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.25, 6), wood);
    twig.position.set(s * 1.03, 1.86, 0);
    twig.rotation.z = -s * 0.3;
    g.add(arm, twig);
  }
  return g;
}

export class TreeProps {
  constructor(root) {
    // 礼物堆：大多在树前面，转过来时也有几个
    this.props = new Pop(root);
    const front = Math.PI / 2; // 朝镜头的方向
    const gifts = [
      [front - 0.55, 2.8, 0.95, 0.75, 0.95, 0xc8102e, 0xf3c55a],
      [front - 0.2, 3.2, 0.7, 0.55, 0.7, 0xf2f2f2, 0xc8102e],
      [front + 0.15, 2.8, 1.1, 0.6, 0.8, 0x1f7a4d, 0xf3c55a],
      [front + 0.5, 3.1, 0.6, 0.9, 0.6, 0xd9a520, 0xb3122e],
      [front + 0.85, 2.7, 0.8, 0.5, 0.8, 0x2a4fb8, 0xdfe5ee],
      [front + 2.2, 3.2, 0.9, 0.7, 0.9, 0xe05a8a, 0xf2f2f2],
      [front + 3.3, 3.0, 0.8, 0.8, 0.8, 0xc8102e, 0xf2f2f2],
      [front - 2.0, 3.2, 1.0, 0.55, 0.7, 0xd9a520, 0x1f7a4d],
    ];
    gifts.forEach(([a, r, w, h, d, c, rb], k) => {
      const box = giftBox(w, h, d, c, rb);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      box.position.set(x, FLOOR_Y, z);
      box.rotation.y = rand() * TAU;
      box.scale.setScalar(1.22);
      this.props.add(box, 0.08 + k * 0.05);
    });
    // 小礼物叠在大礼物上
    const top = giftBox(0.45, 0.35, 0.45, 0x2a4fb8, 0xf3c55a);
    const [a0, r0] = gifts[0];
    top.position.set(Math.cos(a0) * r0, FLOOR_Y + 0.91, Math.sin(a0) * r0);
    top.rotation.y = 0.5;
    top.scale.setScalar(1.22);
    this.props.add(top, 0.5);

    // 雪人站在树的右前方，脸朝外
    const sm = snowman();
    const as = front - 0.95;
    const sx = Math.cos(as) * 5.4;
    const sz = Math.sin(as) * 5.4;
    sm.position.set(sx, FLOOR_Y, sz);
    sm.rotation.y = Math.PI / 2 - as - 0.35;
    sm.scale.setScalar(1.3);
    this.props.add(sm, 0.3);
    this.snowman = sm;
    this.snowAngle = as;
  }

  /** 手机竖屏画面窄，雪人站得离树近一点，转到两边时不会出画 */
  setSnowman(r, scale) {
    const item = this.props.items.find((it) => it.obj === this.snowman);
    item.base.setScalar(scale);
    this.snowman.position.x = Math.cos(this.snowAngle) * r;
    this.snowman.position.z = Math.sin(this.snowAngle) * r;
  }

  update(dt, t, show) {
    this.props.update(dt, t, show);
    // 雪人轻轻晃
    this.snowman.rotation.z = Math.sin(t * 1.3) * 0.025;
  }

  snap(on) {
    this.props.snap(on);
  }
}

// ---------- 树上的装饰：会反光的玻璃彩球 + 拐杖糖 ----------
// 树的外沿：高度 h（0 底 1 顶）处粒子差不多到的半径
const edgeR = (h) => (1 - h) * R * 1.0 + 0.12;

function stripeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 8;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 64, 8);
  g.fillStyle = '#d0102c';
  g.fillRect(0, 0, 32, 8);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(10, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBaubles(pop) {
  const colors = [0xc8102e, 0xd9a520, 0xdfe5ee, 0x1f4fbf, 0x9b1d5a];
  const mats = colors.map((c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.5, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05 }));
  const capMat = new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.9, roughness: 0.3 });
  const sphere = new THREE.SphereGeometry(1, 28, 18);
  const cap = new THREE.CylinderGeometry(0.3, 0.3, 0.32, 12);
  const swing = [];
  for (let k = 1; k < 7; k++) {
    const h = (k + 0.06) / 7;
    const n = Math.max(3, Math.round(10 - k * 1.2));
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU + k * 0.9 + rand() * 0.25;
      const s = 0.21 - k * 0.013 + rand() * 0.04;
      const b = new THREE.Group();
      const ball = new THREE.Mesh(sphere, mats[(j * 2 + k) % mats.length]);
      ball.scale.setScalar(s);
      const c = new THREE.Mesh(cap, capMat);
      c.scale.setScalar(s);
      c.position.y = s * 1.02;
      b.add(ball, c);
      b.position.set(Math.cos(a) * edgeR(h), BASE_Y + h * H - 0.02, Math.sin(a) * edgeR(h));
      pop.add(b, 0.05 + (k / 7) * 0.45);
      swing.push([b, rand() * TAU]);
    }
  }
  // 拐杖糖
  const caneMat = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.35 });
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector3(0, -0.55 + i * 0.06, 0));
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    pts.push(new THREE.Vector3(0.14 - Math.cos(a) * 0.14, 0.05 + Math.sin(a) * 0.14, 0));
  }
  const caneGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.035, 10, false);
  for (let j = 0; j < 9; j++) {
    const h = 0.12 + (j / 9) * 0.6;
    const a = j * 2.3 + 0.4;
    const cane = new THREE.Mesh(caneGeo, caneMat);
    const r = edgeR(h) + 0.05;
    cane.position.set(Math.cos(a) * r, BASE_Y + h * H, Math.sin(a) * r);
    cane.rotation.y = -a;
    cane.scale.setScalar(0.9);
    pop.add(cane, 0.15 + h * 0.4);
  }
  pop.updaters.push((t) => {
    for (const [b, ph] of swing) b.rotation.z = Math.sin(t * 1.6 + ph) * 0.12;
  });
}

export const TREE_ELEMENTS = {
  baubles: { name: '3D ornaments', build: buildBaubles },
};

export class TreeDecor {
  constructor(root) {
    this.root = root;
    this.pops = {};
  }
  set(keys) {
    for (const k of Object.keys(TREE_ELEMENTS)) {
      const on = keys.includes(k);
      if (on && !this.pops[k]) {
        this.pops[k] = new Pop(this.root);
        TREE_ELEMENTS[k].build(this.pops[k]);
      }
      if (this.pops[k]) this.pops[k].enabled = on;
    }
  }
  update(dt, t, show) {
    for (const p of Object.values(this.pops)) p.update(dt, t, show && p.enabled);
  }
  snap(on) {
    for (const p of Object.values(this.pops)) p.snap(on && p.enabled);
  }
}
