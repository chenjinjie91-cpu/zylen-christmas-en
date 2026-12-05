// 愿望星：每个愿望是一颗挂在树上的小星星，摸到（鼠标划过或魔法指尖碰到）就显示愿望内容。
// 合十 🙏 时所有愿望变成孔明灯，带着字慢慢飞上夜空，过一会儿再落回树上。
import * as THREE from 'three';
import { radiusAt, heightAt } from './shapes.js';

const GOLDEN = 0.6180339887;
const frac = (x) => x - Math.floor(x);
const FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

function starTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.15, 'rgba(255,240,200,0.95)');
  grad.addColorStop(0.4, 'rgba(255,200,110,0.35)');
  grad.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // 四道星芒
  g.globalCompositeOperation = 'lighter';
  for (const [w, h] of [[120, 6], [6, 120], [70, 3], [3, 70]]) {
    const lg = g.createRadialGradient(64, 64, 0, 64, 64, Math.max(w, h) / 2);
    lg.addColorStop(0, 'rgba(255,250,230,0.9)');
    lg.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = lg;
    g.save();
    g.translate(64, 64);
    if (w === 70 || w === 3) g.rotate(Math.PI / 4);
    g.fillRect(-w / 2, -h / 2, w, h);
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function labelTexture(text, from) {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 300;
  const g = cv.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let fs = 88;
  g.font = `600 ${fs}px ${FONT}`;
  const w = g.measureText(text).width;
  if (w > 960) {
    fs *= 960 / w;
    g.font = `600 ${fs}px ${FONT}`;
  }
  g.shadowColor = 'rgba(255, 170, 80, 0.9)';
  g.shadowBlur = 28;
  g.fillStyle = '#fff3d6';
  g.fillText(text, 512, from ? 115 : 150);
  if (from) {
    g.shadowBlur = 16;
    g.font = `400 52px ${FONT}`;
    g.fillStyle = 'rgba(255, 228, 180, 0.85)';
    g.fillText(`—— ${from}`, 512, 225);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 愿望星挂在当前树轮廓表面稍外一点
function treeSpot(h, a) {
  const r = radiusAt(h) * 0.98 + 0.3;
  return new THREE.Vector3(Math.cos(a) * r, heightAt(h), Math.sin(a) * r);
}

export class Wishes {
  constructor(root) {
    this.root = root;
    this.group = new THREE.Group();
    root.add(this.group);
    this.starTex = starTexture();
    this.items = [];
    this.releaseLeft = 0;     // 放飞剩余秒数
    this.releaseMix = 0;      // 0 = 在树上，1 = 在天上
    this.onArrive = () => {};
  }

  get count() {
    return this.items.length;
  }

  setAll(list) {
    for (const it of this.items) this._dispose(it);
    this.items = [];
    list.forEach((w) => this._create(w));
  }

  remove(id) {
    const idx = this.items.findIndex((it) => it.wish.id === id);
    if (idx < 0) return;
    this._dispose(this.items[idx]);
    this.items.splice(idx, 1);
  }

  // 新许的愿：从 startLocal 飞到树上
  add(wish, startLocal) {
    const it = this._create(wish);
    it.star.position.copy(startLocal);
    it.fly = { from: startLocal.clone(), t: 0, dur: 2.2 };
    it.labelUntil = performance.now() + 4500;
    return it;
  }

  release(seconds = 9) {
    if (!this.items.length) return false;
    this.releaseLeft = seconds;
    return true;
  }

  get releasing() {
    return this.releaseLeft > 0;
  }

  // 鼠标射线碰到哪颗星
  pick(raycaster) {
    const hit = raycaster.intersectObjects(this.items.map((it) => it.star), false)[0];
    return hit ? this.items.find((it) => it.star === hit.object) : null;
  }

  _create(wish) {
    const i = this.items.length;
    const star = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.starTex, color: 0xffe2a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    star.scale.setScalar(0.6);
    const label = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: labelTexture(wish.text, wish.from), transparent: true, depthWrite: false, opacity: 0, toneMapped: false, color: 0xdddddd }),
    );
    label.scale.set(5.6, 1.64, 1);
    this.group.add(star, label);

    // 位置按序号决定，新增愿望不会打乱旧的
    const h = 0.1 + 0.76 * frac(0.5 + i * GOLDEN);
    const a = i * 2.39996 + 1.3;
    const treePos = treeSpot(h, a);
    const u = 1 - 2 * frac(0.25 + i * 0.381966);
    const s = Math.sqrt(1 - u * u);
    const gr = 5 + frac(i * 0.37) * 4;
    const galaxyPos = new THREE.Vector3(Math.cos(a * 1.7) * s * gr, u * gr * 0.55 + 0.5, Math.sin(a * 1.7) * s * gr);
    // 放飞时围着树散开，飘在树的两侧和上半部分，不跑出画面
    const sr = 4.5 + frac(i * 0.53) * 3.5;
    const skyPos = new THREE.Vector3(Math.cos(a) * sr, 2.2 + frac(i * 0.29) * 3.6, Math.sin(a) * sr);

    star.position.copy(treePos);
    const it = { wish, star, label, h, a, treePos, galaxyPos, skyPos, phase: Math.random() * 10, fly: null, labelUntil: 0, labelOpacity: 0 };
    this.items.push(it);
    return it;
  }

  _dispose(it) {
    this.group.remove(it.star, it.label);
    it.star.material.dispose();
    it.label.material.map.dispose();
    it.label.material.dispose();
  }

  /**
   * mode: 'tree' | 'scatter' | 'away'
   * touch: 被摸到的那颗（鼠标悬停）；finger: 魔法指尖的局部坐标
   */
  update(dt, t, mode, { hover = null, finger = null, sparks = null } = {}) {
    const now = performance.now();
    if (this.releaseLeft > 0) this.releaseLeft -= dt;
    const relTarget = this.releaseLeft > 0 ? 1 : 0;
    this.releaseMix += (relTarget - this.releaseMix) * (1 - Math.exp(-dt * (relTarget ? 0.45 : 0.8)));
    const rel = this.releaseMix;
    const k = 1 - Math.exp(-dt * 3);
    const tmp = new THREE.Vector3();
    const world = new THREE.Vector3();

    for (const it of this.items) {
      const { star, label } = it;
      let target = mode === 'scatter' ? it.galaxyPos : it.treePos;
      let alpha = mode === 'away' ? 0.12 : 1;

      if (rel > 0.001) {
        // 孔明灯：一边升一边左右飘
        tmp.copy(target).lerp(it.skyPos, rel);
        tmp.x += Math.sin(t * 0.6 + it.phase) * 0.6 * rel;
        tmp.z += Math.cos(t * 0.5 + it.phase) * 0.6 * rel;
        target = tmp;
        alpha = Math.max(alpha, rel);
      }

      if (it.fly) {
        const f = it.fly;
        f.t += dt;
        const p = Math.min(1, f.t / f.dur);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        star.position.lerpVectors(f.from, it.treePos, e);
        star.position.y += Math.sin(p * Math.PI) * 2.2; // 划一道弧线
        if (sparks) sparks.trail(this.root.localToWorld(world.copy(star.position)), dt, 1.6);
        if (p >= 1) {
          it.fly = null;
          if (sparks) this._sparkle(sparks, this.root.localToWorld(world.copy(star.position)));
          this.onArrive(it);
        }
      } else {
        star.position.lerp(target, k);
      }

      // 摸到了就亮出愿望
      if (hover === it) it.labelUntil = now + 1500;
      if (finger && star.position.distanceToSquared(finger) < 0.9 * 0.9) it.labelUntil = now + 1800;
      const showLabel = now < it.labelUntil || rel > 0.5;
      it.labelOpacity += ((showLabel ? 1 : 0) - it.labelOpacity) * (1 - Math.exp(-dt * 5));

      const pulse = 1 + 0.18 * Math.sin(t * 2.4 + it.phase);
      const lantern = rel > 0.3;
      star.scale.setScalar((0.7 + rel * 0.5 + it.labelOpacity * 0.3) * pulse);
      star.material.color.set(lantern ? 0xffb070 : 0xffe2a8);
      star.material.opacity = alpha;

      label.position.copy(star.position);
      label.position.y += 1.05;
      label.material.opacity = it.labelOpacity * alpha;
      label.visible = label.material.opacity > 0.01;
      label.scale.set(5.6 * (1 + rel * 0.15), 1.64 * (1 + rel * 0.15), 1);
    }
  }

  _sparkle(sparks, p) {
    for (let k = 0; k < 70; k++) {
      const a = (k / 70) * Math.PI * 2;
      const sp = 1.6 + Math.random() * 0.6;
      sparks.emit(p.x, p.y, p.z, Math.cos(a) * sp, Math.sin(a) * sp, (Math.random() - 0.5) * 0.6,
        Math.random() < 0.7 ? 0xffd27a : 0xffffff, 2 + Math.random(), 0.9 + Math.random() * 0.4, -0.5, 2.2, true);
    }
  }
}
