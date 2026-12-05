// 画圈长树：在 z=0 的竖直平面上转圈。
// 笔尖转过的角度就是"长树的力气"，主程序拿它把树从下往上长到手的高度；
// 圈画多大、画在哪儿都不影响树的形状。笔迹是一条一会儿就消失的金色光尾。
import * as THREE from 'three';
import { TREE, PIXEL_RATIO } from './shapes.js';

const MAX_INK = 6000;   // 环形缓冲，旧的点自然被新的覆盖
const STEP = 0.035;     // 两个笔迹点之间的最小距离
const INK_LIFE = 1.3;   // 笔迹多久消失（秒）
const ANCHOR = 0.4;     // 每隔这么远量一次笔尖方向，太近了手抖会被当成转圈
const MAX_DTURN = 2.2;  // 一下拐太急（来回折返）不算转圈

export class Drawing {
  constructor(root) {
    this.group = new THREE.Group();
    this.group.visible = false;
    root.add(this.group);
    this.down = false;
    this.time = 0;
    this._resetTurn();

    // 笔迹：一串发光的点，按出生时间慢慢淡掉
    this.ink = new Float32Array(MAX_INK * 3);
    this.birth = new Float32Array(MAX_INK).fill(-1e3);
    this.inkHead = 0;
    this.last = null;
    const geo = new THREE.BufferGeometry();
    this.inkAttr = new THREE.BufferAttribute(this.ink, 3).setUsage(THREE.DynamicDrawUsage);
    this.birthAttr = new THREE.BufferAttribute(this.birth, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.inkAttr);
    geo.setAttribute('aBirth', this.birthAttr);
    this.inkPoints = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uPixelRatio: { value: PIXEL_RATIO }, uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aBirth;
          uniform float uPixelRatio;
          uniform float uTime;
          varying float vA;
          void main() {
            vA = clamp(1.0 - (uTime - aBirth) / ${INK_LIFE.toFixed(2)}, 0.0, 1.0);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = (1.0 + 2.4 * vA) * uPixelRatio * (26.0 / -mv.z);
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vA;
          void main() {
            if (vA <= 0.0) discard;
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float c = smoothstep(0.5, 0.0, d);
            gl_FragColor = vec4((vec3(1.0, 0.84, 0.52) * (0.6 + c) + vec3(pow(c, 6.0) * 0.5)) * vA, c * vA);
          }
        `,
      }),
    );
    this.inkPoints.frustumCulled = false;
    this.group.add(this.inkPoints);

    // 辅助线：地面 + 树的轮廓，提示从树底开始、一直转到树顶
    const { BASE_Y, H, R } = TREE;
    const guideMat = new THREE.LineDashedMaterial({ color: 0x9fb8d8, dashSize: 0.25, gapSize: 0.2, transparent: true, opacity: 0.28 });
    const line = (pts) => {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), guideMat);
      l.computeLineDistances();
      return l;
    };
    this.group.add(
      line([[-5.5, BASE_Y], [5.5, BASE_Y]]),
      line([[-R, BASE_Y], [0, BASE_Y + H], [R, BASE_Y]]),
    );
  }

  show(on) {
    this.group.visible = on;
    if (!on) this.penUp();
  }

  reset() {
    this.down = false;
    this.last = null;
    this.birth.fill(-1e3);
    this.birthAttr.needsUpdate = true;
    this._resetTurn();
  }

  penDown(x, y) {
    this.down = true;
    this.last = null;
    this._resetTurn();
    return this.move(x, y);
  }

  penUp() {
    this.down = false;
    this.last = null;
    this._resetTurn();
  }

  /**
   * 笔移动到 (x, y)。
   * 返回这一下转了多少圈的角度（弧度，≥ 0）；没怎么动返回 null。
   */
  move(x, y) {
    if (!this.down) return null;
    if (this.last) {
      const [px, py] = this.last;
      const d = Math.hypot(x - px, y - py);
      if (d < STEP) return null;
      const n = Math.min(40, Math.ceil(d / STEP));
      for (let k = 1; k <= n; k++) this._push(px + ((x - px) * k) / n, py + ((y - py) * k) / n);
    } else {
      this._push(x, y);
    }
    this.last = [x, y];

    // 笔尖方向一直往同一边拐 = 在转圈。顺时针、逆时针都行
    if (!this.anchor) {
      this.anchor = [x, y];
      return 0;
    }
    const dx = x - this.anchor[0];
    const dy = y - this.anchor[1];
    if (Math.hypot(dx, dy) < ANCHOR) return 0;
    const heading = Math.atan2(dy, dx);
    this.anchor = [x, y];
    let turn = 0;
    if (this.heading !== null) {
      let dθ = heading - this.heading;
      while (dθ > Math.PI) dθ -= Math.PI * 2;
      while (dθ < -Math.PI) dθ += Math.PI * 2;
      if (Math.abs(dθ) < MAX_DTURN && Math.sign(dθ) === Math.sign(this.lastDθ)) turn = Math.abs(dθ);
      this.lastDθ = dθ;
    }
    this.heading = heading;
    return turn;
  }

  update(t) {
    this.time = t;
    this.inkPoints.material.uniforms.uTime.value = t;
  }

  _resetTurn() {
    this.anchor = null;
    this.heading = null;
    this.lastDθ = 0;
  }

  _push(x, y) {
    const k = this.inkHead;
    this.ink[k * 3] = x;
    this.ink[k * 3 + 1] = y;
    this.ink[k * 3 + 2] = 0;
    this.birth[k] = this.time;
    this.inkHead = (k + 1) % MAX_INK;
    this.inkAttr.needsUpdate = true;
    this.birthAttr.needsUpdate = true;
  }
}
