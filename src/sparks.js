// 火花：指尖拖出的光尾 + 烟花。共用一个粒子池，放在世界坐标里（不跟树转）。
import * as THREE from 'three';
import { PIXEL_RATIO } from './shapes.js';

const PALETTES = [
  [0xffd27a, 0xfff3d6],
  [0xff4d6d, 0xffd1dc],
  [0x52d68a, 0xeaffd8],
  [0x7aa8ff, 0xe0ecff],
  [0xb48cff, 0xffd1f5],
  [0xff9f43, 0xffe6a8],
];

export class Sparks {
  constructor(max = 9000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    this.colOut = new Float32Array(max * 3);
    this.sizeBase = new Float32Array(max);
    this.sizeOut = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.flicker = new Uint8Array(max);
    this.next = 0;
    this.rockets = [];
    this.onBurst = () => {};
    this.onLaunch = () => {};

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.colOut, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.sizeOut, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aColor', this.colAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    this.uniforms = { uPixelRatio: { value: PIXEL_RATIO } };
    this.points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec3 aColor;
          attribute float aSize;
          uniform float uPixelRatio;
          varying vec3 vColor;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            vColor = aColor;
            // 没在用的火花挪到画面外：大小为 0 的点在有些显卡上仍会画一个像素，几千个叠在中心就成了一团白光
            if (aSize <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = min(aSize * uPixelRatio * (30.0 / -mv.z), 22.0 * uPixelRatio);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vColor;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float core = smoothstep(0.5, 0.0, d);
            gl_FragColor = vec4(vColor * (0.5 + core * 1.2) + vec3(pow(core, 6.0) * 0.5), core);
          }
        `,
      }),
    );
    this.points.frustumCulled = false;
  }

  emit(x, y, z, vx, vy, vz, hex, size, life, grav = 0, drag = 0.5, flicker = false) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    const c = new THREE.Color(hex);
    this.base[i3] = c.r; this.base[i3 + 1] = c.g; this.base[i3 + 2] = c.b;
    this.sizeBase[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.flicker[i] = flicker ? 1 : 0;
  }

  // 指尖光尾
  trail(p, dt, strength = 1) {
    const n = Math.ceil(150 * dt * strength) + 1;
    for (let k = 0; k < n; k++) {
      const hex = Math.random() < 0.6 ? 0xffe3a3 : [0xffffff, 0xff9fb8, 0x9fd8ff, 0xb8ffcf][(Math.random() * 4) | 0];
      this.emit(
        p.x + (Math.random() - 0.5) * 0.1, p.y + (Math.random() - 0.5) * 0.1, p.z + (Math.random() - 0.5) * 0.1,
        (Math.random() - 0.5) * 0.7, (Math.random() - 0.3) * 0.7, (Math.random() - 0.5) * 0.7,
        hex, 1.6 + Math.random() * 2.2, 0.6 + Math.random() * 0.8, -0.8, 1.2, Math.random() < 0.3,
      );
    }
  }

  // 发射一支烟花：从下面升起，到高处炸开
  launch(x = (Math.random() - 0.5) * 12, opts = {}) {
    const z = opts.z ?? (Math.random() - 0.5) * 4 - 1;
    const topY = opts.topY ?? 3 + Math.random() * 3.5;
    this.rockets.push({
      p: new THREE.Vector3(x, -7, z),
      v: new THREE.Vector3((Math.random() - 0.5) * 0.8, 11 + Math.random() * 2, 0),
      topY,
      palette: opts.palette ?? PALETTES[(Math.random() * PALETTES.length) | 0],
      kind: opts.kind ?? (Math.random() < 0.22 ? 'heart' : Math.random() < 0.3 ? 'ring' : 'peony'),
    });
    this.onLaunch(x);
  }

  burst(p, palette, kind) {
    const n = kind === 'heart' ? 320 : 260;
    const speed = 6.5 + Math.random() * 2;
    // 环形烟花的平面朝向随机
    const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const u = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 1, 0)).normalize();
    const w = new THREE.Vector3().crossVectors(axis, u);
    for (let k = 0; k < n; k++) {
      let dx;
      let dy;
      let dz;
      if (kind === 'heart') {
        const t = (k / n) * Math.PI * 2;
        dx = (16 * Math.pow(Math.sin(t), 3)) / 16;
        dy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
        dz = (Math.random() - 0.5) * 0.08;
      } else if (kind === 'ring') {
        const t = (k / n) * Math.PI * 2;
        dx = u.x * Math.cos(t) + w.x * Math.sin(t);
        dy = u.y * Math.cos(t) + w.y * Math.sin(t);
        dz = u.z * Math.cos(t) + w.z * Math.sin(t);
      } else {
        const zz = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const s = Math.sqrt(1 - zz * zz);
        dx = s * Math.cos(a);
        dy = zz;
        dz = s * Math.sin(a);
      }
      const sp = speed * (kind === 'peony' ? 0.75 + Math.random() * 0.3 : 0.97 + Math.random() * 0.06);
      const hex = palette[Math.random() < 0.7 ? 0 : 1];
      this.emit(p.x, p.y, p.z, dx * sp, dy * sp, dz * sp, hex, 2.4 + Math.random() * 1.8, 1.8 + Math.random() * 1.0,
        kind === 'heart' ? -0.6 : -2.2, kind === 'heart' ? 1.9 : 1.15, Math.random() < 0.35);
    }
    // 中心一团白闪
    for (let k = 0; k < 30; k++) {
      this.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0xffffff, 4, 0.25, 0, 3);
    }
    this.onBurst(p);
  }

  update(dt, t) {
    // 火箭
    for (let r = this.rockets.length - 1; r >= 0; r--) {
      const rk = this.rockets[r];
      rk.v.y -= 6 * dt;
      rk.p.addScaledVector(rk.v, dt);
      for (let k = 0; k < 3; k++) {
        this.emit(rk.p.x, rk.p.y, rk.p.z, (Math.random() - 0.5) * 0.4, -1 - Math.random(), (Math.random() - 0.5) * 0.4,
          0xffd9a0, 1.4, 0.5 + Math.random() * 0.3, -0.5, 1);
      }
      if (rk.p.y >= rk.topY || rk.v.y <= 1.5) {
        this.burst(rk.p.clone(), rk.palette, rk.kind);
        this.rockets.splice(r, 1);
      }
    }
    // 粒子
    const { pos, vel, base, colOut, sizeBase, sizeOut, life, maxLife, grav, drag, flicker } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) {
        sizeOut[i] = 0;
        continue;
      }
      life[i] -= dt;
      const i3 = i * 3;
      const dk = Math.exp(-dt * drag[i]);
      vel[i3] *= dk;
      vel[i3 + 1] = vel[i3 + 1] * dk + grav[i] * dt;
      vel[i3 + 2] *= dk;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
      const a = Math.max(0, life[i] / maxLife[i]);
      const fl = flicker[i] ? 0.45 + 0.55 * (Math.sin(t * 40 + i) > 0 ? 1 : 0.2) : 1;
      const f = a * fl;
      colOut[i3] = base[i3] * f;
      colOut[i3 + 1] = base[i3 + 1] * f;
      colOut[i3 + 2] = base[i3 + 2] * f;
      sizeOut[i] = sizeBase[i] * (0.4 + 0.6 * a);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }
}
