// 画面上的标题和署名：直接画进 WebGL 画布，这样录出来的视频里也有。
import * as THREE from 'three';

// 圆角矩形遮罩（alphaMap 用绿色通道）
function roundedMask(radius) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(0, 0, 256, 256, 256 * radius);
  g.fill();
  return new THREE.CanvasTexture(cv);
}

export class Hud {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2048;
    this.canvas.height = 520;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false, depthTest: false }),
    );
    this.scene.add(this.mesh);
    this.opacity = 1;
    this.targetOpacity = 1;

    // 摄像头画面：录制时画进画布，位置和屏幕上的摄像头小窗完全重合，
    // 所以屏幕上看起来只有一个小窗，录出来的视频里也有你的画面
    this.camGroup = new THREE.Group();
    this.camGroup.visible = false;
    this.scene.add(this.camGroup);
    const mask = roundedMask(0.08);
    this.camBorder = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xf6d48b, transparent: true, opacity: 0.6, alphaMap: mask, toneMapped: false, depthTest: false }),
    );
    this.camMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ transparent: true, alphaMap: mask, toneMapped: false, depthTest: false, side: THREE.DoubleSide }),
    );
    this.camBorder.renderOrder = 1;
    this.camMesh.renderOrder = 2;
    this.camGroup.add(this.camBorder, this.camMesh);
    this.videoTex = null;
  }

  /** 录制时显示摄像头画面；rect 是屏幕上摄像头小窗里视频的位置（CSS 像素） */
  showCamera(video, rect, viewW, viewH) {
    if (!video || !rect || !rect.width) {
      this.camGroup.visible = false;
      return;
    }
    if (!this.videoTex || this.videoTex.image !== video) {
      this.videoTex?.dispose();
      this.videoTex = new THREE.VideoTexture(video);
      this.videoTex.colorSpace = THREE.SRGBColorSpace;
      this.camMesh.material.map = this.videoTex;
      this.camMesh.material.needsUpdate = true;
    }
    // 和网页里的 object-fit: cover 一样裁切，画面比例不会变形
    const va = (video.videoWidth || 4) / (video.videoHeight || 3);
    const ba = rect.width / rect.height;
    const t = this.videoTex;
    if (va > ba) t.repeat.set(ba / va, 1);
    else t.repeat.set(1, va / ba);
    t.offset.set((1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2);
    const cx = rect.left + rect.width / 2 - viewW / 2;
    const cy = viewH / 2 - (rect.top + rect.height / 2);
    this.camMesh.position.set(cx, cy, 0);
    this.camMesh.scale.set(-rect.width, rect.height, 1); // 负的宽度 = 左右镜像，和屏幕上一致
    this.camBorder.position.set(cx, cy, 0);
    this.camBorder.scale.set(rect.width + 5, rect.height + 5, 1);
    this.camGroup.visible = true;
  }

  setText({ title = 'Merry Christmas', to = '', from = '', family = 'Great Vibes', scale = 1 }) {
    const g = this.canvas.getContext('2d');
    const W = this.canvas.width;
    g.clearRect(0, 0, W, this.canvas.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    // 标题：手写体 + 金色光晕
    let fs = 200 * scale;
    const script = `"${family}", "Snell Roundhand", "Kaiti SC", "STKaiti", cursive`;
    g.font = `400 ${fs}px ${script}`;
    const tw = g.measureText(title).width;
    if (tw > W * 0.92) {
      fs *= (W * 0.92) / tw;
      g.font = `400 ${fs}px ${script}`;
    }
    g.shadowColor = 'rgba(255, 170, 90, 0.55)';
    g.shadowBlur = 50;
    g.fillStyle = '#f6d48b';
    g.fillText(title, W / 2, 190);
    g.shadowBlur = 18;
    g.shadowColor = 'rgba(246, 212, 139, 0.8)';
    g.fillText(title, W / 2, 190);

    // 署名
    const sub = [to && `To ${to}`, from && `From ${from}`].filter(Boolean).join('   ·   ');
    if (sub) {
      g.shadowBlur = 14;
      g.shadowColor = 'rgba(0,0,0,0.6)';
      g.font = `500 62px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
      g.fillStyle = 'rgba(244, 239, 230, 0.86)';
      g.fillText(sub, W / 2, 338);
    }
    this.tex.needsUpdate = true;
  }

  resize(w, h) {
    this.camera.left = -w / 2;
    this.camera.right = w / 2;
    this.camera.top = h / 2;
    this.camera.bottom = -h / 2;
    this.camera.updateProjectionMatrix();
    const pw = Math.min(860, w * (w < h ? 0.9 : 0.74), h * 1.15); // 标题别太大，给下面的圣诞树留出地方
    const ph = (pw * this.canvas.height) / this.canvas.width;
    this.mesh.scale.set(pw, ph, 1);
    // 标题画布上方有一截空白，往上提一点，离树顶星远些
    this.mesh.position.set(0, h / 2 - ph / 2 + ph * 0.1 - Math.max(6, h * 0.012), 0);
  }

  // 文字/爱心模式时把标题调淡，别和粒子字抢
  update(dt) {
    this.opacity += (this.targetOpacity - this.opacity) * (1 - Math.exp(-dt * 3));
    this.mesh.material.opacity = this.opacity;
  }

  render(renderer) {
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }
}
