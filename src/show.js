// 自动演出：按时间表依次切换形状、展示照片、放烟花。
// 「一键成片」就是从头放一遍演出，同时录下来。
import { daysToChristmas } from './shapes.js';

export function buildShow({ photoCount, hasName, wishCount = 0 }) {
  const steps = [{ mode: 'galaxy', dur: 4.5 }];
  if (daysToChristmas() > 0) steps.push({ mode: 'count', dur: 4.5 });
  steps.push({ mode: 'text', dur: hasName ? 6 : 5 });
  steps.push({ mode: 'symbol', dur: 5, fireworks: 2 });
  steps.push({ mode: 'intro', dur: 7.5 }); // 金色旋风卷出圣诞树（和打开网页时一样，自带烟花）
  const shown = Math.min(photoCount, 6);
  for (let k = 0; k < shown; k++) steps.push({ mode: 'focus', dur: 3.4, photo: k });
  if (wishCount > 0) steps.push({ mode: 'tree', dur: 8, release: true });
  steps.push({ mode: 'tree', dur: 7, fireworks: 5, finale: true });
  return steps;
}

export class Director {
  constructor(apply) {
    this.apply = apply;      // (step) => void
    this.steps = [];
    this.index = -1;
    this.time = 0;
    this.active = false;
    this.loop = true;
    this.onEnd = null;
    this.onFirework = null;
  }

  start(steps, { loop = true, onEnd = null } = {}) {
    this.steps = steps;
    this.loop = loop;
    this.onEnd = onEnd;
    this.active = true;
    this._go(0);
  }

  stop() {
    this.active = false;
    this.onEnd = null;
  }

  get totalDuration() {
    return this.steps.reduce((s, x) => s + x.dur, 0);
  }

  _go(i) {
    this.index = i;
    this.time = 0;
    const step = this.steps[i];
    const n = step.fireworks || 0;
    this.pending = Array.from({ length: n }, (_, k) => step.dur * (0.15 + (0.7 * (k + 0.5)) / n));
    this.apply(step);
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    const step = this.steps[this.index];
    while (this.pending.length && this.time >= this.pending[0]) {
      this.pending.shift();
      this.onFirework?.(step);
    }
    if (this.time >= step.dur) {
      if (this.index + 1 < this.steps.length) this._go(this.index + 1);
      else if (this.loop) this._go(0);
      else {
        this.active = false;
        const cb = this.onEnd;
        this.onEnd = null;
        cb?.();
      }
    }
  }
}
