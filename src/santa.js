// 彩蛋：圣诞老人驾着驯鹿雪橇从夜空飞过，沿路撒金粉。立体模型，全部用代码捏出来，不用下载素材。
import * as THREE from 'three';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const mat = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, emissive: new THREE.Color(color).multiplyScalar(0.16), ...extra });

// 毛皮 / 绒布的细颗粒
function grain(stretch) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2600; i++) {
    const v = (Math.random() * 255) | 0;
    g.fillStyle = `rgba(${v},${v},${v},0.5)`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * stretch, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

// 沿着一串截面 [x, y, z, 上下半径, 左右半径] 捏出圆滑的身体；shade(上下位置 -1~1, 沿线 0~1) 决定颜色
function loft(sections, { seg = 28, ring = 16, shade = null } = {}) {
  const curve = new THREE.CatmullRomCurve3(sections.map((s) => V(s[0], s[1], s[2])));
  const radii = new THREE.CatmullRomCurve3(sections.map((s) => V(s[3], s[4] ?? s[3], 0)));
  const pos = [], uv = [], col = [], idx = [];
  const Z = V(0, 0, 1);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const p = curve.getPoint(t);
    const r = radii.getPoint(t);
    const T = curve.getTangent(t).setZ(0).normalize();
    const n = V(-T.y, T.x);
    const end = Math.min(1, Math.sqrt(Math.max(0, Math.min(t, 1 - t) * 14))); // 两头收圆
    for (let j = 0; j <= ring; j++) {
      const a = (j / ring) * Math.PI * 2;
      const q = p.clone().addScaledVector(n, Math.cos(a) * Math.max(0.002, r.x * end)).addScaledVector(Z, Math.sin(a) * Math.max(0.002, r.y * end));
      pos.push(q.x, q.y, q.z);
      uv.push(t * 2, j / ring);
      const c = shade ? shade(Math.cos(a), t) : new THREE.Color(1, 1, 1);
      col.push(c.r, c.g, c.b);
      if (i < seg && j < ring) {
        const k = i * (ring + 1) + j;
        idx.push(k, k + ring + 1, k + 1, k + 1, k + ring + 1, k + ring + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), THREE.MathUtils.clamp(t, 0, 1));

function buildKit() {
  const fur = grain(6);
  const felt = grain(1);
  const m = {
    fur: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, emissive: 0x2a1a0e, bumpMap: fur, bumpScale: 1.5, side: THREE.DoubleSide }),
    antler: mat(0x9c7a52, 0.7),
    hoof: mat(0x1c1613, 0.5),
    eye: mat(0x080605, 0.1),
    nose: mat(0x2a1a14, 0.4),
    red: mat(0xb3121f, 0.9, { bumpMap: felt, bumpScale: 1.2, side: THREE.DoubleSide }),
    white: mat(0xcfcac2, 1, { bumpMap: felt, bumpScale: 3 }),
    beard: mat(0xd0ccc5, 1, { bumpMap: fur, bumpScale: 2, side: THREE.DoubleSide }),
    skin: mat(0xd9977a, 0.65),
    cheek: mat(0xc86f5c, 0.7),
    black: mat(0x15120f, 0.4),
    gold: mat(0xd9a441, 0.28, { metalness: 0.85, emissive: 0x3a2400 }),
    wood: mat(0x8c1020, 0.28, { side: THREE.DoubleSide }),
    sack: mat(0x6b4428, 1, { bumpMap: felt, bumpScale: 2, side: THREE.DoubleSide }),
    rope: mat(0x5a2f18, 0.7),
  };
  m.glow = new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff1a0a, emissiveIntensity: 1.6, roughness: 0.3 });
  const coat = (up, t) => mix('#c9ab86', '#7a5334', 0.6 + up * 0.7 - (t < 0.08 ? 0.3 : 0));
  return {
    m,
    g: {
      torso: loft([[-0.74, 0.02, 0, 0.1], [-0.68, 0.03, 0, 0.2, 0.17], [-0.55, 0.05, 0, 0.27, 0.22], [-0.38, 0.05, 0, 0.285, 0.235], [-0.15, 0.04, 0, 0.27, 0.23], [0.25, 0.05, 0, 0.31, 0.24], [0.5, 0.16, 0, 0.25, 0.2], [0.62, 0.24, 0, 0.12]], { seg: 40, ring: 24, shade: coat }),
      neck: loft([[0.38, 0.14, 0, 0.24, 0.19], [0.58, 0.36, 0, 0.19, 0.15], [0.74, 0.6, 0, 0.14, 0.11], [0.82, 0.74, 0, 0.12, 0.1]], { shade: (u) => mix('#c9b596', '#7a583a', 0.45 + u * 0.5) }),
      head: loft([[0.72, 0.78, 0, 0.09], [0.8, 0.77, 0, 0.145, 0.12], [0.94, 0.73, 0, 0.125, 0.1], [1.1, 0.65, 0, 0.085, 0.075], [1.21, 0.6, 0, 0.075, 0.07]], { shade: (u, t) => mix('#6a472d', '#3d281b', t) }),
      ear: loft([[0, 0, 0, 0.03, 0.02], [-0.05, 0.02, 0.1, 0.055, 0.03], [-0.1, 0.03, 0.22, 0.012, 0.012]], { seg: 10, ring: 8, shade: () => new THREE.Color('#7a583a') }),
      tail: loft([[0, 0, 0, 0.07], [-0.1, 0.05, 0, 0.09, 0.07], [-0.2, 0, 0, 0.02]], { seg: 10, ring: 10, shade: (u) => mix('#e0d2b8', '#6b4a30', u) }),
      thigh: loft([[0, 0.16, 0, 0.1, 0.08], [0, 0.02, 0, 0.15, 0.1], [0.01, -0.18, 0, 0.095, 0.075], [0, -0.42, 0, 0.05]], { shade: (u, t) => mix('#8a6546', '#6a472d', t) }),
      shin: loft([[0, 0.03, 0, 0.05], [0, -0.06, 0, 0.056], [0, -0.25, 0, 0.036], [0, -0.44, 0, 0.042]], { shade: (u, t) => mix('#59402c', '#b8a68a', t) }),
      hoof: loft([[0, 0.05, 0, 0.04], [0.02, -0.02, 0, 0.055, 0.05], [0.045, -0.07, 0, 0.058, 0.05]], { seg: 8, ring: 10 }),
      antler: [
        loft([[0, 0, 0, 0.034], [-0.12, 0.2, 0.1, 0.03], [-0.1, 0.45, 0.22, 0.025], [0.06, 0.68, 0.24, 0.012]], { ring: 8 }),
        loft([[-0.03, 0.06, 0.03, 0.026], [0.1, 0.15, 0.07, 0.02], [0.18, 0.28, 0.08, 0.008]], { seg: 12, ring: 8 }),
        loft([[-0.12, 0.28, 0.13, 0.024], [0.02, 0.36, 0.2, 0.018], [0.1, 0.5, 0.22, 0.008]], { seg: 12, ring: 8 }),
        loft([[-0.11, 0.42, 0.2, 0.022], [-0.26, 0.52, 0.24, 0.016], [-0.28, 0.68, 0.25, 0.007]], { seg: 12, ring: 8 }),
        loft([[-0.04, 0.56, 0.23, 0.02], [0.02, 0.6, 0.3, 0.014], [0, 0.74, 0.36, 0.007]], { seg: 10, ring: 8 }),
      ],
    },
  };
}
const add = (parent, geo, material, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => {
  const o = new THREE.Mesh(geo, material);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  parent.add(o);
  return o;
};
const BALL = new THREE.SphereGeometry(1, 22, 16);
const tube = (pts, r, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), 48, r, 8, closed);

function reindeer({ m, g }, redNose) {
  const d = new THREE.Group();
  const body = new THREE.Group();
  d.add(body);
  add(body, g.torso, m.fur);
  add(body, g.tail, m.fur, -0.64, 0.2);
  const front = new THREE.Group();
  body.add(front);
  add(front, g.neck, m.fur);
  add(front, g.head, m.fur);
  add(front, BALL, redNose ? m.glow : m.nose, 1.235, 0.62, 0, redNose ? 0.062 : 0.045);
  for (const s of [-1, 1]) {
    add(front, BALL, m.eye, 0.93, 0.78, s * 0.088, 0.026);
    add(front, g.ear, m.fur, 0.76, 0.84, s * 0.07, 1, 1, s);
    const a = new THREE.Group();
    a.position.set(0.8, 0.88, s * 0.05);
    a.scale.z = s;
    g.antler.forEach((geo) => add(a, geo, m.antler));
    front.add(a);
  }
  // 挽具
  const collar = add(body, new THREE.TorusGeometry(0.235, 0.028, 10, 32), m.red, 0.44, 0.18, 0, 1, 1.12, 1);
  collar.rotation.set(0, Math.PI / 2, 0);
  collar.rotation.order = 'YXZ';
  collar.rotation.x = -0.5;
  const girth = add(body, new THREE.TorusGeometry(0.265, 0.022, 8, 32), m.red, 0.05, 0.04, 0, 0.93, 1.07, 1);
  girth.rotation.y = Math.PI / 2;
  for (let k = -2; k <= 2; k++) add(body, BALL, m.gold, 0.07, 0.04 + Math.cos(k * 0.5) * 0.3, Math.sin(k * 0.5) * 0.26, 0.033);
  const legs = [[0.36, 0.11, 0], [0.36, -0.11, 0.7], [-0.44, 0.11, 3.1], [-0.44, -0.11, 3.8]].map(([x, z, phase]) => {
    const hip = new THREE.Group();
    hip.position.set(x, -0.1, z);
    add(hip, g.thigh, m.fur);
    const knee = new THREE.Group();
    knee.position.y = -0.4;
    add(knee, g.shin, m.fur);
    add(knee, g.hoof, m.hoof, 0, -0.45);
    hip.add(knee);
    body.add(hip);
    return { hip, knee, phase, back: x < 0 };
  });
  return { group: d, body, front, legs };
}

function santaFigure({ m }) {
  const s = new THREE.Group();
  add(s, loft([[0, -0.12, 0, 0.3], [0, 0.1, 0, 0.4, 0.4], [0, 0.35, 0, 0.36, 0.36], [0, 0.6, 0, 0.27, 0.3], [0, 0.74, 0, 0.13]], { seg: 30, ring: 24 }), m.red);
  const belt = add(s, new THREE.TorusGeometry(0.4, 0.055, 10, 40), m.black, 0, 0.14, 0, 1, 1, 1.1);
  belt.rotation.x = Math.PI / 2;
  const buckle = add(s, new THREE.TorusGeometry(0.085, 0.022, 4, 4), m.gold, 0.45, 0.14);
  buckle.rotation.set(0, Math.PI / 2, Math.PI / 4);
  for (let k = 0; k < 9; k++) add(s, BALL, m.white, 0.4 - 0.016 * k, 0.22 + k * 0.05, 0, 0.055); // 衣襟毛边
  // 头
  const head = new THREE.Group();
  head.position.set(0.04, 0.9, 0);
  s.add(head);
  add(head, BALL, m.skin, 0, 0, 0, 0.2, 0.22, 0.19);
  add(head, BALL, m.skin, 0.205, -0.01, 0, 0.05);
  for (const z of [-1, 1]) {
    add(head, BALL, m.cheek, 0.15, -0.03, z * 0.1, 0.06);
    add(head, BALL, m.eye, 0.18, 0.06, z * 0.07, 0.02);
    const brow = add(head, BALL, m.white, 0.18, 0.105, z * 0.075, 0.03, 0.02, 0.055);
    brow.rotation.x = z * 0.25;
    const mus = add(head, BALL, m.beard, 0.2, -0.075, z * 0.065, 0.045, 0.04, 0.085);
    mus.rotation.x = z * 0.35;
  }
  // 胡子：一缕缕
  const lock = loft([[0, 0, 0, 0.05, 0.06], [0.03, -0.14, 0, 0.06, 0.055], [0.02, -0.28, 0, 0.035], [0.06, -0.36, 0, 0.008]], { seg: 14, ring: 8 });
  for (let k = -5; k <= 5; k++) {
    for (const row of [0, 1]) {
      const a = k * 0.27;
      const l = add(head, lock, m.beard, Math.cos(a) * (0.14 + row * 0.03), -0.06 - row * 0.05, Math.sin(a) * 0.17, 1, 1.05 - Math.abs(k) * 0.09 - row * 0.1, 1);
      l.rotation.y = -a;
      l.rotation.x = -k * 0.035;
    }
  }
  for (let k = 0; k < 10; k++) { // 后脑勺的白发
    const a = Math.PI / 2 + (k / 9) * Math.PI;
    add(head, BALL, m.beard, Math.cos(a) * 0.15, -0.04, Math.sin(a) * 0.15, 0.075, 0.1, 0.075);
  }
  // 帽子
  add(head, loft([[0, 0.1, 0, 0.205, 0.2], [-0.02, 0.22, 0, 0.18], [-0.1, 0.36, 0, 0.12], [-0.25, 0.4, 0, 0.075], [-0.36, 0.28, 0, 0.04]], { seg: 24, ring: 20 }), m.red);
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2;
    add(head, BALL, m.white, Math.cos(a) * 0.195, 0.14, Math.sin(a) * 0.19, 0.05 + (k % 3) * 0.004);
  }
  add(head, BALL, m.white, -0.38, 0.23, 0, 0.075);
  // 手臂
  const arm = (z) => {
    const a = new THREE.Group();
    a.position.set(0.04, 0.6, z * 0.27);
    add(a, loft([[0, 0.03, 0, 0.1], [0.1, -0.08, z * 0.04, 0.125], [0.28, -0.16, z * 0.04, 0.1], [0.46, -0.13, 0, 0.085]], { seg: 18, ring: 14 }), m.red);
    for (let k = 0; k < 9; k++) {
      const t = (k / 9) * Math.PI * 2;
      add(a, BALL, m.white, 0.46, -0.13 + Math.cos(t) * 0.085, Math.sin(t) * 0.085, 0.042);
    }
    add(a, BALL, m.black, 0.55, -0.12, 0, 0.1, 0.075, 0.07);
    add(a, BALL, m.black, 0.52, -0.05, 0, 0.035, 0.06, 0.035);
    s.add(a);
    return a;
  };
  arm(1);
  const wave = arm(-1);
  return { group: s, head, wave };
}

function sleighModel({ m }) {
  const g = new THREE.Group();
  const sh = new THREE.Shape();
  sh.moveTo(-1.0, 0.75);
  sh.quadraticCurveTo(-1.15, 0.05, -0.65, 0);
  sh.lineTo(0.55, 0);
  sh.quadraticCurveTo(1.15, 0.05, 1.1, 0.62);
  sh.quadraticCurveTo(1.0, 0.3, 0.6, 0.3);
  sh.quadraticCurveTo(0.1, 0.24, -0.2, 0.42);
  sh.quadraticCurveTo(-0.6, 0.6, -1.0, 0.75);
  const side = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 24 });
  const rim = tube(sh.getSpacedPoints(60).map((p) => V(p.x, p.y)), 0.024, true);
  for (const z of [-0.5, 0.5]) {
    add(g, side, m.wood, 0, 0, z - 0.025);
    add(g, rim, m.gold, 0, 0, z + Math.sign(z) * 0.05);
    const scroll = [];
    for (let k = 0; k < 40; k++) {
      const a = k * 0.32;
      const r = 0.02 + k * 0.0042;
      scroll.push(V(0.3 + Math.cos(a) * r * 1.4, 0.15 + Math.sin(a) * r * 0.6));
    }
    add(g, tube(scroll, 0.011), m.gold, 0, 0, z + Math.sign(z) * 0.06);
    add(g, tube([V(-1.2, -0.3), V(-0.5, -0.32), V(0.7, -0.32), V(1.35, -0.22), V(1.62, 0.12), V(1.45, 0.38), V(1.28, 0.26)], 0.035), m.gold, 0, 0, z);
    for (const x of [-0.6, 0.0, 0.6]) add(g, tube([V(x, 0.02), V(x + 0.05, -0.15), V(x, -0.32)], 0.026), m.gold, 0, 0, z);
  }
  add(g, new THREE.BoxGeometry(1.5, 0.07, 1), m.wood, 0, 0.02, 0);
  const back = add(g, new THREE.BoxGeometry(0.07, 0.75, 1), m.wood, -0.95, 0.38, 0);
  back.rotation.z = 0.2;
  const dash = add(g, new THREE.BoxGeometry(0.07, 0.6, 1), m.wood, 0.98, 0.28, 0);
  dash.rotation.z = -0.35;
  // 礼物袋
  add(g, loft([[-0.62, 0.1, 0, 0.36], [-0.66, 0.4, 0, 0.46, 0.46], [-0.62, 0.75, 0, 0.36, 0.38], [-0.56, 0.98, 0, 0.17], [-0.6, 1.12, 0, 0.23]], { ring: 24 }), m.sack);
  const tie = add(g, new THREE.TorusGeometry(0.17, 0.03, 8, 24), m.gold, -0.56, 0.97, 0);
  tie.rotation.x = Math.PI / 2;
  [[-0.3, 0.62, 0.36, 0x1f6b3f], [-0.95, 0.85, 0.2, 0x27489a], [-0.35, 0.6, -0.34, 0xa8781c]].forEach(([x, y, z, c], k) => {
    const b = add(g, new THREE.BoxGeometry(0.28, 0.28, 0.28), mat(c, 0.5), x, y, z);
    b.rotation.set(0.2 * k, 0.5 + k, 0.2);
    add(b, new THREE.BoxGeometry(0.29, 0.29, 0.06), m.gold);
    add(b, new THREE.BoxGeometry(0.06, 0.29, 0.29), m.gold);
  });
  return g;
}

const SECONDS = 9;
export class Santa {
  constructor(scene, sparks, sfx) {
    Object.assign(this, { scene, sparks, sfx, time: -1 });
  }
  get active() {
    return this.time >= 0;
  }
  _build() {
    const kit = buildKit();
    this.group = new THREE.Group();
    this.sleigh = sleighModel(kit);
    this.santa = santaFigure(kit);
    this.santa.group.position.set(0.2, 0.42, 0);
    this.sleigh.add(this.santa.group);
    this.group.add(this.sleigh);
    this.deer = [];
    for (const [row, x] of [2.75, 4.75].entries()) {
      for (const z of [-0.48, 0.48]) {
        const d = reindeer(kit, row === 1 && z > 0);
        d.group.position.set(x, 0.35, z);
        this.group.add(d.group);
        this.deer.push({ ...d, x, z, off: row * 1.1 + (z > 0 ? 0.6 : 0) });
      }
    }
    // 缰绳：每帧跟着驯鹿动
    this.reins = [-1, 1].map(() => {
      const line = new THREE.Mesh(new THREE.BufferGeometry(), kit.m.rope);
      line.frustumCulled = false;
      this.group.add(line);
      return line;
    });
    this.scene.add(this.group);
  }
  start() {
    if (this.active) return;
    if (!this.group) this._build();
    this.time = 0;
    this.bells = 0;
    this.group.visible = true;
    this.sfx('sparkle');
  }
  update(dt, camera) {
    if (!this.active) return;
    this.time += dt;
    const t = this.time;
    const p = t / SECONDS;
    if (p >= 1) {
      this.time = -1;
      this.group.visible = false;
      return;
    }
    // 从左后方飞来，到中间离镜头最近，再往右上方飞走
    const d = 12 + 5 * (2 * p - 1) ** 2;
    const hh = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d;
    const hw = hh * camera.aspect;
    const s = THREE.MathUtils.clamp(hw / 8, 0.4, 0.8);
    const x = THREE.MathUtils.lerp(-hw - 7 * s, hw + 2.5 * s, p);
    const y = hh * (0.02 + 0.5 * p);
    this.group.position.set(x, y, -d).applyMatrix4(camera.matrixWorld);
    this.group.quaternion.copy(camera.quaternion);
    this.group.rotateY(-0.55 + 0.75 * p);
    this.group.rotateZ(0.1 + Math.sin(t * 1.3) * 0.03);
    this.group.rotateX(0.12);
    this.group.scale.setScalar(s);

    this.sleigh.position.y = Math.sin(t * 2.4) * 0.07;
    this.sleigh.rotation.z = Math.sin(t * 2.4 + 0.8) * 0.03;
    this.santa.wave.rotation.set(-0.55, 0, 1.45 + Math.sin(t * 6) * 0.28);
    this.santa.head.rotation.set(0, -0.45 + Math.sin(t * 1.5) * 0.12, Math.sin(t * 3) * 0.04);
    for (const r of this.deer) {
      const w = t * 8.5 + r.off;
      r.group.position.y = 0.35 + Math.sin(w) * 0.09;
      r.body.rotation.z = Math.sin(w + 1.2) * 0.07;
      r.front.rotation.z = Math.sin(w + 2.4) * 0.05;
      for (const l of r.legs) {
        const q = Math.sin(w + l.phase);
        l.hip.rotation.z = q * 0.75 + (l.back ? -0.15 : 0.2);
        l.knee.rotation.z = -(0.35 + 0.75 * Math.max(0, Math.cos(w + l.phase))) * (l.back ? 0.8 : 1.15);
      }
    }
    this.reins.forEach((mesh, k) => {
      const z = k ? 0.48 : -0.48;
      const pair = this.deer.filter((r) => r.z === z);
      const pts = [V(0.85, 0.85 + this.sleigh.position.y, z * 0.4), V(1.7, 0.5, z * 0.8)];
      pair.forEach((r) => pts.push(V(r.x - 0.1, r.group.position.y + 0.3, z * 1.0), V(r.x + 0.5, r.group.position.y + 0.42, z * 1.0)));
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.016, 5);
    });
    // 金粉
    this.group.updateMatrixWorld();
    const v = V(0, 0, 0);
    for (let k = 0, n = Math.ceil(dt * 170); k < n && dt > 0; k++) {
      v.set(-1.4 + Math.random(), -0.4 + Math.random() * 0.5, (Math.random() - 0.5) * 1.2);
      this.group.localToWorld(v);
      this.sparks.emit(v.x, v.y, v.z, -0.8 - Math.random(), -0.2 - Math.random() * 0.5, 0, Math.random() < 0.7 ? 0xffd27a : 0xffffff, 0.6 + Math.random() * 0.8, 1 + Math.random(), -0.5, 0.8, true);
    }
    if (t > this.bells) {
      this.sfx('note', p * 1.6 - 0.8, 7 + (Math.round(this.bells / 0.35) % 2));
      this.bells += 0.35;
    }
  }
}
