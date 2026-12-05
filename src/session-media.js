// 网上版：打开的人加的照片和音乐，存在手机浏览器的 IndexedDB 里，刷新后还在。
// 每个网页标签有自己的编号（存在 sessionStorage，关掉网页就没了），只读自己编号下的文件，
// 所以同一台手机关掉网页再打开、或者换个人打开，都看不到之前的照片。
const DB = 'xmas-visitor-media';
const STORE = 'files';
const MAX_AGE = 12 * 3600e3; // 别人留下的旧文件，超过 12 小时就删掉，免得占手机空间

function sessionId() {
  // 付过款的人：用恢复码当编号，关掉网页后输入恢复码能找回照片
  const code = sessionStorage.getItem('xmas-code');
  if (code) return `R-${code}`;
  let id = sessionStorage.getItem('xmas-sid');
  if (!id) {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    sessionStorage.setItem('xmas-sid', id);
  }
  return id;
}

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = resolve;
  tx.onerror = tx.onabort = () => reject(tx.error);
});

export const sessionMedia = {
  /** 存一个文件。kind：'photo' 或 'music' */
  async save(kind, file) {
    try {
      const db = await open();
      const tx = db.transaction(STORE, 'readwrite');
      const sid = sessionId();
      tx.objectStore(STORE).put({ key: `${sid}:${Date.now()}:${Math.random()}`, sid, kind, name: file.name, type: file.type, blob: file, t: Date.now() });
      await done(tx);
      db.close();
    } catch {} // 存不了（比如无痕模式）就算了，只是刷新后要重新加
  },

  /** 读出这个网页标签自己加过的文件，顺便清掉别人留下的旧文件 */
  async load() {
    try {
      const db = await open();
      const sid = sessionId();
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const all = await new Promise((resolve, reject) => {
        const r = store.getAll();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const mine = [];
      for (const rec of all) {
        if (rec.sid === sid) mine.push(rec);
        else if (Date.now() - rec.t > (String(rec.sid).startsWith('R-') ? 30 * 864e5 : MAX_AGE)) store.delete(rec.key);
      }
      await done(tx);
      db.close();
      mine.sort((a, b) => a.t - b.t);
      return mine.map((r) => ({ kind: r.kind, file: new File([r.blob], r.name, { type: r.type }) }));
    } catch {
      return [];
    }
  },

  /** 清掉这个网页标签的文件（生成专属链接、文件已经存到服务器后用） */
  async clear() {
    try {
      const db = await open();
      const sid = sessionId();
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const keys = await new Promise((resolve) => {
        const r = store.getAll();
        r.onsuccess = () => resolve(r.result.filter((x) => x.sid === sid).map((x) => x.key));
        r.onerror = () => resolve([]);
      });
      for (const k of keys) store.delete(k);
      await done(tx);
      db.close();
    } catch {}
  },
};
