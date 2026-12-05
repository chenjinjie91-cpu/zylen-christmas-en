// 照片：做成拍立得卡片，三种摆法——挂在树上 / 散在空中 / 拿到眼前
import * as THREE from 'three';
import { TREE, radiusAt, heightAt } from './shapes.js';

let captionFamily = '"Great Vibes", cursive';
export function setCaptionFont(family) {
  captionFamily = `"${family}", cursive`;
}

// 第 i 张照片在树上的位置：沿螺旋挂在当前树轮廓的外侧
function treeSlot(i, n) {
  const h = 0.12 + 0.68 * ((i + 0.5) / n);
  const a = i * 2.39996; // 黄金角，分布均匀
  const rr = radiusAt(h);
  const r = rr * 0.95 + 0.55;
  return {
    treePos: new THREE.Vector3(Math.sin(a) * r, heightAt(h), Math.cos(a) * r),
    treeQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0)),
    treeScale: 0.55 + Math.min(0.35, (rr / TREE.R) * 0.35),
  };
}

const CARD_W = 1.0;
const CARD_H = 1.18;

// 没放照片时用的示例卡片（点一下就能换成自己的照片）
const PLACEHOLDERS = [
  ['🎄', '#0f5132', '#1f8f4e', 'Merry Christmas'],
  ['🎁', '#7a1f2b', '#c0392b', 'Best Wishes'],
  ['⛄', '#1b3a5c', '#4f86c6', 'Let it snow'],
  ['🦌', '#5c3a1b', '#a0703a', 'Happy Holidays'],
  ['🔔', '#6b5212', '#d4a72c', 'Jingle Bells'],
  ['❄️', '#163049', '#3e7cb1', 'Winter Wonderland'],
  ['🕯️', '#4a1d3f', '#9b3d7a', 'Silent Night'],
  ['🍪', '#5a3214', '#b8743a', 'Sweet Holiday'],
];
const ADD_HINT = '+ Tap to use your photo';

function frameCanvas(draw, caption) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 604;
  const g = cv.getContext('2d');
  g.fillStyle = '#efe7d8';
  g.fillRect(0, 0, cv.width, cv.height);
  g.save();
  g.beginPath();
  g.rect(24, 24, 464, 464);
  g.clip();
  draw(g, 24, 24, 464, 464);
  g.restore();
  g.fillStyle = '#3b2f25';
  g.font = `400 40px ${captionFamily}, "PingFang SC", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(caption, 256, 548, 460);
  return cv;
}

function placeholderCanvas([emoji, c1, c2, caption], editable = true) {
  return frameCanvas((g, x, y, w, h) => {
    const grad = g.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, c2);
    grad.addColorStop(1, c1);
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 40; i++) {
      g.beginPath();
      g.arc(x + Math.random() * w, y + Math.random() * h, 1 + Math.random() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.font = '200px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, x + w / 2, y + h / 2 - 10);
    if (!editable) return;
    // 底部提示条：告诉你点它就能加照片
    g.fillStyle = 'rgba(0, 0, 0, 0.45)';
    g.fillRect(x, y + h - 78, w, 78);
    g.fillStyle = '#fff3d6';
    g.font = '600 34px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    g.fillText(ADD_HINT, x + w / 2, y + h - 38);
  }, caption);
}

// 已经有照片时，多挂一张「＋」卡片，点它继续添加
function addCardCanvas() {
  return frameCanvas((g, x, y, w, h) => {
    const grad = g.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#2a2418');
    grad.addColorStop(1, '#120f0a');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(246, 212, 139, 0.6)';
    g.setLineDash([18, 14]);
    g.lineWidth = 6;
    g.strokeRect(x + 30, y + 30, w - 60, h - 60);
    g.setLineDash([]);
    g.fillStyle = '#f6d48b';
    g.fillRect(x + w / 2 - 9, y + h / 2 - 110, 18, 150);
    g.fillRect(x + w / 2 - 75, y + h / 2 - 44, 150, 18);
    g.font = '600 44px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Add photos', x + w / 2, y + h / 2 + 100);
  }, 'Add more');
}

function imageCanvas(img, caption) {
  return frameCanvas((g, x, y, w, h) => {
    // 居中裁成正方形（cover）
    const s = Math.max(w / img.width, h / img.height);
    const dw = img.width * s;
    const dh = img.height * s;
    g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }, caption);
}

function captionFromUrl(url) {
  const name = decodeURIComponent(url.split('/').pop() || '').replace(/\.[^.]+$/, '');
  // 相机自动命名的文件（IMG_1234、DSC0001、纯数字）就不显示名字
  if (!name || /^(img|dsc|pxl|mvimg|wechat|微信图片|screenshot|截屏|photo)?[\s_\-]*[\d_\-\s]+$/i.test(name)) return 'Merry Christmas';
  return name.length > 14 ? name.slice(0, 13) + '…' : name;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export class PhotoGallery {
  constructor(parent, renderer) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
    this.cards = [];
    this.focusIndex = -1;
    this._geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
  }

  /**
   * 卡片有三种：photo 你的照片、sample 示例（点了换成你的）、add「＋」卡片。
   * editable = false（网上版）时不挂「＋」卡片，示例卡片上也不写「点我换成你的照片」
   */
  async setSources(urls, { editable = true } = {}) {
    const entries = [];
    if (urls.length) {
      const results = await Promise.allSettled(urls.slice(0, 36).map(loadImage));
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') entries.push({ cv: imageCanvas(r.value, captionFromUrl(urls[i])), kind: 'photo' });
      });
    }
    if (entries.length) {
      if (editable) entries.push({ cv: addCardCanvas(), kind: 'add' });
    } else {
      PLACEHOLDERS.forEach((p) => entries.push({ cv: placeholderCanvas(p, editable), kind: 'sample' }));
    }
    this._build(entries);
    return this.hasPhotos;
  }

  get hasPhotos() {
    return this.cards.some((c) => c.kind === 'photo');
  }

  /** 可以拿起来看的卡片（有照片时只看照片，没有时看示例） */
  focusable() {
    const own = this.cards.map((c, i) => (c.kind === 'photo' ? i : -1)).filter((i) => i >= 0);
    return own.length ? own : this.cards.map((c, i) => (c.kind === 'sample' ? i : -1)).filter((i) => i >= 0);
  }

  _build(entries) {
    for (const card of this.cards) {
      this.group.remove(card.mesh);
      card.mesh.material.map.dispose();
      card.mesh.material.dispose();
    }
    this.cards = [];
    const n = entries.length;
    entries.forEach(({ cv, kind }, i) => {
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAniso;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.DoubleSide,
        transparent: true,
        color: new THREE.Color(0.7, 0.7, 0.7), // 压暗一点，避免被辉光吃掉
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this._geo, mat);
      mesh.userData.index = i;

      const { treePos, treeQuat, treeScale } = treeSlot(i, n);

      // 散开：均匀分布在一个球面上，面朝外
      const y = 1 - (2 * (i + 0.5)) / n;
      const rr = Math.sqrt(1 - y * y);
      const phi = i * 2.39996;
      const scatterPos = new THREE.Vector3(Math.sin(phi) * rr * 7.5, y * 4.2 + 0.4, Math.cos(phi) * rr * 7.5);
      const scatterQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(scatterPos.x, scatterPos.z), 0));

      mesh.position.copy(treePos);
      mesh.quaternion.copy(treeQuat);
      mesh.scale.setScalar(treeScale);
      this.group.add(mesh);
      this.cards.push({ mesh, kind, treePos, treeQuat, treeScale, scatterPos, scatterQuat, scatterScale: 1.5 });
    });
    this.focusIndex = Math.min(this.focusIndex, this.cards.length - 1);
  }

  nextFocus() {
    const list = this.focusable();
    if (!list.length) return -1;
    const at = list.indexOf(this.focusIndex);
    this.focusIndex = list[(at + 1) % list.length];
    return this.focusIndex;
  }

  pick(raycaster) {
    const hit = raycaster.intersectObjects(this.cards.map((c) => c.mesh).filter((m) => m.visible), false)[0];
    return hit ? hit.object.userData.index : -1;
  }

  // mode: 'tree' | 'scatter' | 'focus'
  update(dt, mode, camera, root) {
    const k = 1 - Math.exp(-dt * 4.5);
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const rootQuatInv = root.getWorldQuaternion(new THREE.Quaternion()).invert();

    this.cards.forEach((card, i) => {
      const { mesh } = card;
      let targetPos;
      let targetQuat;
      let targetScale;
      let opacity = 1;

      if (mode === 'focus' && i === this.focusIndex) {
        // 放到镜头正前方：先算世界坐标，再换回树的局部坐标
        const dir = camera.getWorldDirection(new THREE.Vector3());
        tmpPos.copy(camera.position).addScaledVector(dir, 6);
        targetPos = root.worldToLocal(tmpPos.clone());
        targetQuat = tmpQuat.copy(rootQuatInv).multiply(camera.quaternion);
        targetScale = 2.1;
      } else if (mode === 'tree') {
        targetPos = card.treePos;
        targetQuat = card.treeQuat;
        targetScale = card.treeScale;
      } else if (mode === 'away') {
        // 文字/爱心时退到远处，不挡住主角
        targetPos = tmpPos.copy(card.scatterPos).multiplyScalar(1.9);
        targetPos.z -= 6;
        targetQuat = card.scatterQuat;
        targetScale = 1.2;
        opacity = 0; // 完全藏起来，不挡文字和造型
      } else {
        targetPos = card.scatterPos;
        targetQuat = card.scatterQuat;
        targetScale = card.scatterScale;
        if (mode === 'focus') opacity = 0.35;
      }

      mesh.position.lerp(targetPos, k);
      mesh.quaternion.slerp(targetQuat, k);
      mesh.scale.setScalar(THREE.MathUtils.lerp(mesh.scale.x, targetScale, k));
      mesh.material.opacity = THREE.MathUtils.lerp(mesh.material.opacity, opacity, k);
      mesh.visible = mesh.material.opacity > 0.01;
      const bright = mode === 'focus' && i === this.focusIndex ? 0.95 : 0.7;
      const cur = mesh.material.color.r;
      mesh.material.color.setScalar(THREE.MathUtils.lerp(cur, bright, k));
      mesh.renderOrder = mode === 'focus' && i === this.focusIndex ? 10 : 0;
    });
  }
}
