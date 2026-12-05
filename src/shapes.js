// 粒子能变成的形状。每个形状给出每颗粒子的目标位置和颜色，
// 粒子数量、大小、随机种子在所有形状间共用，这样就能互相变形。
import * as THREE from 'three';

// 手机、小平板（触屏小屏幕）上粒子少一些、画面分辨率低一些，跑得更顺
export const MOBILE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
export const PIXEL_RATIO = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.5 : 2);
export const N = MOBILE ? 9000 : 16000;
export const TREE = { H: 9, R: 3.6, BASE_Y: -4.6 };

// 树的轮廓：从下到上 64 段，每段的半径（圆锥）。照片和愿望星按它挂到树上。
const PROFILE_BINS = 64;
function coneProfile() {
  const r = new Float32Array(PROFILE_BINS);
  for (let b = 0; b < PROFILE_BINS; b++) r[b] = (1 - b / (PROFILE_BINS - 1)) * TREE.R + 0.08;
  return { yMin: TREE.BASE_Y, yMax: TREE.BASE_Y + TREE.H, r };
}
export const treeProfile = coneProfile();
/** t: 0 = 树底，1 = 树顶 */
export function radiusAt(t) {
  const f = Math.max(0, Math.min(1, t)) * (PROFILE_BINS - 1);
  const i = Math.floor(f);
  const j = Math.min(PROFILE_BINS - 1, i + 1);
  return treeProfile.r[i] + (treeProfile.r[j] - treeProfile.r[i]) * (f - i);
}
export function heightAt(t) {
  return treeProfile.yMin + t * (treeProfile.yMax - treeProfile.yMin);
}

const c = new THREE.Color();
const rand = Math.random;
const gauss = () => {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
function setCol(arr, i, hex, jitter = 0) {
  c.set(hex);
  if (jitter) c.offsetHSL((rand() - 0.5) * jitter, 0, (rand() - 0.5) * jitter);
  arr[i * 3] = c.r;
  arr[i * 3 + 1] = c.g;
  arr[i * 3 + 2] = c.b;
}
function setPos(arr, i, x, y, z) {
  arr[i * 3] = x;
  arr[i * 3 + 1] = y;
  arr[i * 3 + 2] = z;
}
function shell(rMin, rMax) {
  const u = rand() * 2 - 1;
  const t = rand() * Math.PI * 2;
  const r = rMin + (rMax - rMin) * Math.cbrt(rand());
  const s = Math.sqrt(1 - u * u);
  return [r * s * Math.cos(t), r * u, r * s * Math.sin(t)];
}

// ---------- 圣诞树（同时决定每颗粒子的大小和"身份"） ----------
export function makeTree() {
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const seed = new Float32Array(N);
  const greens = [0x1f9d55, 0x2ecc71, 0x0f7a43, 0x52d68a, 0x14663a];
  const { H, R, BASE_Y } = TREE;
  let i = 0;

  const body = Math.floor(N * 0.72);
  for (; i < body; i++) {
    const h = Math.pow(rand(), 0.85);
    const tier = (h * 7) % 1;
    const rMax = (1 - h) * R * (0.72 + 0.38 * (1 - tier)) + 0.08;
    const r = rMax * Math.pow(rand(), 0.45);
    const a = rand() * Math.PI * 2;
    setPos(pos, i, Math.cos(a) * r, BASE_Y + h * H + (1 - tier) * 0.25, Math.sin(a) * r);
    const roll = rand();
    let hex = greens[(rand() * greens.length) | 0];
    let sz = 0.9 + rand() * 0.8;
    if (roll < 0.07 && r > rMax * 0.6) { hex = 0xffc857; sz = 2.2; }
    else if (roll < 0.12 && r > rMax * 0.6) { hex = 0xff3b5c; sz = 2.2; }
    else if (roll < 0.15) { hex = 0xfff4d6; sz = 1.4; }
    setCol(col, i, hex);
    size[i] = sz;
  }
  const garland = body + Math.floor(N * 0.12);
  for (let k = 0; i < garland; i++, k++) {
    const t = k / (garland - body);
    const h = t * 0.92;
    const a = t * 6.5 * Math.PI * 2;
    const r = (1 - h) * R * 1.02 + 0.12;
    const [jx, jy, jz] = shell(0, 0.08);
    setPos(pos, i, Math.cos(a) * r + jx, BASE_Y + h * H + 0.1 + jy, Math.sin(a) * r + jz);
    setCol(col, i, [0xffe2a8, 0xffb86b, 0xfff6e0][k % 3]);
    size[i] = 1.5 + rand() * 0.6;
  }
  const star = garland + Math.floor(N * 0.05);
  const starY = BASE_Y + H + 0.55;
  for (; i < star; i++) {
    const k = rand() * 10;
    const idx = Math.floor(k);
    const f = k - idx;
    const r0 = idx % 2 === 0 ? 0.75 : 0.3;
    const r1 = idx % 2 === 0 ? 0.3 : 0.75;
    const a0 = (idx / 10) * Math.PI * 2 + Math.PI / 2;
    const a1 = ((idx + 1) / 10) * Math.PI * 2 + Math.PI / 2;
    const fill = rand() < 0.6 ? 1 : rand();
    const x = (Math.cos(a0) * r0 * (1 - f) + Math.cos(a1) * r1 * f) * fill;
    const y = (Math.sin(a0) * r0 * (1 - f) + Math.sin(a1) * r1 * f) * fill;
    setPos(pos, i, x, starY + y, (rand() - 0.5) * 0.12);
    setCol(col, i, rand() < 0.8 ? 0xffd76a : 0xffffff);
    size[i] = 1.8 + rand();
  }
  for (; i < N; i++) {
    const a = rand() * Math.PI * 2;
    const r = R * (1.05 + Math.pow(rand(), 2) * 1.3);
    setPos(pos, i, Math.cos(a) * r, BASE_Y - 0.15 + (rand() - 0.5) * 0.08, Math.sin(a) * r);
    setCol(col, i, rand() < 0.5 ? 0x9fd8ff : 0xfff1c9);
    size[i] = 0.6 + rand() * 0.7;
  }
  for (let j = 0; j < N; j++) seed[j] = rand();
  // 画圈长树用：每颗粒子在树上的高度（0 = 树底，1 = 树顶），树顶星排在最后一起亮
  const grow = new Float32Array(N);
  for (let j = 0; j < N; j++) grow[j] = j >= garland && j < star ? 1.06 : (pos[j * 3 + 1] - BASE_Y) / H;
  return { pos, col, size, seed, grow };
}

// ---------- 星河：三条旋臂的螺旋星系，斜着看 ----------
export function makeGalaxy() {
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const tilt = 0.55;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  for (let i = 0; i < N; i++) {
    let x;
    let y;
    let z;
    let hex;
    const roll = rand();
    if (roll < 0.14) {
      // 核心
      const r = Math.abs(gauss()) * 1.1;
      const a = rand() * Math.PI * 2;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      y = gauss() * 0.35 * Math.max(0.2, 1 - r / 2.5);
      hex = rand() < 0.6 ? 0xffe9b8 : 0xfff8ee;
    } else if (roll < 0.9) {
      const arm = i % 3;
      const r = 0.8 + Math.pow(rand(), 0.75) * 11.5;
      const a = (arm * Math.PI * 2) / 3 + r * 0.42 + gauss() * (0.22 + r * 0.012);
      x = Math.cos(a) * r + gauss() * 0.25;
      z = Math.sin(a) * r + gauss() * 0.25;
      y = gauss() * 0.18 * (1 - r / 14);
      const t = r / 12;
      hex = t < 0.35 ? 0xbfe3ff : t < 0.65 ? (rand() < 0.5 ? 0x7aa8ff : 0xb48cff) : rand() < 0.5 ? 0xff8fd0 : 0x8f7dff;
      if (rand() < 0.05) hex = 0xffd27a;
    } else {
      // 远处零散星星
      [x, y, z] = shell(9, 18);
      y *= 0.5;
      hex = rand() < 0.7 ? 0xdfe8ff : 0xffe2b0;
    }
    // 绕 x 轴倾斜，让盘面朝向镜头一点
    const y2 = y * ct - z * st;
    const z2 = y * st + z * ct;
    setPos(pos, i, x, y2 + 0.4, z2);
    setCol(col, i, hex, 0.04);
  }
  return { pos, col };
}

// ---------- 文字：把字画到画布上，再按像素取点 ----------
const FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const HAS_CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;
let scriptFamily = '"Great Vibes", cursive';
let scriptScale = 1;
/** 英文用哪种手写体（family 是 CSS 字体名，scale 补偿不同字体的字面大小） */
export function setScriptFont(family, scale = 1) {
  scriptFamily = `"${family}", cursive`;
  scriptScale = scale;
}
export function makeText(lines, { width = 17 } = {}) {
  lines = lines.filter(Boolean);
  if (!lines.length) lines = ['Merry Christmas'];
  const W = 1600;
  const Hc = 800;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = Hc;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lineH = Hc / Math.max(2, lines.length);
  lines.forEach((line, k) => {
    const y = Hc / 2 + (k - (lines.length - 1) / 2) * lineH;
    if (HAS_CJK.test(line)) {
      let fs = Math.min(300, lineH * 0.82);
      g.font = `900 ${fs}px ${FONT}`;
      const w = g.measureText(line).width;
      if (w > W * 0.94) fs *= (W * 0.94) / w;
      g.font = `900 ${fs}px ${FONT}`;
      g.fillText(line, W / 2, y);
    } else {
      // 手写体笔画细，字号放大一些，再描一圈边加粗，粒子才拼得清楚
      let fs = Math.min(420, lineH * 1.15) * scriptScale;
      g.font = `400 ${fs}px ${scriptFamily}`;
      const w = g.measureText(line).width;
      if (w > W * 0.94) fs *= (W * 0.94) / w;
      g.font = `400 ${fs}px ${scriptFamily}`;
      g.lineJoin = 'round';
      g.lineWidth = Math.max(4, fs * 0.035);
      g.strokeStyle = '#fff';
      g.strokeText(line, W / 2, y + fs * 0.08);
      g.fillText(line, W / 2, y + fs * 0.08);
    }
  });
  const data = g.getImageData(0, 0, W, Hc).data;
  const pts = [];
  const step = 3;
  for (let y = 0; y < Hc; y += step) {
    for (let x = 0; x < W; x += step) {
      if (data[(y * W + x) * 4 + 3] > 140) pts.push(x, y);
    }
  }
  const count = pts.length / 2;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const scale = width / W;
  // 打乱顺序，让点多于粒子时均匀抽样
  const order = Array.from({ length: count }, (_, k) => k);
  for (let k = count - 1; k > 0; k--) {
    const j = (rand() * (k + 1)) | 0;
    [order[k], order[j]] = [order[j], order[k]];
  }
  for (let i = 0; i < N; i++) {
    if (count === 0) {
      setPos(pos, i, ...shell(6, 14));
      setCol(col, i, 0xffffff);
      continue;
    }
    if (i < count * 1.6 || rand() < 0.75) {
      const k = order[i % count];
      const px = pts[k * 2];
      const py = pts[k * 2 + 1];
      setPos(pos, i, (px - W / 2) * scale + gauss() * 0.025, (Hc / 2 - py) * scale + 0.9 + gauss() * 0.025, gauss() * 0.18);
      const t = py / Hc;
      setCol(col, i, rand() < 0.08 ? (rand() < 0.5 ? 0xff4d6d : 0x52d68a) : t < 0.5 ? 0xffe3a3 : 0xffc46b, 0.03);
    } else {
      // 多出来的粒子做成周围的淡淡光尘
      const [x, y, z] = shell(7, 15);
      setPos(pos, i, x, y * 0.6, z - 4);
      setCol(col, i, 0x6d7ea8, 0.05);
    }
  }
  return { pos, col };
}

export function daysToChristmas(now = new Date()) {
  let xmas = new Date(now.getFullYear(), 11, 25);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (today > xmas) xmas = new Date(now.getFullYear() + 1, 11, 25);
  return Math.round((xmas - today) / 86400000);
}

export function countdownLines() {
  const d = daysToChristmas();
  return d === 0 ? ['Merry', 'Christmas'] : ['Christmas in', `${d} days`];
}

// 画树时的背景：星河推远、调暗
export function dimmed(shape, push = 10, k = 0.28) {
  const pos = new Float32Array(shape.pos);
  const col = new Float32Array(shape.col);
  for (let i = 0; i < N; i++) {
    pos[i * 3 + 2] -= push;
    col[i * 3] *= k; col[i * 3 + 1] *= k; col[i * 3 + 2] *= k;
  }
  return { pos, col };
}

// ---------- 👍 点赞的四种造型 ----------
// 先把造型拆成"线段 / 面 / 体"，按长度或面积分配粒子
function fillFrom(parts) {
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const total = parts.reduce((s, p) => s + p.weight, 0);
  // 粒子的大小是按序号分段固定的（树顶星星那段特别大），打乱顺序再分配，
  // 免得某个部件刚好全分到大粒子，亮成一团
  const order = Array.from({ length: N }, (_, k) => k);
  for (let k = N - 1; k > 0; k--) {
    const j = (rand() * (k + 1)) | 0;
    [order[k], order[j]] = [order[j], order[k]];
  }
  let n0 = 0;
  for (const part of parts) {
    const n = part === parts[parts.length - 1] ? N - n0 : Math.round((part.weight / total) * N);
    for (let k = 0; k < n && n0 < N; k++, n0++) {
      const i = order[n0];
      const [x, y, z] = part.sample();
      setPos(pos, i, x, y, z);
      setCol(col, i, part.color(), 0.03);
    }
  }
  return { pos, col };
}
function segment(a, b, thick, color, weight = 1) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0));
  return {
    weight: len * weight,
    color,
    sample() {
      const t = rand();
      return [a[0] + (b[0] - a[0]) * t + gauss() * thick, a[1] + (b[1] - a[1]) * t + gauss() * thick, (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * t + gauss() * thick * 1.6];
    },
  };
}
const pick = (arr) => () => arr[(rand() * arr.length) | 0];
const rotY = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
const rotX = ([x, y, z], a) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const rotZ = ([x, y, z], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];

// ❄️ 雪花：六条主枝，每条带三对侧枝，中间一圈六边形
export function makeSnowflake({ dust = true } = {}) {
  const ice = pick([0xffffff, 0xdff3ff, 0xa8dcff, 0x7cc4ff, 0xc9b8ff]);
  const bright = pick([0xffffff, 0xeaf7ff]);
  const parts = [];
  const R = 4.9;
  const C = [0, 0.9];
  const at = (a, r) => [C[0] + Math.cos(a) * r, C[1] + Math.sin(a) * r, 0];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 2;
    parts.push(segment(at(a, 0.4), at(a, R), 0.07, ice, 1.6));
    for (const [t, len] of [[0.3, 1.25], [0.52, 1.05], [0.72, 0.75], [0.88, 0.4]]) {
      const base = at(a, R * t);
      for (const side of [-1, 1]) {
        const b = a + side * (Math.PI / 3);
        parts.push(segment(base, [base[0] + Math.cos(b) * len, base[1] + Math.sin(b) * len, 0], 0.05, ice, 1.2));
      }
    }
    // 枝头的小菱形
    const tip = at(a, R);
    parts.push({ weight: 0.6, color: bright, sample: () => { const rr = rand() * 0.28; const aa = rand() * Math.PI * 2; return [tip[0] + Math.cos(aa) * rr, tip[1] + Math.sin(aa) * rr, gauss() * 0.05]; } });
    // 内圈六边形
    const h0 = at(a, 1.15);
    const h1 = at(a + Math.PI / 3, 1.15);
    parts.push(segment(h0, h1, 0.05, bright, 1.4));
  }
  parts.push({ weight: 1.2, color: bright, sample: () => { const rr = Math.sqrt(rand()) * 0.55; const aa = rand() * Math.PI * 2; return [C[0] + Math.cos(aa) * rr, C[1] + Math.sin(aa) * rr, gauss() * 0.08]; } });
  // 周围的冰晶微光
  if (dust) parts.push({ weight: 3.5, color: pick([0x5c7fa8, 0x8fb8e0]), sample: () => { const [x, y, z] = shell(5.5, 9); return [x, y * 0.7 + 0.9, z * 0.4 - 1]; } });
  return fillFrom(parts);
}

// 🎁 礼物盒：红色盒子 + 金色缎带十字 + 顶上的蝴蝶结
export function makeGift({ dust = true } = {}) {
  const W = 2.6, Hh = 2.1, D = 2.6, Y0 = -1.4; // 半宽、半高、半深、中心 y
  const red = pick([0xff3b5c, 0xff4d6d, 0xe8304f, 0xff6b81]);
  const gold = pick([0xffd27a, 0xffc04d, 0xffe6a8]);
  const ribbonW = 0.42;
  const view = (p) => rotX(rotY(p, 0.62), 0.22); // 斜着放，看得到顶面和两个侧面
  const box = {
    weight: 60,
    color: null,
    sample() {
      // 在六个面上均匀取点（底面略过），缎带区域换成金色
      const f = (rand() * 5) | 0;
      const u = rand() * 2 - 1;
      const v = rand() * 2 - 1;
      let p;
      if (f === 0) p = [u * W, v * Hh, D];
      else if (f === 1) p = [u * W, v * Hh, -D];
      else if (f === 2) p = [W, v * Hh, u * D];
      else if (f === 3) p = [-W, v * Hh, u * D];
      else p = [u * W, Hh, v * D];
      const onRibbon = Math.abs(p[0]) < ribbonW || Math.abs(p[2]) < ribbonW;
      this._c = onRibbon ? gold() : rand() < 0.05 ? 0xffd1dc : red();
      // 棱上的点亮一点，盒子轮廓更清楚
      const edge = [Math.abs(p[0]) / W, Math.abs(p[1]) / Hh, Math.abs(p[2]) / D].filter((q) => q > 0.97).length >= 2;
      if (edge) this._c = 0xffe3c0;
      return view([p[0], p[1] + Y0, p[2]]);
    },
  };
  box.color = () => box._c;
  // 盒盖的边：一圈稍微突出的亮线
  // 十二条棱：单独加一份粒子，盒子的轮廓更清楚
  const edges = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) edges.push([[sx * W, -Hh, sz * D], [sx * W, Hh, sz * D]]);
  for (const sy of [-1, 1]) for (const s2 of [-1, 1]) {
    edges.push([[-W, sy * Hh, s2 * D], [W, sy * Hh, s2 * D]]);
    edges.push([[s2 * W, sy * Hh, -D], [s2 * W, sy * Hh, D]]);
  }
  const edgeLines = { weight: 9, color: pick([0xffe3c0, 0xffd1dc]), sample() { const [a, b] = edges[(rand() * edges.length) | 0]; const t = rand(); return view([a[0] + (b[0] - a[0]) * t + gauss() * 0.03, a[1] + (b[1] - a[1]) * t + Y0 + gauss() * 0.03, a[2] + (b[2] - a[2]) * t + gauss() * 0.03]); } };
  const lid = { weight: 10, color: gold, sample() { const t = rand() * 4; const s2 = t % 1 * 2 - 1; const side = Math.floor(t); const L = 1.06; const p = side === 0 ? [s2 * W * L, Hh * 0.72, D * L] : side === 1 ? [s2 * W * L, Hh * 0.72, -D * L] : side === 2 ? [W * L, Hh * 0.72, s2 * D * L] : [-W * L, Hh * 0.72, s2 * D * L]; return view([p[0], p[1] + Y0 + gauss() * 0.04, p[2]]); } };
  // 蝴蝶结：两个圈 + 两条飘带
  const bowY = Y0 + Hh;
  const loop = (dir) => ({ weight: 9, color: gold, sample() { const t = rand() * Math.PI * 2; const x = dir * (1.1 + Math.cos(t) * 1.0); const y = 0.75 + Math.sin(t) * 0.62; return view([x + gauss() * 0.05, bowY + y + gauss() * 0.05, gauss() * 0.12]); } });
  const tail = (dir) => ({ weight: 4, color: gold, sample() { const t = rand(); return view([dir * (0.2 + t * 1.1) + gauss() * 0.05, bowY + 0.1 - t * 0.9 + Math.sin(t * 6) * 0.08, 0.3 + gauss() * 0.05]); } });
  const knot = { weight: 2, color: () => 0xfff1c9, sample: () => { const [x, y, z] = shell(0, 0.32); return view([x, bowY + 0.35 + y, z]); } };
  const dustPart = { weight: 12, color: pick([0x8a6a3a, 0x6d7ea8, 0xb07a8a]), sample: () => { const [x, y, z] = shell(6, 10); return [x, y * 0.6 + 0.5, z * 0.5 - 3]; } };
  return fillFrom([box, edgeLines, lid, loop(-1), loop(1), tail(-1), tail(1), knot, dust && dustPart].filter(Boolean));
}

// 🌿 花环：一圈松枝 + 红果子 + 小金灯 + 底下的红色蝴蝶结
export function makeWreath({ dust = true } = {}) {
  const R = 3.7, r = 0.95, C = [0, 1.1];
  const green = pick([0x1f9d55, 0x2ecc71, 0x0f7a43, 0x52d68a, 0x14663a, 0x0b5d33]);
  const ring = {
    weight: 70,
    color: null,
    sample() {
      const a = rand() * Math.PI * 2;
      const b = rand() * Math.PI * 2;
      const rr = r * Math.pow(rand(), 0.35);
      const roll = rand();
      this._c = roll < 0.07 ? 0xff2d4a : roll < 0.13 ? 0xffd27a : roll < 0.15 ? 0xffffff : green();
      // 松针：沿切线方向拉长一点
      const R2 = R + rr * Math.cos(b);
      return [C[0] + Math.cos(a) * R2, C[1] + Math.sin(a) * R2, rr * Math.sin(b) * 0.8];
    },
  };
  ring.color = () => ring._c;
  // 一圈小灯串
  const lights = { weight: 8, color: pick([0xffe2a8, 0xfff6e0, 0xffb86b]), sample() { const a = rand() * Math.PI * 2; const w = R + Math.sin(a * 9) * r * 0.75; return [C[0] + Math.cos(a) * w, C[1] + Math.sin(a) * w, Math.cos(a * 9) * r * 0.7 + 0.3]; } };
  const bowC = [0, C[1] - R - 0.15];
  const red = pick([0xd7263d, 0xff3b5c, 0xb3122e]);
  const loop = (dir) => ({ weight: 7, color: red, sample() { const t = rand() * Math.PI * 2; return [bowC[0] + dir * (1.0 + Math.cos(t) * 0.95) + gauss() * 0.05, bowC[1] + 0.35 + Math.sin(t) * 0.6 + gauss() * 0.05, 1.1 + gauss() * 0.1]; } });
  const tail = (dir) => ({ weight: 4, color: red, sample() { const t = rand(); return [bowC[0] + dir * (0.15 + t * 0.9) + gauss() * 0.05, bowC[1] - t * 1.7 + gauss() * 0.04, 1.05]; } });
  const knot = { weight: 1.5, color: () => 0xffd27a, sample: () => { const [x, y, z] = shell(0, 0.3); return [bowC[0] + x, bowC[1] + 0.3 + y, 1.15 + z]; } };
  const dustPart = { weight: 10, color: pick([0x3c6e52, 0x6d7ea8, 0x8a6a3a]), sample: () => { const [x, y, z] = shell(6.5, 10); return [x, y * 0.6 + 1, z * 0.5 - 3]; } };
  return fillFrom([ring, lights, loop(-1), loop(1), tail(-1), tail(1), knot, dust && dustPart].filter(Boolean));
}

// 🔔 圣诞铃铛：一对金铃铛（圆顶、收腰、外翻的口沿、铃舌），顶上是红蝴蝶结和冬青叶
export function makeBells({ dust = true } = {}) {
  const gold = pick([0xffd27a, 0xffc04d, 0xffe6a8, 0xf0b040]);
  const H = 3.4;
  // 铃身轮廓：t 从顶(0)到口(1)
  const bellR = (t) => {
    let r = 0.95 + 0.35 * t + 0.9 * Math.pow(t, 3.2);
    if (t < 0.16) r *= Math.sqrt(Math.sin((t / 0.16) * Math.PI / 2)); // 圆顶
    if (t > 0.86) r += 0.38 * Math.pow((t - 0.86) / 0.14, 2);        // 口沿外翻
    return r;
  };
  const place = (p, cx, tilt) => {
    const q = rotZ(p, tilt);
    return [q[0] + cx, q[1] + 2.7, q[2]];
  };
  const bell = (cx, tilt) => {
    const part = {
      weight: 42,
      color: () => part._c,
      sample() {
        let t;
        do { t = rand(); } while (rand() > bellR(t) / 2.6 + 0.1);
        const a = rand() * Math.PI * 2;
        const rr = bellR(t);
        // 左上方打光：朝光的一侧更亮，口沿和腰线是亮金色
        const lit = Math.cos(a - 2.3) * 0.5 + 0.5;
        part._c = t > 0.95 || Math.abs(t - 0.62) < 0.02 ? 0xfff1c9 : lit > 0.85 ? 0xfff6e0 : lit < 0.25 ? 0xb87a1e : gold();
        return place([Math.cos(a) * rr, -t * H, Math.sin(a) * rr], cx, tilt);
      },
    };
    return part;
  };
  const clapper = (cx, tilt) => ({ weight: 3, color: () => 0xffe6a8, sample: () => { const [x, y, z] = shell(0, 0.36); return place([x, y - H - 0.3, z], cx, tilt); } });
  const hook = (cx, tilt) => ({ weight: 1.5, color: gold, sample: () => { const a = rand() * Math.PI * 2; return place([Math.cos(a) * 0.28 + gauss() * 0.03, 0.3 + Math.sin(a) * 0.28, gauss() * 0.04], cx, tilt); } });
  const red = pick([0xff2d4a, 0xff4d6d, 0xe8304f]);
  const top = [0, 3.35];
  const loop = (dir) => ({ weight: 7, color: red, sample() { const t = rand() * Math.PI * 2; const fill = rand() < 0.7 ? 1 : Math.sqrt(rand()); return [top[0] + dir * (0.95 + Math.cos(t) * 0.85 * fill) + gauss() * 0.04, top[1] + 0.35 + Math.sin(t) * 0.55 * fill + gauss() * 0.04, 0.6 + gauss() * 0.08]; } });
  const tail = (dir) => ({ weight: 3, color: red, sample() { const t = rand(); return [top[0] + dir * (0.15 + t * 0.7) + gauss() * 0.04, top[1] - t * 1.1 + gauss() * 0.04, 0.55]; } });
  const knot = { weight: 1.5, color: () => 0xff6b81, sample: () => { const [x, y, z] = shell(0, 0.26); return [top[0] + x, top[1] + 0.3 + y, 0.7 + z]; } };
  // 冬青叶：在蝴蝶结后面，往两边伸
  const leaf = (ang) => ({ weight: 4, color: pick([0x1f9d55, 0x2ecc71, 0x0f7a43]), sample() { const t = rand(); const w = Math.sin(t * Math.PI) * 0.38 * (rand() * 2 - 1); const p = rotZ([t * 1.5, w + Math.sin(t * 14) * 0.05 * Math.sign(w), 0], ang); return [top[0] + p[0], top[1] + 0.45 + p[1], 0.1 + gauss() * 0.05]; } });
  const berries = { weight: 2, color: () => 0xff2d4a, sample: () => { const k = (rand() * 3) | 0; const [x, y, z] = shell(0, 0.16); return [top[0] - 0.22 + k * 0.22 + x, top[1] + 0.95 + (k === 1 ? 0.15 : 0) + y, 0.4 + z]; } };
  const dustPart = { weight: 14, color: pick([0x8a6a3a, 0x6d7ea8, 0xb08a4a]), sample: () => { const [x, y, z] = shell(6, 10); return [x, y * 0.6 + 0.5, z * 0.5 - 3]; } };
  return fillFrom([
    bell(-1.55, -0.3), bell(1.55, 0.3), clapper(-1.55, -0.3), clapper(1.55, 0.3), hook(-1.55, -0.3), hook(1.55, 0.3),
    leaf(Math.PI - 0.35), leaf(0.35), leaf(Math.PI / 2), berries, loop(-1), loop(1), tail(-1), tail(1), knot, dust && dustPart,
  ].filter(Boolean));
}

// 🎄 圣诞组合：花环当画框，礼物盒在中间，铃铛挂在花环顶上，四角飘着小雪花
export function makeCombo() {
  const flake = makeSnowflake({ dust: false });
  const comps = [
    { shape: makeWreath({ dust: false }), w: 0.36, s: 0.95, o: [0, 0.05, 0] },
    { shape: makeGift({ dust: false }), w: 0.22, s: 0.5, o: [0, 0.75, 0.6] },
    { shape: makeBells({ dust: false }), w: 0.18, s: 0.46, o: [0, 3.05, 0.9] },
    { shape: flake, w: 0.04, s: 0.32, o: [-6.6, 3.5, -0.5] },
    { shape: flake, w: 0.04, s: 0.32, o: [6.6, 3.5, -0.5] },
    { shape: flake, w: 0.035, s: 0.26, o: [-6.9, -2.0, -0.5] },
    { shape: flake, w: 0.035, s: 0.26, o: [6.9, -2.0, -0.5] },
  ];
  const total = comps.reduce((a, c) => a + c.w, 0) + 0.06; // 剩下 6% 做周围的光尘
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    // 每个造型的粒子顺序是打乱过的，取第 i 颗就等于从它身上随机取一颗
    let r = rand() * total;
    const c = comps.find((x) => (r -= x.w) < 0);
    if (!c) {
      const [x, y, z] = shell(8, 13);
      setPos(pos, i, x, y * 0.6 + 1, z * 0.5 - 4);
      setCol(col, i, rand() < 0.5 ? 0x6d7ea8 : 0x8a6a3a, 0.05);
      continue;
    }
    const i3 = i * 3;
    setPos(pos, i, c.shape.pos[i3] * c.s + c.o[0], c.shape.pos[i3 + 1] * c.s + c.o[1], c.shape.pos[i3 + 2] * c.s + c.o[2]);
    col[i3] = c.shape.col[i3];
    col[i3 + 1] = c.shape.col[i3 + 1];
    col[i3 + 2] = c.shape.col[i3 + 2];
  }
  return { pos, col };
}

export const SYMBOLS = {
  combo: { name: 'Christmas combo', emoji: '🎄', make: makeCombo },
  snowflake: { name: 'Snowflake', emoji: '❄️', make: makeSnowflake },
  gift: { name: 'Gift box', emoji: '🎁', make: makeGift },
  wreath: { name: 'Wreath', emoji: '🌿', make: makeWreath },
  bells: { name: 'Bells', emoji: '🔔', make: makeBells },
};
