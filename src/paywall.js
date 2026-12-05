// 收费版的付款弹窗：选微信/支付宝 → 扫码或跳转付款 → 服务器确认到账 → 解锁。
// 解锁只记在这一个网页标签里（sessionStorage）：刷新还在，关掉网页再打开就要重新付款。
// 这样同一台手机换个人用，也是全新的、锁着的。
const KEY = 'xmas-unlock';
const PENDING = 'xmas-pending-order';
const $ = (id) => document.getElementById(id);
const IN_WECHAT = /MicroMessenger/i.test(navigator.userAgent);
const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

async function post(url, body, headers = {}) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Something went wrong (${r.status})`);
  return j;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 收款码模式用的价格（和 cloud/price.mjs 一样）：圣诞特价 ¥0.99，12 月 26 日 0 点起 ¥1.99
function localPrice() {
  if (Date.now() < Date.parse('2026-12-26T00:00:00+08:00')) return { fen: 99, label: '¥0.99', note: 'Christmas special · back to ¥1.99 from Dec 26' };
  return { fen: 199, label: '¥1.99', note: '' };
}
const QR_KEY = 'xmas-unlock-qr';

// 恢复码：付完款给一个 6 位码。关掉网页后输入它，就能找回解锁和自己做的东西。
// 没有恢复码的人（比如同一台手机的下一个人）打开还是全新的。
const CODE_KEY = 'xmas-code';
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 去掉了容易看错的 0 O 1 I L
function checkChar(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) n += ABC.indexOf(s[i]) * (i + 3);
  return ABC[n % ABC.length];
}
function makeCode() {
  const r = crypto.getRandomValues(new Uint8Array(5));
  const s = [...r].map((x) => ABC[x % ABC.length]).join('');
  return s + checkChar(s);
}
export function normalizeCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/0/g, 'O').replace(/[1IL]/g, 'J');
}
export function validCode(c) {
  return /^[A-Z2-9]{6}$/.test(c) && [...c].every((x) => ABC.includes(x)) && checkChar(c.slice(0, 5)) === c[5];
}
export const currentCode = () => sessionStorage.getItem(CODE_KEY) || '';

export class Paywall {
  // qr：收款码模式 { wechat: 图片地址, alipay: 图片地址 }。没有服务器，网站没法知道有没有付钱，付完点「我已付款」就解锁
  constructor({ toast, onUnlock, qr = null }) {
    this.qr = qr;
    this.toast = toast;
    this.onUnlock = onUnlock;
    this.token = sessionStorage.getItem(KEY) || '';
    this.unlocked = false;
    this.giftId = null;
    this.price = null;
    this.waiting = null; // 正在等待到账的订单号
    this.dialog = $('pay-dialog');
    $('pay-wechat').onclick = () => this.pay('wechat');
    $('pay-alipay').onclick = () => this.pay('alipay');
    $('pay-mock-btn').onclick = () => this.mockPay();
    $('pay-check').onclick = () => {
      if (this.qr) {
        if (!currentCode()) sessionStorage.setItem(CODE_KEY, makeCode());
        this.justPaid = true;
        return this.unlock('qr', null);
      }
      if (this.waiting) this.poll(this.waiting, 20);
    };
    $('restore-btn').onclick = () => this.restore($('restore-code').value);
    $('restore-code').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.restore($('restore-code').value);
      }
    });
  }

  async init() {
    if (this.qr) {
      this.price = { ...localPrice(), wechat: !!this.qr.wechat, alipay: !!this.qr.alipay };
      this.unlocked = validCode(currentCode());
      // 提前把收款码图片下载好，点开付款时马上就能看到
      if (!this.unlocked) setTimeout(() => Object.values(this.qr).forEach((u) => (new Image().src = u)), 4000);
      document.body.classList.toggle('locked', !this.unlocked);
      return;
    }
    try {
      this.price = await (await fetch('api/price', { cache: 'no-store' })).json();
    } catch {}
    if (this.token) {
      try {
        const r = await post('api/unlock/check', { token: this.token });
        if (r.ok) {
          this.unlocked = true;
          this.giftId = r.giftId;
        } else {
          sessionStorage.removeItem(KEY);
          this.token = '';
        }
      } catch {
        this.unlocked = true; // 网络不好时先相信本地的凭证，生成链接时服务器还会再查
      }
    }
    // 从微信/支付宝付款页面回来时，网址上会带 ?order=订单号
    const q = new URLSearchParams(location.search);
    const fromPay = q.get('order');
    const order = fromPay || sessionStorage.getItem(PENDING);
    const jsapi = q.has('jsapi');
    const payError = q.has('payerror');
    if (fromPay) {
      for (const k of ['order', 'jsapi', 'payerror']) q.delete(k);
      history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : ''));
    }
    if (payError) this.toast('Payment is not available in WeChat right now. Try Alipay or open this page in a browser', 5000);
    else if (order && !this.unlocked) {
      if (jsapi) this.payInWechat(order);
      else this.poll(order, fromPay ? 30 : 6, { quiet: !fromPay });
    }
    document.body.classList.toggle('locked', !this.unlocked);
  }

  open() {
    const p = this.price || { label: '¥0.99', note: '' };
    $('pay-price').textContent = p.label;
    $('pay-note').textContent = p.note || '';
    $('pay-alipay').classList.toggle('hidden', IN_WECHAT || p.alipay === false);
    $('pay-wechat').classList.toggle('hidden', p.wechat === false);
    $('pay-choose').classList.remove('hidden');
    $('pay-qr').classList.add('hidden');
    $('pay-mock').classList.add('hidden');
    $('pay-check').classList.add('hidden');
    $('pay-check').textContent = this.qr ? 'I have paid, unlock' : 'I have paid';
    $('pay-status').textContent = '';
    $('restore-code').value = '';
    $('restore-msg').textContent = '';
    $('pay-restore').classList.toggle('hidden', !this.qr);
    if (!this.dialog.open) this.dialog.showModal();
  }

  // 输入恢复码找回
  restore(input) {
    const code = normalizeCode(input);
    if (!validCode(code)) {
      $('restore-msg').textContent = 'That code is not right. Check for typos (6 letters and numbers)';
      return;
    }
    sessionStorage.setItem(CODE_KEY, code);
    this.justPaid = false;
    this.restored = true;
    this.unlock('qr', null);
  }

  // 收款码模式：显示你的收款码，付完自己点「我已付款」
  showQr(channel) {
    const app = channel === 'alipay' ? 'Alipay' : 'WeChat';
    const amount = (this.price?.label || '¥0.99').replace('¥', '');
    $('pay-choose').classList.add('hidden');
    $('pay-qr').classList.remove('hidden');
    $('pay-qr').classList.add('card');
    $('pay-qr-img').src = this.qr[channel];
    let how;
    if (channel === 'wechat' && IN_WECHAT) how = 'Long-press the QR code above → “Scan QR Code in Image”';
    else if (IS_MOBILE) how = `Long-press the QR code to save it, then open ${app} → Scan → Album (top right) and pick the image`;
    else how = `Open ${app} on your phone and scan the QR code above`;
    $('pay-qr-tip').innerHTML = `${how}<br>Enter the amount <b>${amount}</b> CNY`;
    $('pay-check').classList.remove('hidden');
    $('pay-status').textContent = '';
  }

  async pay(channel) {
    if (this.qr) return this.showQr(channel);
    const client = IN_WECHAT ? 'wechat' : IS_MOBILE ? 'mobile' : 'pc';
    $('pay-status').textContent = 'Creating your order…';
    let r;
    try {
      r = await post('api/pay/create', { channel, client });
    } catch (e) {
      $('pay-status').textContent = e.message;
      return;
    }
    this.waiting = r.orderId;
    if (r.mock) {
      $('pay-choose').classList.add('hidden');
      $('pay-mock').classList.remove('hidden');
      $('pay-status').textContent = '';
      return;
    }
    if (r.redirect) {
      // 跳去微信/支付宝付款，付完会回到这个网页
      sessionStorage.setItem(PENDING, r.orderId);
      location.href = r.redirect;
      return;
    }
    $('pay-choose').classList.add('hidden');
    $('pay-qr').classList.remove('hidden');
    $('pay-qr-img').src = r.qr;
    const app = r.scanWith === 'alipay' ? 'Alipay' : 'WeChat';
    $('pay-qr-tip').textContent = IS_MOBILE ? `Take a screenshot, then open ${app} → Scan → Album (top right) and pick it to pay` : `Open ${app} on your phone and scan to pay`;
    $('pay-check').classList.remove('hidden');
    sessionStorage.setItem(PENDING, r.orderId);
    this.poll(r.orderId, 180);
  }

  async mockPay() {
    await post(`api/pay/mock-pay?id=${this.waiting}`, {});
    this.poll(this.waiting, 10);
  }

  // 微信里：拿到付款参数后直接弹出微信付款
  async payInWechat(order) {
    let params;
    try {
      params = await (await fetch(`api/pay/jsapi?id=${order}`)).json();
    } catch {}
    if (!params?.paySign) return this.poll(order, 6, { quiet: true });
    if (typeof WeixinJSBridge === 'undefined') await new Promise((r) => document.addEventListener('WeixinJSBridgeReady', r, { once: true }));
    // eslint-disable-next-line no-undef
    WeixinJSBridge.invoke('getBrandWCPayRequest', params, (res) => {
      if (res.err_msg === 'get_brand_wcpay_request:ok') this.poll(order, 30);
      else this.toast('Payment cancelled');
    });
  }

  // 每 2 秒问一次服务器到账了没有
  async poll(orderId, seconds, { quiet = false } = {}) {
    this.pollId = orderId;
    const until = Date.now() + seconds * 1000;
    while (Date.now() < until && this.pollId === orderId && !this.unlocked) {
      if (!quiet && this.dialog.open) $('pay-status').textContent = 'Waiting for payment… it unlocks automatically once paid';
      try {
        const r = await (await fetch(`api/pay/status?id=${orderId}`, { cache: 'no-store' })).json();
        if (r.paid) return this.unlock(r.token, r.giftId);
        if (r.error) break;
      } catch {}
      await sleep(2000);
    }
    if (!this.unlocked && !quiet && this.dialog.open) $('pay-status').textContent = 'Payment not received yet. If you already paid, tap “I have paid” to check again';
  }

  unlock(token, giftId) {
    this.token = token;
    this.unlocked = true;
    this.giftId = giftId || this.giftId;
    if (!this.qr) sessionStorage.setItem(KEY, token);
    sessionStorage.removeItem(PENDING);
    document.body.classList.remove('locked');
    if (this.dialog.open) this.dialog.close();
    this.onUnlock?.();
  }
}
