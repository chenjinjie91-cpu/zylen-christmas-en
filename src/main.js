import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { N, TREE, MOBILE, PIXEL_RATIO, radiusAt, makeTree, makeGalaxy, makeText, countdownLines, dimmed, setScriptFont, SYMBOLS } from './shapes.js';
import { ParticleField, createSnow } from './particles.js';
import { Sparks } from './sparks.js';
import { PhotoGallery, setCaptionFont } from './photos.js';
import { GestureTracker, GESTURE_TEXT } from './gestures.js';
import { Music } from './music.js';
import { Hud } from './hud.js';
import { Recorder, saveBlob } from './recorder.js';
import { Director, buildShow } from './show.js';
import { Wishes } from './wishes.js';
import { Drawing } from './drawing.js';
import { FONTS, loadFonts } from './fonts.js';
import { setupLighting, TreeProps, TreeDecor } from './decor.js';
import { Opening } from './opening.js';
import { Santa } from './santa.js';
import { Paywall, currentCode } from './paywall.js';
import { sessionMedia } from './session-media.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// ?debug：用固定的步长跑动画，并且能停在开场的某一秒（截图对比用）
const DEBUG_CLOCK = params.has('debug');

// ---------- 场景 ----------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(PIXEL_RATIO);
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03060b);
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
const LOOK = new THREE.Vector3(0, 1.0, 0); // 镜头看向的点（圣诞树状态会稍微低一点）

const root = new THREE.Group(); // 粒子和照片一起转
scene.add(root);

const tree = makeTree();
const defaultTree = tree;
const shapes = { tree, galaxy: makeGalaxy(), symbol: null, count: null, text: null, wish: null, drawbg: null, draw: null };
shapes.drawbg = dimmed(shapes.galaxy); // 画树时的背景
const field = new ParticleField(tree, shapes.galaxy); // 开场先是一片星河
root.add(field.points);
const snow = createSnow();
scene.add(snow.points);
const sparks = new Sparks();
scene.add(sparks.points);
const gallery = new PhotoGallery(root, renderer);
const wishes = new Wishes(root);
const drawing = new Drawing(root);
setupLighting(scene, renderer);
const treeProps = new TreeProps(root); // 树下的礼物堆和雪人
const fitProps = () => (camera.aspect < 0.8 ? treeProps.setSnowman(3.8, 0.9) : treeProps.setSnowman(5.4, 1.3));
fitProps();
const treeDecor = new TreeDecor(root);  // 挂在树上的实体装饰
treeDecor.set(['baubles']);
const opening = new Opening({ root, tree: defaultTree, bg: shapes.drawbg, sparks, sfx: (...a) => music.sfx(...a) }); // 开场金色旋风

const santa = new Santa(scene, sparks, (...a) => music.sfx(...a)); // 隐藏彩蛋

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.05, 0.55, 0.8);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const hud = new Hud();
hud.resize(window.innerWidth, window.innerHeight);

// ---------- 网上版 ----------
// 发布到 GitHub Pages 后没有 server.js：内容（定制、照片、音乐、愿望）都来自 site.json。
// 打开的人能看、能玩、能许愿（他许的愿只存在他自己的浏览器里），但改不了你的内容。
let SITE = null;
const VISITOR_WISHES = 'xmas-visitor-wishes';
// 网上版：打开的人做的东西（名字、愿望、解锁）只记在这一个网页标签里，关掉就清空。
// 同一台手机换个人重新打开，看到的也是一棵全新的树。（你自己电脑上的本地版照常长期保存）
const keep = () => (SITE ? sessionStorage : localStorage);
function forgetOldVisitorData() {
  // 以前的版本把这些存在手机里不会清空，这里删掉
  for (const k of ['xmas-config', VISITOR_WISHES, 'xmas-unlock', 'xmas-unlock-qr', 'xmas-pending-order']) localStorage.removeItem(k);
  // 恢复码存的内容，30 天没用就删掉
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('xmas-r-')) continue;
    try {
      if (Date.now() - JSON.parse(localStorage.getItem(k)).t > 30 * 864e5) localStorage.removeItem(k);
    } catch {
      localStorage.removeItem(k);
    }
  }
}
// 付过款的人：把名字和愿望按恢复码存一份。只有输入恢复码才会读出来，别人打开看不到
function saveRecord() {
  const code = SITE?.payQr && currentCode();
  if (!code) return;
  const mine = wishList.filter((w) => String(w.id).startsWith('local-'));
  localStorage.setItem(`xmas-r-${code}`, JSON.stringify({ config, wishes: mine, t: Date.now() }));
}
function readRecord() {
  try {
    return JSON.parse(localStorage.getItem(`xmas-r-${currentCode()}`) || 'null');
  } catch {
    return null;
  }
}
async function loadSite() {
  // 打包脚本会在网上版的 index.html 里加 <meta name="gift-site">，本地用 server.js 打开时没有
  if (window.__SITE__) SITE = window.__SITE__; // 单文件版：内容直接写在网页里
  else if (document.querySelector('meta[name="gift-site"]')) {
    try {
      const r = await fetch('site.json', { cache: 'no-store' });
      if (r.ok) SITE = await r.json();
    } catch {}
  }
  // 收费版：网址带 ?g=编号 时，打开的是别人做好送你的那棵树
  const giftId = SITE?.cloud && !SITE.payQr && params.get('g');
  if (giftId) {
    try {
      const r = await fetch(`api/gift?id=${encodeURIComponent(giftId)}`, { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const g = await r.json();
      SITE = { ...SITE, config: { ...SITE.config, ...g.config }, media: g.media, viewing: giftId, shareUrl: location.href };
    } catch {
      setTimeout(() => toast('This gift link no longer works. Here is the default tree.', 5000), 1500);
    }
  }
  if (SITE) forgetOldVisitorData();
  document.body.classList.toggle('gift', !!SITE);
  document.body.classList.toggle('cloud', !!SITE?.cloud);
  document.body.classList.toggle('gift-view', !!SITE?.viewing);
  document.body.classList.toggle('qrpay', !!SITE?.payQr); // 收款码模式：没有服务器，不能生成专属链接
  if (SITE?.title) document.title = SITE.title;
  if (SITE?.config?.to) $('start-title').textContent = `A Christmas gift for ${SITE.config.to}`;
  else if (SITE?.viewing) $('start-title').textContent = 'Someone sent you a Christmas tree';
  else if (SITE) $('start-title').textContent = 'A Christmas gift that comes alive';
}

// ---------- 收费版：付款解锁 ----------
// 免费：看树、换画面、手势、烟花、彩蛋。付费解锁：照片、祝福、音乐、许愿和放飞愿望、录视频、专属链接。
// 只有 npm run build:cloud 打包、放在 cloud/server.mjs 上的版本才收费；本地版和 GitHub 版不受影响。
const paywall = new Paywall({ toast: (m, ms) => toast(m, ms), onUnlock: () => onUnlocked() });
const canEdit = () => !SITE || (!!SITE.cloud && !SITE.viewing && paywall.unlocked);
// 要用付费功能时调用：没解锁就弹出付款窗口，返回 true 表示「先别继续」
function needPay() {
  if (!SITE?.cloud || canEdit()) return false;
  paywall.open();
  return true;
}
async function onUnlocked() {
  if (SITE?.viewing) {
    // 在看别人的礼物时付的款：回到首页做自己的
    location.href = location.pathname;
    return;
  }
  if (SITE?.payQr) return onQrUnlocked();
  await loadOwnGift();
  await restoreSessionMedia();
  await refreshMedia();
  applyConfig();
  toast(SITE?.payQr ? '🎉 Thank you! Unlocked: tap “Customize” to add their name, tap a photo card to use your photos, then “Make video” to record it' : '🎉 Unlocked! Tap “Customize” to add their name, and tap a photo card on the tree to use your photos', 6000);
}
// 收款码版：刚付完款 → 给恢复码；输入恢复码 → 找回名字、愿望、照片
async function onQrUnlocked() {
  if (paywall.restored) {
    paywall.restored = false;
    const rec = readRecord();
    if (rec) {
      config = { ...config, ...rec.config };
      keep().setItem('xmas-config', JSON.stringify(config));
      keep().setItem(VISITOR_WISHES, JSON.stringify(rec.wishes || []));
      loadWishes();
    }
    await restoreSessionMedia();
    await refreshMedia();
    applyConfig();
    toast(rec ? '🎉 Restored. Pick up where you left off' : '🎉 Unlocked. Your earlier content is not on this device (a different phone, computer or browser), so add your photos again', 6000);
    saveRecord();
    return;
  }
  saveRecord();
  await restoreSessionMedia();
  await refreshMedia();
  applyConfig();
  showCode();
}
function showCode() {
  $('code-show').textContent = currentCode();
  $('code-dialog').showModal();
}
$('btn-code').onclick = () => {
  closeMore();
  showCode();
};
$('code-dialog').addEventListener('close', () => {
  if (paywall.justPaid) {
    paywall.justPaid = false;
    toast('Tap “Customize” to add their name, tap a photo card to use your photos, then “Make video” to record it', 6000);
  }
});

// 付过款并生成过链接的人，再打开时接着改自己那棵树
async function loadOwnGift() {
  if (!paywall.giftId) return;
  try {
    const g = await (await fetch(`api/gift?id=${paywall.giftId}`, { cache: 'no-store' })).json();
    if (g?.media) {
      SITE.ownMedia = g.media;
      Object.assign(config, g.config);
      SITE.shareUrl = `${location.origin}${location.pathname}?g=${paywall.giftId}`;
    }
  } catch {}
}

// ---------- 定制内容 ----------
const DEFAULT_CFG = { title: 'Merry Christmas', to: '', message: 'Merry Christmas', from: '', font: 'pinyon', symbol: 'combo' };
let config = { ...DEFAULT_CFG };

function textLines() {
  const msg = config.message || DEFAULT_CFG.message;
  if (config.to) return [config.to, msg];
  // 没写名字时，长的英文分成两行，字能更大
  if (!/[\u2e80-\u9fff]/.test(msg) && msg.includes(' ') && msg.length > 10) {
    const k = msg.indexOf(' ');
    return [msg.slice(0, k), msg.slice(k + 1)];
  }
  return [msg];
}
function currentFont() {
  return FONTS[config.font] || FONTS[DEFAULT_CFG.font];
}
function currentSymbol() {
  return SYMBOLS[config.symbol] || SYMBOLS[DEFAULT_CFG.symbol];
}
// 👍 的造型：默认是定制里选的那个，在造型状态下再点赞一次就换下一个
let symbolCache = {};
let symbolKey = 'combo';
function showSymbol(key) {
  symbolKey = key;
  symbolCache[key] ??= SYMBOLS[key].make();
  shapes.symbol = symbolCache[key];
  GESTURE_TEXT.thumb = `👍 Thumbs up · ${SYMBOLS[key].name} (again for the next one)`;
  if (state.mode === 'symbol') field.setTarget(shapes.symbol);
}
function nextSymbol() {
  const keys = Object.keys(SYMBOLS);
  showSymbol(keys[(keys.indexOf(symbolKey) + 1) % keys.length]);
  music.sfx('chime');
}
function enterSymbol(fromUser = true) {
  if (state.mode === 'symbol') {
    if (fromUser) nextSymbol();
    return;
  }
  // 从别的形状进来时，先回到定制里选的那个
  const key = config.symbol in SYMBOLS ? config.symbol : DEFAULT_CFG.symbol;
  if (key !== symbolKey) showSymbol(key);
  setMode('symbol', { fromUser });
}

function applyConfig() {
  const font = currentFont();
  setScriptFont(font.family, font.scale);
  setCaptionFont(font.family);
  shapes.text = makeText(textLines());
  shapes.count = makeText(countdownLines());
  const sym = currentSymbol();
  symbolCache = {};
  showSymbol(config.symbol in SYMBOLS ? config.symbol : DEFAULT_CFG.symbol);
  $('help-thumb').textContent = `Turns into ${sym.emoji} ${sym.name}, again for the next one`;
  hud.setText({ title: config.title || DEFAULT_CFG.title, to: config.to, from: config.from, family: font.family, scale: font.scale });
  if (['text', 'count', 'symbol'].includes(state.mode)) field.setTarget(shapes[state.mode]);
}
async function loadConfig() {
  if (SITE) {
    Object.assign(config, SITE.config || {});
    if (canEdit()) {
      await loadOwnGift();
      try { Object.assign(config, JSON.parse(keep().getItem('xmas-config') || '{}')); } catch {}
    }
  } else {
    try {
      const r = await fetch('api/config', { cache: 'no-store' });
      if (r.ok) Object.assign(config, await r.json());
    } catch {
      try { Object.assign(config, JSON.parse(localStorage.getItem('xmas-config') || '{}')); } catch {}
    }
  }
  for (const k of Object.keys(DEFAULT_CFG)) if (!config[k] && k !== 'to' && k !== 'from') config[k] = DEFAULT_CFG[k];
  applyConfig();
}
async function saveConfig(next) {
  const fontChanged = next.font && next.font !== config.font;
  config = { ...config, ...next };
  if (fontChanged) setTimeout(refreshMedia, 0); // 照片卡片上的字也换字体
  keep().setItem('xmas-config', JSON.stringify(config));
  saveRecord();
  if (SITE) return applyConfig();
  try {
    await fetch('api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
  } catch {}
  applyConfig();
}

// ---------- 状态 ----------
const FRONT_MODES = new Set(['text', 'symbol', 'count', 'wish', 'draw', 'intro']); // 这些形状要正对镜头
const state = {
  mode: 'galaxy',
  dist: 24, distTarget: 21,
  height: 1.2, heightTarget: 1.2,
  spin: 0.12, spinTarget: 0.18,
  float: 1,
  dragging: false, dragMoved: 0, lastX: 0, lastY: 0,
  mouseWand: 0, mouseNdc: new THREE.Vector2(),
  filming: false,
};

function setMode(mode, { fromUser = true } = {}) {
  if (fromUser && director.active) {
    if (state.filming) return; // 成片录制中，不让手势打断剧本
    director.stop();
    updateShowButton();
  }
  if (mode === state.mode && mode !== 'focus') return;
  if (state.mode === 'draw' && mode !== 'draw') exitDrawUI();
  if (mode !== 'intro') opening.cancel(); // 开场时被手势打断，就直接变过去
  state.mode = mode;
  const target = mode === 'focus' ? shapes.galaxy
    : mode === 'draw' ? shapes.draw || shapes.drawbg
    : mode === 'intro' ? opening.shape
    : shapes[mode];
  if (target) field.setTarget(target);
  hud.targetOpacity = FRONT_MODES.has(mode) ? 0 : 1;
  music.sfx('chime');
}

// ---------- 自动演出 / 一键成片 ----------
const director = new Director((step) => {
  if (step.mode === 'focus') {
    const list = gallery.focusable();
    gallery.focusIndex = list[step.photo % Math.max(1, list.length)] ?? -1;
  }
  if (step.mode === 'symbol') enterSymbol(false);
  else if (step.mode === 'intro') startOpening();
  else setMode(step.mode, { fromUser: false });
  if (step.release) wishes.release(step.dur + 1.5);
});
director.onFirework = (step) => {
  sparks.launch();
  if (step.finale) setTimeout(() => sparks.launch(undefined, {}), 220);
};
function showSteps() {
  return buildShow({ photoCount: gallery.focusable().length, hasName: !!config.to, wishCount: wishes.count });
}
function updateShowButton() {
  $('btn-show').classList.toggle('on', director.active && !state.filming);
  $('btn-show').textContent = director.active && !state.filming ? '⏸ Show' : '▶ Show';
}
function toggleShow() {
  if (state.filming) return;
  if (director.active) director.stop();
  else {
    director.start(showSteps(), { loop: true });
    toast('Auto show started. Press again to stop');
  }
  updateShowButton();
}

const recorder = new Recorder(canvas);
async function startRecording() {
  await music.ctx?.resume();
  if (!music.ctx) music.init();
  try {
    recorder.start(music.streamDest.stream);
  } catch (e) {
    toast(e.message, 4000);
    return false;
  }
  $('btn-rec').classList.add('rec-on');
  $('btn-rec').textContent = '■ Stop';
  $('rec-badge').classList.remove('hidden');
  return true;
}
async function stopRecording() {
  if (!recorder.recording) return;
  const blob = await recorder.stop();
  $('btn-rec').classList.remove('rec-on');
  $('btn-rec').textContent = '● Record';
  $('rec-badge').classList.add('hidden');
  if (state.filming) {
    state.filming = false;
    director.stop();
    updateShowButton();
    $('btn-film').textContent = '🎬 Make video';
  }
  if (blob && blob.size) {
    saveBlob(blob, config.to ? `Christmas gift for ${config.to}` : 'Christmas gift');
    toast(`Video saved to your Downloads folder (${(blob.size / 1048576).toFixed(1)} MB)`, 5000);
  }
}
async function toggleRecording() {
  if (recorder.recording) return stopRecording();
  if (needPay()) return;
  if (await startRecording()) toast(tracker.stream ? 'Recording (the camera view is included). Press again to stop' : 'Recording. Press again to stop');
}
async function film() {
  if (state.filming) return stopRecording();
  if (needPay()) return;
  if (recorder.recording) await stopRecording();
  director.stop();
  state.filming = true;
  $('btn-film').textContent = '■ Stop video';
  $('help').classList.add('hidden');
  music.play(); // 音乐从头开始
  if (!(await startRecording())) {
    state.filming = false;
    $('btn-film').textContent = '🎬 Make video';
    return;
  }
  const steps = showSteps();
  director.start(steps, { loop: false, onEnd: () => setTimeout(stopRecording, 1200) });
  updateShowButton();
  toast(`Recording, about ${Math.round(director.totalDuration)} seconds. It saves automatically when done`, 4000);
}
$('btn-show').onclick = toggleShow;
$('btn-rec').onclick = toggleRecording;
$('btn-film').onclick = film;

// ---------- 魔法指尖 ----------
const ray = new THREE.Raycaster();
const wandPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.2); // 树前面一点的竖直平面
const wandWorld = new THREE.Vector3();
let wandActive = false;
function wandFromNdc(ndc) {
  ray.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(wandPlane, hit)) return false;
  if (!wandActive) wandWorld.copy(hit);
  else wandWorld.lerp(hit, 0.55);
  return true;
}

// ---------- 鼠标 / 键盘 ----------
function ndcOf(e) {
  return new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
}
// 触屏：一根手指转树，两根手指缩放，双击放烟花
const touches = new Map();
let pinch = null;
let lastTap = { t: 0, x: 0, y: 0 };
let lastTouchAt = 0;
const pinchGap = () => {
  const [a, b] = [...touches.values()];
  return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
};
function fireworkAt(e) {
  ray.setFromCamera(ndcOf(e), camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(wandPlane, hit)) return;
  sparks.launch(THREE.MathUtils.clamp(hit.x, -9, 9), { topY: THREE.MathUtils.clamp(hit.y, 0, 7) });
}
function endTouch(e) {
  touches.delete(e.pointerId);
  if (pinch && touches.size === 0) pinch = null;
}
canvas.addEventListener('pointercancel', (e) => {
  endTouch(e);
  state.dragging = false;
  if (state.drawingMouse) {
    state.drawingMouse = false;
    drawing.penUp();
  }
});
canvas.addEventListener('pointerdown', (e) => {
  closeMore();
  if (e.pointerType === 'touch') {
    lastTouchAt = performance.now();
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.mode === 'draw' && touches.size > 1) return;
    if (touches.size === 2) {
      pinch = { gap: pinchGap(), dist: state.distTarget };
      state.dragging = false;
      state.mouseWand = 0;
    }
    if (pinch) return;
    state.mouseNdc.copy(ndcOf(e));
    state.mouseWand = lastTouchAt;
  }
  if (state.mode === 'draw') {
    const p = drawPoint(ndcOf(e));
    if (p) penTo(p, true);
    state.drawingMouse = true;
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  state.dragging = true;
  state.dragMoved = 0;
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) {
      if (touches.size === 2) state.distTarget = THREE.MathUtils.clamp((pinch.dist * pinch.gap) / pinchGap(), 8, 34);
      return;
    }
    state.mouseNdc.copy(ndcOf(e));
    state.mouseWand = performance.now();
  }
  if (state.drawingMouse) {
    const p = drawPoint(ndcOf(e));
    if (p) penTo(p);
  }
  if (!state.dragging) {
    state.mouseNdc.copy(ndcOf(e));
    state.mouseWand = performance.now();
    return;
  }
  const dx = e.clientX - state.lastX;
  const dy = e.clientY - state.lastY;
  state.dragMoved += Math.abs(dx) + Math.abs(dy);
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  root.rotation.y += dx * 0.006;
  state.spin = dx * 0.25;
  state.heightTarget = THREE.MathUtils.clamp(state.heightTarget + dy * 0.02, -3, 7);
});
canvas.addEventListener('pointerleave', () => { state.mouseWand = 0; });
canvas.addEventListener('pointerup', (e) => {
  if (pinch) {
    endTouch(e);
    return;
  }
  endTouch(e);
  if (state.drawingMouse) {
    state.drawingMouse = false;
    drawing.penUp();
    return;
  }
  state.dragging = false;
  if (state.dragMoved < 6) {
    if (tapStar(e)) return;
    if (isClean() && e.pointerType === 'touch') return setClean(false);
    ray.setFromCamera(ndcOf(e), camera);
    const idx = gallery.pick(ray);
    const kind = gallery.cards[idx]?.kind;
    if (e.pointerType === 'touch' && idx < 0) {
      const now = performance.now();
      // 两下间隔 0.45 秒内、位置差不多，就算双击（慢一点的手机和手速也能触发）
      if (now - lastTap.t < 450 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 50) {
        fireworkAt(e);
        lastTap.t = 0;
        return;
      }
      lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
    if (canEdit() && (kind === 'sample' || kind === 'add')) {
      // 点示例卡片或「＋」卡片：打开选照片（网上版不能加，点了就是拿起来看）
      $('up-photo').click();
    } else if (idx >= 0 && !(state.mode === 'focus' && idx === gallery.focusIndex)) {
      gallery.focusIndex = idx;
      setMode('focus');
    } else if (state.mode === 'focus') {
      setMode('galaxy');
    }
  }
});
canvas.addEventListener('dblclick', (e) => {
  if (state.mode === 'draw' || performance.now() - lastTouchAt < 1000) return; // 触屏的双击上面已经处理了
  fireworkAt(e);
});

// ---------- 一键净屏 ----------
const isClean = () => document.body.classList.contains('clean');
function setClean(on = !isClean()) {
  if (on === isClean()) return;
  document.body.classList.toggle('clean', on);
  if (on) toast(touchOnly() ? 'Tap the screen to bring the buttons back' : 'Press H again to bring the buttons back', 1600);
}
const touchOnly = () => matchMedia('(pointer: coarse)').matches;
$('btn-clean').onclick = () => setClean(true);

// 隐藏彩蛋：连点三下树顶星
const starTaps = [];
function tapStar(e) {
  if (state.mode !== 'tree') return false;
  const p = root.localToWorld(new THREE.Vector3(0, TREE.BASE_Y + TREE.H + 0.55, 0)).project(camera);
  const x = ((p.x + 1) / 2) * window.innerWidth;
  const y = ((1 - p.y) / 2) * window.innerHeight;
  if (Math.hypot(e.clientX - x, e.clientY - y) > 45) return false;
  const now = performance.now();
  starTaps.push(now);
  while (starTaps[0] < now - 1200) starTaps.shift();
  if (starTaps.length >= 3) {
    starTaps.length = 0;
    santa.start();
  }
  return true;
}

// ---------- 手机的五个大按钮 ----------
const isMobile = () => MOBILE || window.innerWidth < 760;
const applyMobile = () => document.body.classList.toggle('mobile', isMobile());
applyMobile();
function closeMore() {
  document.body.classList.remove('more-open');
  $('m-more').setAttribute('aria-expanded', 'false');
}
$('m-more').onclick = () => {
  const open = document.body.classList.toggle('more-open');
  $('m-more').setAttribute('aria-expanded', String(open));
  if (open) $('help').classList.add('hidden');
};
document.querySelector('.toolbar').addEventListener('click', (e) => {
  if (e.target.closest('button, .btn')) closeMore();
});
const VIEWS = [['tree', 'Tree'], ['galaxy', 'Galaxy'], ['text', 'Message'], ['symbol', 'Christmas shape']];
$('m-view').onclick = () => {
  closeMore();
  if (state.filming) return toast('Recording a video. Switch when it is done');
  const [mode, name] = VIEWS[(VIEWS.findIndex(([m]) => m === state.mode) + 1) % VIEWS.length];
  if (mode === 'symbol') enterSymbol();
  else setMode(mode);
  toast(name, 1400);
};
$('m-wish').onclick = () => { closeMore(); openWishDialog(); };
$('m-fire').onclick = () => {
  closeMore();
  sparks.launch(-2.5);
  setTimeout(() => sparks.launch(2.5), 250);
};
$('m-share').onclick = async () => {
  closeMore();
  if (!SITE) return toast('This is the version on your computer. Publish it online to share');
  if (location.protocol === 'file:') return toast('This is the single-file version. Just send this html file to your friends', 4000);
  const url = SITE.shareUrl || location.origin + location.pathname;
  if (/MicroMessenger/i.test(navigator.userAgent)) return toast('Tap ··· in the top right and choose “Send to Chat”', 4000);
  if (navigator.share) {
    try {
      await navigator.share({ title: document.title, url });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied. Paste it to your friends');
  } catch {
    prompt('Copy this link and send it to your friends', url);
  }
};
$('rec-badge').onclick = () => toggleRecording();

// ---------- 收费版：专属链接 ----------
const toDataUrl = (blob) => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = fail;
  r.readAsDataURL(blob);
});
// 已经在服务器上的照片直接用地址；刚加的照片转成文字一起上传
const packMedia = (list) => Promise.all(list.map((u) => (memoryFiles.has(u) ? toDataUrl(memoryFiles.get(u)) : u)));
let savingGift = false;
$('btn-link').onclick = async () => {
  closeMore();
  if (needPay() || savingGift) return;
  savingGift = true;
  toast('Saving… this can take a moment with many photos', 20000);
  try {
    const body = {
      config,
      photos: await packMedia([...serverMedia.photos, ...memory.photos]),
      music: await packMedia([...serverMedia.music, ...memory.music]),
    };
    const r = await fetch('api/gift', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Unlock': paywall.token }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Save failed (${r.status})`);
    paywall.giftId = j.giftId;
    SITE.shareUrl = j.url;
    // 保存好了：以后就用服务器上的文件
    const g = await (await fetch(`api/gift?id=${j.giftId}`, { cache: 'no-store' })).json();
    SITE.ownMedia = g.media;
    for (const u of memoryFiles.keys()) URL.revokeObjectURL(u);
    memoryFiles.clear();
    memory.photos = [];
    memory.music = [];
    sessionMedia.clear();
    keep().removeItem('xmas-config');
    await refreshMedia();
    toast('', 1);
    $('link-url').value = j.url;
    $('link-dialog').showModal();
  } catch (e) {
    toast(`Could not save: ${e.message}`, 5000);
  } finally {
    savingGift = false;
  }
};
$('link-copy').onclick = async () => {
  const url = $('link-url').value;
  try {
    await navigator.clipboard.writeText(url);
    $('link-copy').textContent = 'Copied ✓';
  } catch {
    $('link-url').select();
    $('link-copy').textContent = 'Long-press the link above to copy it';
  }
  setTimeout(() => ($('link-copy').textContent = 'Copy link'), 2500);
};
$('btn-make').onclick = () => {
  location.href = location.pathname;
};
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  state.distTarget = THREE.MathUtils.clamp(state.distTarget + e.deltaY * 0.01, 8, 34);
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT'].includes(e.target.tagName) || $('settings').open || $('wish-dialog').open) return;
  const key = e.key.toLowerCase();
  if (state.mode === 'draw') {
    if (key === 'enter') finishDrawing();
    else if (key === 'escape') setMode('tree', { fromUser: false });
    return;
  }
  if (key === '1') setMode('tree');
  else if (key === '2') setMode('galaxy');
  else if (key === '3') { gallery.nextFocus(); setMode('focus'); }
  else if (key === '4') setMode('text');
  else if (key === '5') enterSymbol();
  else if (key === '6') setMode('count');
  else if (key === 'f') sparks.launch();
  else if (key === 'p') toggleShow();
  else if (key === 'r') toggleRecording();
  else if (key === ' ') { e.preventDefault(); music.toggle(); }
  else if (key === 'h') { if (!e.repeat) setClean(); }
  else if (key === 'escape') setClean(false);
  else if (key === 's' && !e.metaKey && !e.ctrlKey) santa.start();
  else if (key === 'n') music.next();
  else if (key === 'w') openWishDialog();
  else if (key === 'l') releaseWishes();
  else if (key === 'd') enterDraw();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  hud.resize(window.innerWidth, window.innerHeight);
  fitProps();
  applyMobile();
});

// ---------- 提示 ----------
let toastTimer;
function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- 音乐 ----------
const music = new Music();
music.onChange = () => {
  $('now-playing').textContent = music.title;
  $('btn-music').classList.toggle('off', !music.enabled);
};
$('btn-music').onclick = () => music.toggle();
$('btn-next').onclick = () => music.next();
sparks.onLaunch = (x) => music.sfx('launch', x / 10);
sparks.onBurst = (p) => music.sfx('boom', p.x / 9);

// ---------- 定制弹窗 ----------
const dlg = $('settings');
for (const [k, f] of Object.entries(FONTS)) $('font-select').add(new Option(f.label, k));
for (const [k, s] of Object.entries(SYMBOLS)) $('symbol-select').add(new Option(`${s.emoji} ${s.name}`, k));
$('btn-edit').onclick = () => {
  if (needPay()) return;
  const f = $('settings-form');
  for (const k of Object.keys(DEFAULT_CFG)) f.elements[k].value = config[k] || '';
  dlg.showModal();
};
dlg.addEventListener('close', async () => {
  if (dlg.returnValue !== 'save') return;
  const f = $('settings-form');
  const next = {};
  for (const k of Object.keys(DEFAULT_CFG)) next[k] = f.elements[k].value.trim();
  await saveConfig(next);
  setMode('text');
  toast('Saved. The sparkles are spelling out your message');
});

// ---------- 画圈长树 ----------
// 边转圈边往上画，树就从下往上长到手的高度（圈画多大、画在哪儿都没关系）；
// 不转了 1.6 秒，剩下的部分自己长上去，最后亮起树顶星
const drawPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0); // z = 0，树所在的竖直平面
function drawPoint(ndc) {
  ray.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(drawPlane, hit)) return null;
  return root.worldToLocal(hit);
}
const pen = { down: false, on: 0, off: 0, pos: null, thumbAt: 0 };
const AUTO_FINISH_MS = 1600;
const GROW_PER_TURN = 0.2;  // 每转一圈，树至少长高五分之一
const GROW_LEAD = 0.12;     // 树可以比手高出一点点，看起来是手在"拉"着树长
const GROW_NOTES = 9;       // 长树一路上响 9 个音，一个比一个高
const GROW_END = 1.08;      // 长到这里树顶星也亮了
const GROW_AUTO_SPEED = 0.6; // 自己长的速度（每秒长高多少）

// 按每颗粒子在树上的高度排好队：树长到哪儿，就把哪儿的粒子放上去
const growOrder = Array.from({ length: N }, (_, i) => i).sort((a, b) => defaultTree.grow[a] - defaultTree.grow[b]);
const grow = { g: 0, idx: 0, note: 1, auto: false, lastTurnAt: 0, prevP: null, travel: 0, turn: 0, hintAt: 0 };
const growTmp = new THREE.Vector3();

function resetGrowth() {
  shapes.draw = { pos: new Float32Array(shapes.drawbg.pos), col: new Float32Array(shapes.drawbg.col) };
  Object.assign(grow, { g: -1, idx: 0, note: 1, auto: false, lastTurnAt: performance.now(), prevP: null, travel: 0, turn: 0 });
  growTo(0); // 地面光环先亮起来，告诉你从哪儿开始
  if (state.mode === 'draw') field.setTarget(shapes.draw);
}
function enterDraw() {
  if (state.filming || state.mode === 'draw') return;
  setClean(false);
  if (director.active) {
    director.stop();
    updateShowButton();
  }
  $('help').classList.add('hidden');
  drawing.reset();
  resetGrowth();
  setMode('draw', { fromUser: false });
  drawing.show(true);
  $('draw-panel').classList.remove('hidden');
  toast(tracker.stream ? 'Point your index finger ☝️ and draw circles upward from the bottom of the tree' : 'Hold the mouse button and draw circles upward from the bottom of the tree', 3500);
}
function exitDrawUI() {
  drawing.show(false);
  pen.down = false;
  pen.pos = null;
  grow.auto = false;
  $('draw-panel').classList.add('hidden');
}
function updateDrawPanel(idleHint = false) {
  const g = Math.min(1, Math.max(0, grow.g));
  const pct = Math.round(g * 100);
  const text = grow.auto
    ? 'The rest is growing by itself… 🎄'
    : pct === 0
      ? 'Start circling near the dashed line at the bottom, moving up as you go'
      : idleHint
        ? 'Stopped… the rest will grow by itself 🎄'
        : `The tree is ${pct}% grown. Keep circling upward, or stop and let it finish`;
  if ($('draw-status').textContent !== text) $('draw-status').textContent = text;
  $('draw-bar').style.width = `${pct}%`;
}
// 树长到高度 g（0 = 树底，1 = 树顶）
function growTo(g) {
  const prev = Math.max(0, grow.g);
  grow.g = g;
  const { pos, col } = shapes.draw;
  const tp = defaultTree.pos;
  const tc = defaultTree.col;
  while (grow.idx < N && defaultTree.grow[growOrder[grow.idx]] <= g) {
    const i3 = growOrder[grow.idx++] * 3;
    for (let j = 0; j < 3; j++) {
      pos[i3 + j] = tp[i3 + j];
      col[i3 + j] = tc[i3 + j];
    }
  }
  // 一路长上去，一路响音阶
  const step = Math.min(GROW_NOTES, Math.floor(g * GROW_NOTES + 0.5));
  if (step >= grow.note) {
    music.sfx('note', 0, step - 1);
    grow.note = step + 1;
  }
  if (g > prev) frontSparks(Math.min(g, 1), g - prev);
  updateDrawPanel();
}
// 树正在长的那一圈冒金色火花
function frontSparks(g, amount) {
  const y = TREE.BASE_Y + g * TREE.H;
  const r = radiusAt(g) * 1.05;
  const n = Math.min(50, Math.ceil(amount * 1200));
  for (let j = 0; j < n; j++) {
    const a = Math.random() * TAU;
    root.localToWorld(growTmp.set(Math.cos(a) * r, y, Math.sin(a) * r));
    sparks.emit(growTmp.x, growTmp.y, growTmp.z, -Math.sin(a) * 1.2, 0.4 + Math.random() * 0.6, Math.cos(a) * 1.2,
      Math.random() < 0.7 ? 0xffd27a : 0xffffff, 1.4 + Math.random() * 1.2, 0.5 + Math.random() * 0.5, -0.4, 1.5, true);
  }
}
// 笔移到 p（局部坐标）；first = 刚落笔
function penTo(p, first = false) {
  const turn = first ? drawing.penDown(p.x, p.y) : drawing.move(p.x, p.y);
  if (turn === null || grow.auto) return;
  const now = performance.now();
  // 只是直着划、没在转圈的话，提醒一下
  if (!first && grow.prevP) grow.travel += Math.hypot(p.x - grow.prevP.x, p.y - grow.prevP.y);
  grow.prevP = { x: p.x, y: p.y };
  grow.turn += turn;
  if (grow.travel > 3) {
    if (grow.turn < 1.5 && now - grow.hintAt > 5000) {
      grow.hintAt = now;
      toast('Draw circles while moving up 🌀', 2500);
    }
    grow.travel = 0;
    grow.turn = 0;
  }
  if (turn <= 0) return;
  grow.lastTurnAt = now;
  // 手在哪个高度，树最多长到那儿（再高一点点）
  const cap = THREE.MathUtils.clamp((p.y - TREE.BASE_Y) / TREE.H + GROW_LEAD, 0.08, 1);
  if (grow.g < cap) {
    const per = GROW_PER_TURN + 0.6 * (cap - grow.g); // 手比树高很多时长得快些，追上手
    growTo(Math.min(cap, grow.g + (turn / TAU) * per));
  }
  if (grow.g >= 0.999) finishDrawing(); // 转到树顶了
}
// 剩下的部分自己长上去（在主循环里一点点长）
function finishDrawing() {
  if (state.mode !== 'draw' || grow.auto) return;
  grow.auto = true;
  updateDrawPanel();
}
function updateGrowth(dt, now) {
  if (grow.auto) {
    growTo(Math.min(GROW_END, grow.g + dt * GROW_AUTO_SPEED));
    if (grow.g >= GROW_END) treeGrown();
    return;
  }
  // 已经长了一截、又停下来不转了：剩下的自己长好
  const idle = now - grow.lastTurnAt;
  if (grow.g >= 0.12 && idle > AUTO_FINISH_MS) finishDrawing();
  else updateDrawPanel(grow.g >= 0.12 && idle > 500);
}
function treeGrown() {
  grow.auto = false;
  setMode('tree', { fromUser: false });
  music.sfx('sparkle');
  sparks.launch(-5);
  setTimeout(() => sparks.launch(5), 300);
  toast('Your Christmas tree is ready 🎄', 3500);
}
$('btn-draw').onclick = enterDraw;
$('draw-clear').onclick = () => {
  drawing.reset();
  resetGrowth();
};
$('draw-cancel').onclick = () => setMode('tree', { fromUser: false });
$('draw-done').onclick = finishDrawing;

// 手势画圈：☝️ 伸出食指就是落笔，换成别的手势抬笔，👍 马上长好
function handleDrawGesture(hands, stable, now) {
  const h = hands.length === 1 ? hands[0] : null;
  if (h && h.label === 'point') {
    pen.on++;
    pen.off = 0;
  } else {
    pen.off++;
    pen.on = 0;
  }
  if (h) {
    const p = drawPoint(new THREE.Vector2((h.tipX - 0.5) * 2.6, -(h.tipY - 0.5) * 2.6));
    if (p) pen.pos = pen.pos ? pen.pos.lerp(p, 0.5) : p; // 平滑一下，减少手抖
  } else {
    pen.pos = null;
  }
  if (!pen.down && pen.on >= 2 && pen.pos) {
    pen.down = true;
    penTo(pen.pos, true);
  } else if (pen.down && (pen.off >= 3 || !pen.pos)) {
    pen.down = false;
    drawing.penUp();
  } else if (pen.down) {
    penTo(pen.pos);
  }
  if (stable === 'thumb' && !pen.down && now - pen.thumbAt > 2000) {
    pen.thumbAt = now;
    finishDrawing();
  }
}

// ---------- 许愿 ----------
let wishList = [];
const WISH_START = new THREE.Vector3(0, 0.9, 0.5); // 粒子拼字的中心，也是愿望星起飞的地方

function wishLines(text) {
  const chars = [...text];
  if (chars.length <= 8) return [text];
  const half = Math.ceil(chars.length / 2);
  return [chars.slice(0, half).join(''), chars.slice(half).join('')];
}
async function loadWishes() {
  if (SITE) {
    // 你的愿望 + 打开的人自己许的
    let mine = [];
    try { mine = JSON.parse(keep().getItem(VISITOR_WISHES) || '[]'); } catch {}
    wishList = [...(SITE.wishes || []), ...mine];
  } else {
    try {
      const r = await fetch('api/wishes', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      wishList = await r.json();
    } catch {
      try { wishList = JSON.parse(localStorage.getItem('xmas-wishes') || '[]'); } catch { wishList = []; }
    }
  }
  wishes.setAll(wishList);
}
function saveLocalWishes() {
  saveRecord();
  if (SITE) keep().setItem(VISITOR_WISHES, JSON.stringify(wishList.filter((w) => String(w.id).startsWith('local-'))));
  else localStorage.setItem('xmas-wishes', JSON.stringify(wishList));
}
// 网上版里，打开的人只能摘下自己许的愿
const canRemoveWish = (w) => !SITE || String(w.id).startsWith('local-');
function renderWishList() {
  const ul = $('wish-list');
  ul.innerHTML = '';
  $('wish-count').textContent = wishList.length ? `${wishList.length} wishes on the tree` : '';
  for (const w of [...wishList].reverse()) {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = w.from ? `${w.text} —— ${w.from}` : w.text;
    li.append(span);
    if (canRemoveWish(w)) {
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.title = 'Remove this wish';
      del.onclick = async () => {
        if (!SITE) {
          try {
            const r = await fetch(`api/wishes?id=${encodeURIComponent(w.id)}`, { method: 'DELETE' });
            if (!r.ok) throw new Error();
          } catch {}
        }
        wishList = wishList.filter((x) => x.id !== w.id);
        saveLocalWishes();
        wishes.remove(w.id);
        renderWishList();
      };
      li.append(del);
    }
    ul.append(li);
  }
}
function openWishDialog() {
  if (state.filming || needPay()) return; // 许愿是付费功能
  const f = $('wish-form');
  f.elements.text.value = '';
  if (!f.elements.from.value) f.elements.from.value = config.from || '';
  renderWishList();
  $('wish-dialog').showModal();
  f.elements.text.focus();
}
async function makeWish(text, from) {
  let wish = { id: `local-${Date.now()}`, text, from, at: new Date().toISOString() };
  if (!SITE) {
    try {
      const r = await fetch('api/wishes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, from }) });
      if (r.ok) wish = await r.json();
    } catch {}
  }
  wishList.push(wish);
  saveLocalWishes();

  // 1) 粒子拼出愿望  2) 收成一颗星飞到树上
  shapes.wish = makeText(wishLines(text));
  setMode('wish');
  field.setTarget(shapes.wish);
  music.sfx('sparkle');
  setTimeout(() => {
    setMode('tree', { fromUser: false });
    wishes.add(wish, WISH_START.clone());
    music.sfx('launch', 0);
  }, 3600);
}
wishes.onArrive = () => {
  music.sfx('chime');
  toast('Your wish is on the tree ✨ Touch a star to see it');
};
function releaseWishes() {
  if (needPay()) return; // 放飞愿望（L 键、🏮、双手合十）也是付费功能
  if (!wishes.count) {
    toast('No wishes on the tree yet. Make one first');
    openWishDialog();
    return;
  }
  if (wishes.releasing) return;
  setMode('tree');
  wishes.release(10);
  music.sfx('sparkle');
  toast('🏮 Your wishes are floating into the night sky');
}
$('btn-wish').onclick = openWishDialog;
$('btn-release').onclick = releaseWishes;
$('wish-dialog').addEventListener('close', () => {
  if ($('wish-dialog').returnValue !== 'wish') return;
  const f = $('wish-form');
  const text = f.elements.text.value.trim();
  if (text) makeWish(text, f.elements.from.value.trim());
});

// ---------- 照片 / 音乐列表 ----------
const memory = { photos: [], music: [] }; // 服务器存不了时，临时放内存里
const memoryFiles = new Map(); // 收费版：临时网址 → 原文件，生成专属链接时上传
function addMemoryFile(kind, f) {
  const u = URL.createObjectURL(f);
  memoryFiles.set(u, f);
  memory[kind === 'photo' ? 'photos' : 'music'].push(u);
  if (kind !== 'photo') music.names.set(u, f.name);
}
// 网上版：解锁后把这个网页标签之前加过的照片和音乐找回来（刷新不丢）
let restoredMedia = false;
async function restoreSessionMedia() {
  if (!SITE || !canEdit() || restoredMedia) return;
  restoredMedia = true;
  for (const { kind, file } of await sessionMedia.load()) addMemoryFile(kind, file);
}
let serverMedia = { photos: [], music: [] };

async function refreshMedia() {
  if (SITE) {
    // 收费版解锁后：用自己的照片和音乐（还没生成过链接时是空的，树上会出现「点我换照片」的卡片）
    serverMedia = canEdit() && SITE.cloud ? { photos: [], music: [], ...SITE.ownMedia } : { photos: [], music: [], ...SITE.media };
  } else {
    try {
      const r = await fetch('api/media', { cache: 'no-store' });
      if (r.ok) serverMedia = await r.json();
    } catch { /* 没有用 server.js 启动时会走到这里 */ }
  }
  await gallery.setSources([...serverMedia.photos, ...memory.photos], { editable: canEdit() });
  music.setTracks([...serverMedia.music, ...memory.music]);
  music.onChange();
}

// 手机拍的照片动不动五六 MB，挂到树上用不着那么大：长边超过 1600 就缩小成 jpg，网上版打开也快
async function shrinkPhoto(f) {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return f;
  try {
    const bmp = await createImageBitmap(f);
    const scale = 1600 / Math.max(bmp.width, bmp.height);
    if (scale >= 1 && f.size < 1.5e6) return f;
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * Math.min(1, scale));
    cv.height = Math.round(bmp.height * Math.min(1, scale));
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.88));
    return blob ? new File([blob], f.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch {
    return f;
  }
}
async function upload(files, kind) {
  if (!canEdit()) return; // 网上版不能加（收费版解锁后可以）
  let saved = 0;
  for (let f of files) {
    if (kind === 'photo') f = await shrinkPhoto(f);
    if (SITE) {
      addMemoryFile(kind, f);
      await sessionMedia.save(kind, f); // 刷新后还在
      continue;
    }
    try {
      const r = await fetch(`api/upload?kind=${kind}&name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f });
      if (!r.ok) throw new Error(await r.text());
      saved++;
    } catch {
      memory[kind === 'photo' ? 'photos' : 'music'].push(URL.createObjectURL(f));
    }
  }
  await refreshMedia();
  const folder = kind === 'photo' ? 'photos' : 'music';
  if (SITE?.payQr) toast('Added. When you are done, tap “🎬 Make video” and send it to them', 4500);
  else if (SITE) toast('Added. When you are done, tap “🔗 Gift link” to save and send it', 4500);
  else toast(saved ? `Saved ${saved} files to the ${folder} folder` : 'Added for now (gone after a refresh)');
  if (kind === 'music' && music.enabled) {
    music.trackIndex = Math.max(0, music.tracks.length - files.length);
    music.play();
  }
  if (kind === 'photo') setMode('galaxy');
}
// 把照片或音乐直接拖进窗口
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (!canEdit() || ![...(e.dataTransfer?.types || [])].includes('Files')) return;
  e.preventDefault();
  dragDepth++;
  $('drop-hint').classList.remove('hidden');
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    $('drop-hint').classList.add('hidden');
  }
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  if (!canEdit()) return;
  dragDepth = 0;
  $('drop-hint').classList.add('hidden');
  const files = [...(e.dataTransfer?.files || [])];
  const photos = files.filter((f) => f.type.startsWith('image/'));
  const songs = files.filter((f) => f.type.startsWith('audio/'));
  if (photos.length) upload(photos, 'photo');
  if (songs.length) upload(songs, 'music');
  if (!photos.length && !songs.length && files.length) toast('Only photos (jpg/png/webp) and music (mp3/m4a/wav) are supported');
});
// 收费版没解锁时，点「加照片」「加音乐」先弹付款窗口
for (const id of ['up-photo', 'up-music']) {
  $(id).parentElement.addEventListener('click', (e) => {
    if (e.target.id !== id && needPay()) e.preventDefault();
  });
}
$('up-photo').onchange = (e) => { upload([...e.target.files], 'photo'); e.target.value = ''; };
$('up-music').onchange = (e) => { upload([...e.target.files], 'music'); e.target.value = ''; };

// ---------- 摄像头 + 手势 ----------
const tracker = new GestureTracker($('cam'), $('cam-overlay'));
const gesture = { last: null, lastAction: 0, lastPinch: 0 };

async function startCamera() {
  $('gesture-label').textContent = 'Loading hand tracking…';
  $('cam-box').classList.remove('hidden');
  try {
    await tracker.start((p) => {
      $('gesture-label').textContent = `Hand tracking ${Math.round(p * 100)}%`;
      const st = $('start-status'); // 开始页关掉后就没有了
      if (st) st.textContent = `Loading hand tracking ${Math.round(p * 100)}%`;
    });
    if (!tracker.stream) return false; // 加载途中被关掉了
    $('gesture-label').textContent = 'Hold your hand up to the camera';
    $('btn-cam').classList.remove('off');
    return true;
  } catch (err) {
    tracker.stop();
    $('cam-box').classList.add('hidden');
    $('btn-cam').classList.add('off');
    const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    toast(denied ? 'No camera access. You can still play without it' : 'Camera or hand tracking failed to load. You can still play without it', 4000);
    console.error(err);
    return false;
  }
}
$('btn-cam').onclick = () => {
  if (tracker.stream) {
    tracker.stop();
    $('cam-box').classList.add('hidden');
    $('btn-cam').classList.add('off');
  } else {
    startCamera();
  }
};
$('btn-help').onclick = () => $('help').classList.toggle('hidden');

// ---------- 全屏 ----------
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => toast('The browser blocked full screen. Try ⌃⌘F (Mac) or F11 (Windows)'));
}
// 全屏时鼠标 3 秒不动就把按钮藏起来，动一下再出来
let uiIdleTimer = 0;
function pokeUI() {
  document.body.classList.remove('ui-idle');
  clearTimeout(uiIdleTimer);
  if (document.fullscreenElement) uiIdleTimer = setTimeout(() => document.body.classList.add('ui-idle'), 3000);
}
$('btn-full').onclick = toggleFullscreen;
if (!document.fullscreenEnabled) $('btn-full').classList.add('hidden'); // iPhone 的 Safari 不支持网页全屏
if (isMobile()) $('help').classList.add('hidden'); // 手机上说明默认收起，点「？」再看
document.addEventListener('fullscreenchange', () => {
  const on = !!document.fullscreenElement;
  $('btn-full').textContent = on ? '🖥 Exit full screen' : '🖥 Full screen';
  if (on) {
    $('help').classList.add('hidden');
    toast(isMobile() ? 'Buttons hide after 3 seconds. Tap the screen to bring them back' : 'Full screen: buttons hide after 3 seconds without moving the mouse. Press Esc to exit', 3500);
  }
  pokeUI();
});
window.addEventListener('pointermove', pokeUI);
window.addEventListener('pointerdown', pokeUI);
window.addEventListener('keydown', pokeUI);

const GESTURE_MODE = { fist: 'tree', open: 'galaxy', victory: 'text', thumb: 'symbol' };
let handWand = false;

function handleGestures(now) {
  if (!tracker.update(now)) return;
  const hands = tracker.hands;
  const stable = tracker.stable;

  // 合十（识别逻辑在 gestures.js 里，这里只管触发和提示）
  const handGap = hands.length === 2 ? Math.hypot(hands[0].cx - hands[1].cx, hands[0].cy - hands[1].cy) : 1;
  const prayP = tracker.prayProgress;
  const praying = prayP > 0.05;
  if (tracker.pray) {
    tracker.pray = false;
    if (state.mode !== 'draw') releaseWishes();
  }

  $('gesture-label').textContent = hands.length === 0
    ? 'Hold your hand up to the camera'
    : praying ? `${GESTURE_TEXT.pray} ${Math.round(prayP * 100)}%`
    : hands.length === 2 ? '🙌 Two hands · Pull apart to zoom' : GESTURE_TEXT[stable] || GESTURE_TEXT.none;

  if (state.mode === 'draw') {
    handleDrawGesture(hands, stable, now);
    handWand = false;
    $('gesture-label').textContent = pen.down ? '🌀 Circle upward…' : hands.length ? '☝️ Point your finger and start circling' : 'Hold your hand up to the camera';
    return;
  }

  // 单手手势切换形状；合十过程中或刚看到两只手时不切，免得合十被认成"张开手"
  const quietSingle = praying || tracker.recentlyTwoHands(now);
  if (hands.length === 1 && !quietSingle && state.mode !== 'draw' && stable !== gesture.last && now - gesture.lastAction > 450) {
    if (stable === 'thumb') enterSymbol();
    else if (GESTURE_MODE[stable]) setMode(GESTURE_MODE[stable]);
    else if (stable === 'pinch' && now - gesture.lastPinch > 800) {
      gallery.nextFocus();
      setMode('focus');
      gesture.lastPinch = now;
    }
    if (GESTURE_MODE[stable] || stable === 'pinch') gesture.lastAction = now;
    gesture.last = stable;
  }

  if (tracker.swipe) {
    sparks.launch((tracker.swipe.cx - 0.5) * 16);
    tracker.swipe = null;
  }

  handWand = hands.length === 1 && hands[0].label === 'point';
  if (handWand) {
    const h = hands[0];
    state.handNdc = new THREE.Vector2((h.tipX - 0.5) * 2.6, -(h.tipY - 0.5) * 2.6);
  }

  if (hands.length === 1 && !handWand) {
    const dx = hands[0].cx - 0.5;
    state.spinTarget = Math.abs(dx) > 0.1 ? Math.sign(dx) * (Math.abs(dx) - 0.1) * 6 : 0.18;
    state.heightTarget = THREE.MathUtils.clamp((hands[0].cy - 0.5) * 10 + 1.2, -3, 6);
  } else if (hands.length === 2 && !praying) {
    state.distTarget = THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(handGap, 0.15, 0.75, 26, 10), 9, 28);
    state.spinTarget = 0.18;
  } else {
    state.spinTarget = 0.18;
  }
}

// ---------- 开始 ----------
function leaveStart() {
  $('start').classList.add('leaving');
  setTimeout(() => $('start').remove(), 900);
}
function photoHint() {
  if (SITE?.cloud && !SITE.viewing && !paywall.unlocked) {
    setTimeout(() => toast(`🎁 Want your photos and their name on the tree? Tap a 🔒 button to unlock for ${paywall.price?.label || '¥0.99'}`, 5000), 12000);
  }
  if (canEdit() && !gallery.hasPhotos) setTimeout(() => toast('📷 Tap any photo card on the tree to use your own photo', 4500), 9500);
}
// ---------- 开场：金色旋风卷出圣诞树（opening.js） ----------
function startOpening() {
  if (state.mode === 'draw') return;
  setMode('intro', { fromUser: false });
  opening.start();
}
function updateOpening(dt) {
  if (!opening.update(dt)) return;
  setMode('tree', { fromUser: false });
  music.sfx('sparkle');
  sparks.launch(-5);
  setTimeout(() => sparks.launch(5), 350);
}
function intro() {
  startOpening();
}
$('btn-start').onclick = async () => {
  $('start-status').textContent = 'Opening the camera…';
  music.play();
  const ok = await startCamera();
  leaveStart();
  intro();
  if (ok) setTimeout(() => toast('Try a fist ✊, an open hand 🖐, or a peace sign ✌️'), 5600);
  photoHint();
};
$('btn-start-nocam').onclick = () => {
  music.play();
  $('btn-cam').classList.add('off');
  leaveStart();
  intro();
  setTimeout(() => toast(matchMedia('(pointer: coarse)').matches ? 'Swipe through the sparkles, double-tap for fireworks' : 'Move the mouse through the sparkles, double-click for fireworks'), 5600);
  photoHint();
};

// ---------- 主循环 ----------
const clock = new THREE.Clock();
let simTime = 0;
if (DEBUG_CLOCK) Object.assign(window, { __opening: opening, __x: { santa, scene, root, field, snow, sparks, gallery, wishes, state, camera, bloom } });
// 各状态下镜头离多远（乘在基础距离上）；圣诞树、开场旋风、画圈长树拉近一些，树看起来更大。
// 拉近后镜头再往下看一点，整棵树往上挪，礼物不会被底部按钮挡住
const TREE_DIST = 0.88;
const MODE_DIST = { galaxy: 1.12, text: 1.02, count: 1.02, symbol: 1, tree: TREE_DIST, focus: 1, draw: TREE_DIST, intro: TREE_DIST };
const TREE_MODES = new Set(['tree', 'draw', 'intro']);
// 手机竖屏时画面很窄：按每种形状有多宽，把镜头往后退，保证左右放得下（礼物、雪人、整行字）
const HALF_W = { tree: 4.7, intro: 4.7, draw: 4.7, text: 8.8, count: 8.8, wish: 8.8, symbol: 8.8 };
function modeDist(mode) {
  const base = MODE_DIST[mode] || 1;
  const need = (HALF_W[mode] || 0) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) / 21;
  return Math.max(base, need);
}
const LOOK_Y = 1.0;
const TREE_LOOK_Y = 0.6;
const TAU = Math.PI * 2;

function frame() {
  let dt = Math.min(clock.getDelta(), 0.05);
  if (DEBUG_CLOCK) dt = opening.active && opening.time >= (window.__pauseAt ?? Infinity) ? 0 : 1 / 30;
  simTime += dt;
  const t = simTime;
  if (DEBUG_CLOCK) window.__simTime = simTime;
  const now = performance.now();

  handleGestures(now);
  director.update(dt);

  const k = 1 - Math.exp(-dt * 3);
  state.dist += (state.distTarget * modeDist(state.mode) - state.dist) * k;
  state.height += (state.heightTarget - state.height) * k;

  // 转动：文字/爱心转回正面；其它模式按速度自转
  if (FRONT_MODES.has(state.mode) && !state.dragging) {
    const front = Math.round(root.rotation.y / TAU) * TAU;
    root.rotation.y += (front - root.rotation.y) * (1 - Math.exp(-dt * 2.5));
    state.spin = 0;
  } else {
    const target = state.mode === 'galaxy' ? state.spinTarget * 0.5 : state.spinTarget;
    if (!state.dragging) state.spin += (target - state.spin) * (1 - Math.exp(-dt * 1.5));
    if (state.mode !== 'focus' && !state.dragging) root.rotation.y += state.spin * dt;
  }

  LOOK.y += ((TREE_MODES.has(state.mode) ? TREE_LOOK_Y : LOOK_Y) - LOOK.y) * k;
  camera.position.set(0, state.height + LOOK.y, state.dist);
  camera.lookAt(LOOK);

  // 魔法指尖：手势优先，其次是鼠标
  const mouseOn = (!state.dragging || touches.size === 1) && now - state.mouseWand < 300;
  const wandNdc = handWand ? state.handNdc : mouseOn ? state.mouseNdc : null;
  let fingerLocal = null;
  if (state.mode === 'draw') {
    // 画树时指尖/鼠标处显示一个小光点，落笔时变成光尾
    wandActive = false;
    const p = pen.pos || (mouseOn || state.drawingMouse ? drawPoint(state.mouseNdc) : null);
    if (p) sparks.trail(root.localToWorld(p.clone()), dt, pen.down || state.drawingMouse ? 1.1 : 0.3);
  } else if (wandNdc && wandFromNdc(wandNdc)) {
    wandActive = true;
    fingerLocal = root.worldToLocal(wandWorld.clone());
    sparks.trail(wandWorld, dt, handWand ? 1.3 : 1);
  } else {
    wandActive = false;
  }

  const level = music.updateLevel();
  const beat = Math.pow(Math.max(0, Math.sin(t * TAU * 1.15)), 6);
  // 圣诞造型：轻轻随音乐鼓动；雪花慢慢转，铃铛左右摆
  const sym = state.mode === 'symbol';
  field.update(dt, {
    finger: fingerLocal,
    scale: sym ? 1 + beat * 0.03 + level * 0.04 : 1,
    rotZ: !sym ? 0 : symbolKey === 'snowflake' ? t * 0.12 : symbolKey === 'bells' ? Math.sin(t * 2.2) * 0.07 : 0,
  });
  drawing.update(t);
  if (state.mode === 'draw') updateGrowth(dt, now);
  updateOpening(dt);
  // 礼物、雪人和树上的装饰只在圣诞树状态弹出来
  treeProps.update(dt, t, state.mode === 'tree');
  treeDecor.update(dt, t, state.mode === 'tree');
  const floatTarget = state.mode === 'galaxy' || state.mode === 'focus' ? 1 : 0.08;
  state.float += (floatTarget - state.float) * k;
  field.uniforms.uFloat.value = state.float;
  field.uniforms.uTime.value = t;
  // 粒子大小：横屏手机画面矮，粒子要小一点；竖屏时字和造型离得远，粒子要大一点才看得清
  const low = Math.min(1, window.innerHeight / 700);
  const far = ['text', 'count', 'symbol', 'wish'].includes(state.mode) ? THREE.MathUtils.clamp(state.dist / 20, 1, 2.2) : 1;
  field.uniforms.uPixelRatio.value += (PIXEL_RATIO * low * far - field.uniforms.uPixelRatio.value) * k;
  field.uniforms.uPulse.value = level;
  snow.uniforms.uTime.value = t;
  santa.update(dt, camera);
  sparks.update(dt, t);

  const bloomBase = state.mode === 'text' || state.mode === 'count' ? 0.75 : 1.05;
  bloom.strength += (bloomBase * (0.4 + 0.6 * low) + level * 0.6 * low - bloom.strength) * k;

  const photoMode = state.mode === 'tree' ? 'tree' : state.mode === 'galaxy' ? 'scatter' : state.mode === 'focus' ? 'focus' : 'away';
  gallery.update(dt, photoMode, camera, root);

  // 鼠标移到照片卡片上显示小手（示例卡片和「＋」卡片点了能加照片）
  if (mouseOn && state.mode !== 'draw') {
    ray.setFromCamera(state.mouseNdc, camera);
    canvas.style.cursor = gallery.pick(ray) >= 0 ? 'pointer' : '';
  }

  // 鼠标悬停在愿望星上就显示内容
  let hoverWish = null;
  if (mouseOn && wishes.count) {
    ray.setFromCamera(state.mouseNdc, camera);
    hoverWish = wishes.pick(ray);
  }
  const wishMode = state.mode === 'tree' ? 'tree' : state.mode === 'galaxy' || state.mode === 'focus' ? 'scatter' : 'away';
  wishes.update(dt, t, wishMode, { hover: hoverWish, finger: fingerLocal, sparks });
  // 放飞孔明灯时标题变淡，别和灯上的字抢
  hud.targetOpacity = FRONT_MODES.has(state.mode) ? 0 : wishes.releaseMix > 0.3 ? 0.3 : 1;
  hud.update(dt);

  // 录制时把摄像头画面也画进去（摄像头关着就不画）
  const camRec = recorder.recording && tracker.stream && !$('cam-box').classList.contains('hidden');
  hud.showCamera(camRec ? $('cam') : null, camRec ? $('cam').getBoundingClientRect() : null, window.innerWidth, window.innerHeight);

  if (recorder.recording) {
    const s = Math.floor(recorder.elapsed);
    $('rec-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  composer.render();
  hud.render(renderer);
  requestAnimationFrame(frame);
}

// ---------- 启动 ----------
// 网址带 ?preview 时直接显示某个形状（截图对比用），例如 ?preview&mode=symbol&symbol=gift&font=pinyon
// 手机上默认不开摄像头：先玩起来，想用手势再开
if (isMobile()) {
  const cam = $('btn-start');
  const go = $('btn-start-nocam');
  cam.before(go);
  go.className = 'primary';
  cam.className = 'ghost';
  go.textContent = 'Start';
  cam.textContent = 'Use the camera for gestures (about 9 MB of data)';
}
async function boot() {
  await loadSite();
  if (SITE?.cloud && !SITE.viewing) {
    paywall.qr = SITE.payQr || null;
    await paywall.init();
  }
  await loadFonts();
  await loadConfig();
  loadWishes();
  await restoreSessionMedia();
  await refreshMedia();
  if (params.has('preview')) {
    for (const k of ['font', 'symbol', 'message', 'to', 'title']) if (params.get(k)) config[k] = params.get(k);
    if (params.get('symbol')) showSymbol(params.get('symbol'));
    if (params.has('decor')) treeDecor.set(params.get('decor').split(',').filter(Boolean));
    applyConfig();
    document.body.classList.add('preview');
    $('start').remove();
    const mode = params.get('mode') || 'tree';
    setMode(mode, { fromUser: false });
    field.snap();
    treeProps.snap(mode === 'tree');
    treeDecor.snap(mode === 'tree');
    root.rotation.y = 0;
    state.dist = state.distTarget * modeDist(mode);
    LOOK.y = TREE_MODES.has(mode) ? TREE_LOOK_Y : LOOK_Y;
    hud.opacity = hud.targetOpacity = FRONT_MODES.has(mode) ? 0 : 1;
  }
}
boot();
frame();

