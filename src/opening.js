// 开场「金色旋风」：一圈金光从树根绕着树干螺旋往上卷，卷过的地方粒子落成树，
// 一路响上行音阶，卷到顶时树顶星"叮"地亮起。约 4.6 秒。
// 做法：维护一份"目标形状"，还没落下的粒子在旋风带里转，旋风卷过它在树上的高度时，就把目标换成树上的位置。
import * as THREE from 'three';
import { N, TREE, radiusAt } from './shapes.js';

const { H, BASE_Y } = TREE;
const TAU = Math.PI * 2;
const SECONDS = 4.6;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

export class Opening {
  /**
   * tree  目标圣诞树（带 grow：每颗粒子在树上的高度，0 = 树底，1 = 树顶，树顶星 1.06）
   * bg    旋风卷起来之前粒子先退去的暗背景
   */
  constructor({ root, tree, bg, sparks, sfx }) {
    Object.assign(this, { root, tree, bg, sparks, sfx });
    this.shape = { pos: new Float32Array(N * 3), col: new Float32Array(N * 3) };
    this.active = false;
    this.time = 0;
    this.tmp = new THREE.Vector3();
    // 每颗粒子固定的几个随机数：在旋风带里的高度、半径、起始角度
    this.u = new Float32Array(N);
    this.v = new Float32Array(N);
    this.a = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      this.u[i] = Math.random();
      this.v[i] = Math.random();
      this.a[i] = Math.random() * TAU;
    }
    // 从下往上的落下顺序
    this.order = Int32Array.from(Array.from({ length: N }, (_, i) => i).sort((p, q) => tree.grow[p] - tree.grow[q]));
  }

  start() {
    this.active = true;
    this.time = 0;
    this.ptr = 0;
    this.note = 1;
    this.starLit = false;
    this.shape.pos.set(this.bg.pos);
    this.shape.col.set(this.bg.col);
  }

  cancel() {
    this.active = false;
  }

  /** 返回 true 表示树已经完整出场 */
  update(dt) {
    if (!this.active) return false;
    this.time += dt;
    const t = this.time;
    // 旋风高度：先在树根转 0.5 秒，再用 3.5 秒卷到顶（1.08 = 连树顶星也卷到）
    const p = clamp01((t - 0.5) / 3.5);
    const g = (0.6 * p + 0.4 * p * p * (3 - 2 * p)) * 1.08;
    this._release(g);
    this._notes(Math.min(1, g));
    this._swirl(t, Math.min(1, g));
    if (t >= SECONDS) {
      this.active = false;
      return true;
    }
    return false;
  }

  /** 树上高度 ≤ g 的粒子落到树上 */
  _release(g) {
    const { pos, col } = this.shape;
    const tp = this.tree.pos;
    const tc = this.tree.col;
    const gr = this.tree.grow;
    while (this.ptr < N && gr[this.order[this.ptr]] <= g) {
      const i = this.order[this.ptr++];
      const i3 = i * 3;
      for (let j = 0; j < 3; j++) {
        pos[i3 + j] = tp[i3 + j];
        col[i3 + j] = tc[i3 + j];
      }
      if (gr[i] >= 1.05 && !this.starLit) {
        this.starLit = true;
        this.sfx('chime');
        this._starRing();
      }
    }
  }

  /** 一路往上长，一路响音阶 */
  _notes(g) {
    const step = Math.min(9, Math.floor(g * 9 + 0.5));
    if (step >= this.note) {
      this.sfx('note', 0, step - 1);
      this.note = step + 1;
    }
  }

  /** 还没落下的粒子在旋风带里转，带子的高度跟着卷到哪儿；前沿冒火花 */
  _swirl(t, g) {
    const yF = BASE_Y + g * H;
    const rF = radiusAt(g) * 1.1 + 0.5;
    const { pos, col } = this.shape;
    const { u, v, a } = this;
    for (let k = this.ptr; k < N; k++) {
      const i = this.order[k];
      const ang = a[i] + t * (2.4 + 2.4 * u[i]);
      const r = rF + v[i] * 0.9 * (1 - 0.5 * g);
      const i3 = i * 3;
      pos[i3] = Math.cos(ang) * r;
      pos[i3 + 1] = yF + (u[i] - 0.3) * 0.9 * (1 - 0.4 * g) + Math.sin(ang * 3 + v[i] * 9) * 0.12;
      pos[i3 + 2] = Math.sin(ang) * r;
      // 一万多颗挤在一条带子里，要暗一点，不然会亮成一团白
      const b = 0.3 + 0.4 * v[i];
      col[i3] = b;
      col[i3 + 1] = b * (0.72 + 0.15 * u[i]);
      col[i3 + 2] = b * 0.38;
    }
    if (this.ptr >= N) return;
    for (let k = 0; k < 6; k++) {
      const ang = Math.random() * TAU;
      const r = rF * (0.8 + Math.random() * 0.4);
      this._emit(Math.cos(ang) * r, yF + Math.random() * 0.6, Math.sin(ang) * r, -Math.sin(ang) * 2.4, 0.8 + Math.random(), Math.cos(ang) * 2.4);
    }
  }

  /** 树顶星亮起时，四周炸开一圈火花 */
  _starRing() {
    const y = BASE_Y + H + 0.55;
    for (let k = 0; k < 120; k++) {
      const a = (k / 120) * TAU;
      const sp = 3.5 * (0.7 + Math.random() * 0.6);
      this._emit(Math.cos(a) * 0.3, y, 0, Math.cos(a) * sp, Math.sin(a) * sp, (Math.random() - 0.5) * 0.6);
    }
  }

  _emit(x, y, z, vx, vy, vz) {
    this.root.localToWorld(this.tmp.set(x, y, z));
    this.sparks.emit(this.tmp.x, this.tmp.y, this.tmp.z, vx, vy, vz,
      Math.random() < 0.7 ? 0xffd27a : 0xffffff, 1.4 + Math.random() * 1.6, 0.5 + Math.random() * 0.6, -0.5, 1.3, true);
  }
}
