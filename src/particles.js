// 粒子场：每帧在 CPU 上把每颗粒子往当前形状的目标位置和颜色拉，
// 再叠加"魔法指尖"的推开和点亮效果。1.6 万颗粒子每帧约 1 毫秒。
import * as THREE from 'three';
import { N, PIXEL_RATIO } from './shapes.js';

const vertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aSeed;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uPulse;
  uniform float uFloat;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vec3 p = position + vec3(
      sin(uTime * 0.7 + aSeed * 40.0),
      cos(uTime * 0.6 + aSeed * 30.0),
      sin(uTime * 0.5 + aSeed * 20.0)
    ) * (0.015 + 0.2 * uFloat);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.65 + 0.35 * sin(uTime * (2.0 + aSeed * 3.0) + aSeed * 60.0);
    vTwinkle = tw;
    vColor = aColor;
    gl_PointSize = min(aSize * uPixelRatio * (1.0 + uPulse * 0.55) * (0.8 + 0.4 * tw) * (26.0 / -mv.z), 14.0 * uPixelRatio);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    float glow = pow(core, 2.2);
    vec3 c = vColor * (0.55 + 0.9 * glow) + vec3(1.0) * pow(core, 8.0) * 0.6 * vTwinkle;
    gl_FragColor = vec4(c, core * 0.9);
  }
`;

export class ParticleField {
  constructor(base, start) {
    this.seed = base.seed;
    this.cur = new Float32Array(start.pos);
    this.col = new Float32Array(start.col);
    this.off = new Float32Array(N * 3);   // 被指尖推开的偏移
    this.flash = new Float32Array(N);     // 被指尖点亮的亮度
    this.out = new Float32Array(N * 3);
    this.outCol = new Float32Array(N * 3);
    this.target = start;
    this.rate = new Float32Array(N);
    for (let i = 0; i < N; i++) this.rate[i] = 1.4 + this.seed[i] * 2.6;

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.out, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.outCol, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aColor', this.colAttr);
    geo.setAttribute('aSize', new THREE.BufferAttribute(base.size, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(base.seed, 1));
    this.uniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: PIXEL_RATIO },
      uPulse: { value: 0 },
      uFloat: { value: 0 },
    };
    this.points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.points.frustumCulled = false;
  }

  setTarget(shape) {
    this.target = shape;
  }

  // 直接跳到目标形状（预览截图用）
  snap() {
    this.cur.set(this.target.pos);
    this.col.set(this.target.col);
  }

  /**
   * @param finger  指尖在粒子局部坐标里的位置（没有就传 null）
   * @param scale   目标形状的缩放（爱心心跳用）
   * @param center  缩放中心的 y
   */
  update(dt, { finger = null, scale = 1, centerY = 0.9, rotZ = 0 } = {}) {
    const cz = Math.cos(rotZ);
    const sz = Math.sin(rotZ);
    const { cur, col, off, flash, out, outCol, rate } = this;
    const tp = this.target.pos;
    const tc = this.target.col;
    const decay = Math.exp(-dt * 2.6);
    const fDecay = Math.exp(-dt * 1.8);
    const R = 1.9;
    const R2 = R * R;
    const fx = finger?.x ?? 0;
    const fy = finger?.y ?? 0;
    const fz = finger?.z ?? 0;

    for (let i = 0; i < N; i++) {
      const k = 1 - Math.exp(-dt * rate[i]);
      const i3 = i * 3;
      // 目标形状可以绕中心缩放、在画面内旋转（雪花慢慢转、铃铛左右摆）
      let px = tp[i3];
      let py = tp[i3 + 1] - centerY;
      if (rotZ) {
        const x2 = px * cz - py * sz;
        py = px * sz + py * cz;
        px = x2;
      }
      const tx = px * scale;
      const ty = py * scale + centerY;
      const tz = tp[i3 + 2] * scale;
      cur[i3] += (tx - cur[i3]) * k;
      cur[i3 + 1] += (ty - cur[i3 + 1]) * k;
      cur[i3 + 2] += (tz - cur[i3 + 2]) * k;
      col[i3] += (tc[i3] - col[i3]) * k;
      col[i3 + 1] += (tc[i3 + 1] - col[i3 + 1]) * k;
      col[i3 + 2] += (tc[i3 + 2] - col[i3 + 2]) * k;

      let ox = off[i3] * decay;
      let oy = off[i3 + 1] * decay;
      let oz = off[i3 + 2] * decay;
      let fl = flash[i] * fDecay;

      if (finger) {
        const dx = cur[i3] + ox - fx;
        const dy = cur[i3 + 1] + oy - fy;
        const dz = cur[i3 + 2] + oz - fz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < R2) {
          const d = Math.sqrt(d2) + 1e-4;
          const f = 1 - d / R;
          const push = f * f * 14 * dt;
          ox += (dx / d) * push;
          oy += (dy / d) * push;
          oz += (dz / d) * push;
          if (f > fl) fl = f;
        }
      }
      off[i3] = ox;
      off[i3 + 1] = oy;
      off[i3 + 2] = oz;
      flash[i] = fl;

      out[i3] = cur[i3] + ox;
      out[i3 + 1] = cur[i3 + 1] + oy;
      out[i3 + 2] = cur[i3 + 2] + oz;
      // 被摸到的粒子变亮、偏金白
      const b = fl * 1.4;
      outCol[i3] = col[i3] + b;
      outCol[i3 + 1] = col[i3 + 1] + b * 0.85;
      outCol[i3 + 2] = col[i3 + 2] + b * 0.55;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}

// 飘雪：六角雪花片，一边飘一边转、翻面。离镜头近的大，远的就是小亮点
export function createSnow(count = 1800) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 40;
    pos[i * 3 + 1] = Math.random() * 30;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 30 - 2;
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: PIXEL_RATIO } };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vA;
        varying float vRot;
        varying float vFlip;
        varying float vSize;
        void main() {
          vec3 p = position;
          p.y = mod(p.y - uTime * (0.35 + aSeed * 0.5), 30.0) - 14.0;
          p.x += sin(uTime * 0.5 + aSeed * 20.0) * 0.6;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vA = 0.35 + aSeed * 0.5;
          vRot = uTime * (0.4 + aSeed * 0.8) * (aSeed > 0.5 ? 1.0 : -1.0) + aSeed * 30.0;
          vFlip = cos(uTime * (0.6 + aSeed * 0.9) + aSeed * 17.0);
          // 三成是看得清形状的大雪花，其余是小雪点
          float big = step(0.7, fract(aSeed * 7.13));
          float sz = mix(1.2 + aSeed * 2.0, 5.0 + aSeed * 7.0, big);
          gl_PointSize = min(sz * uPixelRatio * (16.0 / -mv.z), 46.0 * uPixelRatio);
          vSize = gl_PointSize;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vRot;
        varying float vFlip;
        varying float vSize;
        float seg(vec2 p, vec2 a, vec2 b) {
          vec2 pa = p - a, ba = b - a;
          float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
          return length(pa - ba * h);
        }
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          float r0 = length(p);
          if (r0 > 1.0) discard;
          // 太小的雪花画不出形状，就是一个柔和的亮点
          if (vSize < 7.0) {
            gl_FragColor = vec4(vec3(0.85, 0.92, 1.0), smoothstep(1.0, 0.0, r0) * vA);
            return;
          }
          float c = cos(vRot), s = sin(vRot);
          p = mat2(c, -s, s, c) * p;
          p.x /= max(0.18, abs(vFlip)); // 翻面：转到侧面时变成一条细线
          float r = length(p);
          float a = atan(p.y, p.x);
          a = mod(a + 0.5235988, 1.0471976) - 0.5235988; // 折成六分之一，六个角一样
          vec2 q = vec2(cos(a), abs(sin(a))) * r;
          float d = seg(q, vec2(0.0), vec2(0.86, 0.0));
          d = min(d, seg(q, vec2(0.34, 0.0), vec2(0.5, 0.2)));
          d = min(d, seg(q, vec2(0.56, 0.0), vec2(0.68, 0.15)));
          d = min(d, abs(r - 0.16));
          float w = 0.075;
          float line = smoothstep(w, w * 0.25, d);
          float glow = exp(-r * 3.0) * 0.25;
          float alpha = (line + glow) * vA * smoothstep(1.0, 0.85, r0);
          gl_FragColor = vec4(vec3(0.88, 0.94, 1.0), alpha);
        }
      `,
    }),
  );
  points.frustumCulled = false;
  return { points, uniforms };
}
