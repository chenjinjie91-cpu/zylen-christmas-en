// 手势识别：MediaPipe HandLandmarker 找出手上 21 个点，再按手指伸展程度判断手势。
// 模型和 wasm 都在本地，不依赖外网。
import { FilesetResolver, HandLandmarker } from '../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs';

const WASM_DIR = new URL('../node_modules/@mediapipe/tasks-vision/wasm', import.meta.url).href;
const MODEL = new URL('../models/hand_landmarker.task', import.meta.url).href;
// 单文件版（npm run build:html）：模型和 wasm 已经塞进网页里，用 __EMBED__.url() 取出来
const EMBED = globalThis.__EMBED__;

const TIPS = [8, 12, 16, 20];
const HISTORY = 7;       // 最近几帧投票，防抖
const NEED_VOTES = 5;

const LINKS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

export const GESTURE_TEXT = {
  none: '🤚 Hand detected',
  fist: '✊ Fist · Tree',
  open: '🖐 Open · Galaxy',
  pinch: '🤏 Pinch · Grab a photo',
  victory: '✌️ Peace · Your message',
  thumb: '👍 Thumbs up · Christmas shape',
  point: '☝️ Magic finger · Touch the sparkles',
  pray: '🙏 Prayer hands · Release wishes',
};

// 下载文件并报告已经下载了多少字节
async function download(url, onBytes) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Download failed ${r.status}`);
  const reader = r.body.getReader();
  const parts = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes(value.length);
  }
  return new Blob(parts, { type: 'application/wasm' });
}
const TOTAL_BYTES = 17321229; // 手势模型 + wasm 解压后的大小，用来算百分比

export class GestureTracker {
  constructor(video, overlay) {
    this.video = video;
    this.overlay = overlay;
    this.ctx = overlay.getContext('2d');
    this.landmarker = null;
    this.stream = null;
    this.lastVideoTime = -1;
    this.history = [];
    this.stable = null;          // 稳定后的手势
    this.hands = [];             // 每只手 { label, cx, cy, tipX, tipY }
    this.present = false;
    this.track = [];             // 主手掌心轨迹，用来识别"向上挥"
    this.swipe = null;           // { cx } 检测到向上挥时设置，主循环读完清掉
    this.lastSwipe = 0;
    this.pray = false;           // 检测到合十时设为 true，主循环读完清掉
    this.prayScore = 0;          // 合十累计保持的秒数
    this.lastPray = 0;
    this.lastTwo = null;         // 最近一次同时看到两只手 { t, gap }
    this.lastFrame = 0;
  }

  async start(onProgress = () => {}) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    this.overlay.width = this.video.videoWidth || 640;
    this.overlay.height = this.video.videoHeight || 480;

    if (!this.landmarker) {
      const fileset = await FilesetResolver.forVisionTasks(WASM_DIR);
      let modelUrl = MODEL;
      if (EMBED) {
        fileset.wasmLoaderPath = await EMBED.url('vision_wasm_internal.js');
        fileset.wasmBinaryPath = await EMBED.url('vision_wasm_internal.wasm');
        modelUrl = await EMBED.url('hand_landmarker.task');
      }
      let got = 0;
      const add = (n) => onProgress(Math.min(0.99, (got += n) / TOTAL_BYTES));
      const [model, wasm] = await Promise.all([download(modelUrl, add), download(fileset.wasmBinaryPath, add)]);
      const modelBuffer = new Uint8Array(await model.arrayBuffer());
      fileset.wasmBinaryPath = URL.createObjectURL(wasm);
      const opts = (delegate) => ({
        baseOptions: { modelAssetBuffer: modelBuffer.slice(), delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,   // 两只手叠在一起时置信度会降低，放宽一点
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      try {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, opts('GPU'));
      } catch {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, opts('CPU'));
      }
      URL.revokeObjectURL(fileset.wasmBinaryPath);
    }
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.hands = [];
    this.present = false;
    this.history = [];
    this.track = [];
    this.stable = null;
    this.ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }

  get running() {
    return !!this.stream && !!this.landmarker;
  }

  // 每帧调用；视频没出新帧就直接返回 false
  update(now) {
    if (!this.running || this.video.readyState < 2) return false;
    if (this.video.currentTime === this.lastVideoTime) return false;
    this.lastVideoTime = this.video.currentTime;

    const res = this.landmarker.detectForVideo(this.video, now);
    const aspect = (this.video.videoWidth || 4) / (this.video.videoHeight || 3);
    this.hands = (res.landmarks || []).map((lm) => classify(lm, aspect));
    this.present = this.hands.length > 0;

    const main = this.hands[0];
    const label = main?.label ?? 'away';
    this.history.push(label);
    if (this.history.length > HISTORY) this.history.shift();
    const counts = {};
    for (const l of this.history) counts[l] = (counts[l] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= NEED_VOTES) this.stable = top[0];

    // 向上挥：张开的手 0.3 秒内往上移动超过画面高度的 22%
    if (main && (main.label === 'open' || main.label === 'none')) {
      this.track.push({ t: now, cx: main.cx, cy: main.cy });
      while (this.track.length && now - this.track[0].t > 300) this.track.shift();
      const first = this.track[0];
      if (first && first.cy - main.cy > 0.22 && now - this.lastSwipe > 900) {
        this.swipe = { cx: main.cx };
        this.lastSwipe = now;
        this.track = [];
      }
    } else {
      this.track = [];
    }

    // 合十：累计保持 0.45 秒触发；偶尔掉一两帧只扣一点分，不清零
    const dt = this.lastFrame ? Math.min(0.1, (now - this.lastFrame) / 1000) : 0;
    this.lastFrame = now;
    if (isPraying(res.landmarks || [], this.hands, aspect, this, now)) this.prayScore += dt;
    else this.prayScore = Math.max(0, this.prayScore - dt * 1.5);
    if (this.prayScore >= PRAY_HOLD && now - this.lastPray > 5000) {
      this.pray = true;
      this.lastPray = now;
      this.prayScore = 0;
    }

    this._draw(res.landmarks || []);
    return true;
  }

  get prayProgress() {
    return Math.min(1, this.prayScore / PRAY_HOLD);
  }

  // 刚刚看到过两只手（用来避免合十时单手手势误触发）
  recentlyTwoHands(now) {
    return !!this.lastTwo && now - this.lastTwo.t < 900;
  }

  _draw(all) {
    const { ctx } = this;
    const w = this.overlay.width;
    const h = this.overlay.height;
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 3;
    for (const lm of all) {
      ctx.strokeStyle = 'rgba(246, 212, 139, 0.85)';
      ctx.beginPath();
      for (const [a, b] of LINKS) {
        ctx.moveTo(lm[a].x * w, lm[a].y * h);
        ctx.lineTo(lm[b].x * w, lm[b].y * h);
      }
      ctx.stroke();
      ctx.fillStyle = '#ff6b6b';
      for (const p of lm) {
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

const PRAY_HOLD = 0.45;

/**
 * 这一帧像不像双手合十。合十时两只手掌贴在一起，模型经常只认出一只，所以分三种情况：
 * 1. 认出两只手：掌心、食指尖或中指尖靠得很近
 * 2. 只认出一只手，但不到一秒前还看到两只手在靠近（两只手合在一起了）
 * 3. 只认出一只手，它是侧着竖起来的（从正面看合十就是这样）
 */
export function isPraying(lms, hands, aspect, memo, now) {
  const d = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  if (lms.length >= 2) {
    const [a, b] = lms;
    const ca = { x: (a[0].x + a[9].x) / 2, y: (a[0].y + a[9].y) / 2 };
    const cb = { x: (b[0].x + b[9].x) / 2, y: (b[0].y + b[9].y) / 2 };
    const palmSize = (d(a[0], a[9]) + d(b[0], b[9])) / 2 || 1e-3;
    const gapPalm = d(ca, cb) / palmSize;
    const gapTip = Math.min(d(a[8], b[8]), d(a[12], b[12])) / palmSize;
    if (memo) memo.lastTwo = { t: now, gap: Math.min(gapPalm, gapTip) };
    const noFist = hands.every((h) => h.label !== 'fist');
    return noFist && (gapPalm < 1.1 || gapTip < 0.55);
  }
  if (lms.length === 1) {
    if (memo?.lastTwo && now - memo.lastTwo.t < 900 && memo.lastTwo.gap < 1.6) return true;
    const lm = lms[0];
    const palm = d(lm[0], lm[9]) || 1e-3;
    const width = d(lm[5], lm[17]) / palm;      // 正对镜头约 0.7，侧着时很窄
    const midExt = d(lm[0], lm[12]) / palm;
    const upright = lm[12].y < lm[0].y - 1.2 * palm; // 指尖朝上
    return width < 0.4 && midExt > 1.5 && upright;
  }
  return false;
}

export function classify(lm, aspect) {
  const d = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const palm = d(lm[0], lm[9]) || 1e-3;
  const [iE, mE, rE, pE] = TIPS.map((i) => d(lm[0], lm[i]) / palm);
  const avgExt = (iE + mE + rE + pE) / 4;
  const others = (mE + rE + pE) / 3;
  const pinch = d(lm[4], lm[8]) / palm;
  const curled = (e) => e < 1.35;
  const straight = (e) => e > 1.6;
  // 大拇指翘起：指尖离掌心远，并且在食指根部上方
  const thumbOut = d(lm[4], lm[9]) / palm > 0.95 && lm[4].y < lm[5].y - 0.25 * palm;

  let label = 'none';
  if (pinch < 0.32 && others > 1.25) label = 'pinch';
  else if (straight(iE) && straight(mE) && curled(rE) && curled(pE)) label = 'victory';
  else if (straight(iE) && curled(mE) && curled(rE) && curled(pE)) label = 'point';
  else if (curled(iE) && curled(mE) && curled(rE) && curled(pE) && thumbOut) label = 'thumb';
  else if (avgExt < 1.3) label = 'fist';
  else if (avgExt > 1.7) label = 'open';

  // 画面是镜像显示的，所以 x 取反
  return {
    label,
    cx: 1 - (lm[0].x + lm[9].x) / 2,
    cy: (lm[0].y + lm[9].y) / 2,
    tipX: 1 - lm[8].x,
    tipY: lm[8].y,
  };
}
