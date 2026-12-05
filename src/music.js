// 音乐：music/ 文件夹里有歌就按顺序放；没有就用内置的八音盒，
// 用 Web Audio 现场合成两首公版圣诞歌（Jingle Bells、We Wish You a Merry Christmas）。
// 同时输出一个 0~1 的音量值，给粒子跟着节奏闪。

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// [音高(MIDI), 拍数]，0 = 休止
const JINGLE = {
  name: 'Jingle Bells (music box)',
  bpm: 132,
  beatsPerBar: 4,
  melody: [
    [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2],
    [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4],
    [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5],
    [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2],
    [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2],
    [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4],
    [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5],
    [67, 1], [67, 1], [65, 1], [62, 1], [60, 4],
  ],
  // 每小节的低音根音
  bass: [48, 48, 48, 48, 53, 48, 55, 55, 48, 48, 48, 48, 53, 48, 55, 48],
  bells: true,
};

const WISH = {
  name: 'We Wish You a Merry Christmas (music box)',
  bpm: 150,
  beatsPerBar: 3,
  pickup: 1,
  melody: [
    [62, 1],
    [67, 1], [67, 0.5], [69, 0.5], [67, 0.5], [66, 0.5],
    [64, 1], [64, 1], [64, 1],
    [69, 1], [69, 0.5], [71, 0.5], [69, 0.5], [67, 0.5],
    [66, 1], [62, 1], [62, 1],
    [71, 1], [71, 0.5], [72, 0.5], [71, 0.5], [69, 0.5],
    [67, 1], [64, 1], [62, 0.5], [62, 0.5],
    [64, 1], [69, 1], [66, 1],
    [67, 2], [0, 1],
  ],
  bass: [43, 48, 45, 50, 47, 52, [48, 50], 43],
  bells: false,
};

const SONGS = [JINGLE, WISH];

export class Music {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.tracks = [];       // 用户的歌（URL）
    this.trackIndex = 0;
    this.songIndex = 0;
    this.level = 0;
    this.onChange = () => {};
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.addEventListener('ended', () => this.next());
    this._timer = null;
  }

  // 必须在用户点击后调用
  init() {
    if (this.ctx) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.master.connect(this.analyser);
    this.analyser.connect(ctx.destination);
    this._buf = new Uint8Array(this.analyser.fftSize);

    // 简易混响：给八音盒加一点空间感
    this.synthBus = ctx.createGain();
    this.synthBus.gain.value = 0.55;
    const verb = ctx.createConvolver();
    verb.buffer = makeImpulse(ctx, 2.4);
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.synthBus.connect(this.master);
    this.synthBus.connect(verb);
    verb.connect(wet);
    wet.connect(this.master);

    this.mediaSrc = ctx.createMediaElementSource(this.audio);
    this.mediaSrc.connect(this.master);

    // 音效走单独的总线，音乐暂停时也能响
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.8;
    this.sfxBus.connect(this.analyser);
    this.sfxBus.connect(verb);

    // 录屏用的音频出口
    this.streamDest = ctx.createMediaStreamDestination();
    this.analyser.connect(this.streamDest);

    this._noise = makeNoise(ctx);
    this._longNoise = makeNoise(ctx, 2.5);
  }

  // ---------- 音效 ----------
  sfx(kind, pan = 0, idx = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const at = ctx.currentTime + 0.01;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(this.sfxBus);

    if (kind === 'launch') {
      // 升空的"咻——"
      const src = ctx.createBufferSource();
      src.buffer = this._longNoise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 6;
      bp.frequency.setValueAtTime(600, at);
      bp.frequency.exponentialRampToValueAtTime(3200, at + 0.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.12, at + 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.0);
      src.connect(bp).connect(g).connect(panner);
      src.start(at);
      src.stop(at + 1.05);
    } else if (kind === 'boom') {
      // 爆炸：低沉的一声 + 之后噼里啪啦
      const src = ctx.createBufferSource();
      src.buffer = this._longNoise;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, at);
      lp.frequency.exponentialRampToValueAtTime(120, at + 1.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.9, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
      src.connect(lp).connect(g).connect(panner);
      src.start(at);
      src.stop(at + 1.7);
      for (let k = 0; k < 14; k++) {
        const t0 = at + 0.35 + Math.random() * 1.2;
        const c = ctx.createBufferSource();
        c.buffer = this._noise;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 3000 + Math.random() * 4000;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.0001, t0);
        cg.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.06, t0 + 0.003);
        cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
        c.connect(hp).connect(cg).connect(panner);
        c.start(t0, Math.random() * 0.2);
        c.stop(t0 + 0.06);
      }
    } else if (kind === 'note') {
      // 画圈长树：树往上长，一路响音阶，一个比一个高（五声音阶）
      const scale = [67, 69, 72, 74, 76, 79, 81, 84, 86];
      const m = scale[Math.min(idx, scale.length - 1)];
      for (const [mul, amp] of [[1, 0.16], [2, 0.05], [3.01, 0.02]]) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = mtof(m) * mul;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(amp, at + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
        o.connect(g).connect(panner);
        o.start(at);
        o.stop(at + 1.7);
      }
    } else if (kind === 'sparkle') {
      // 许愿：五声音阶一路往上的铃音
      const notes = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93];
      notes.forEach((m, k) => {
        const t0 = at + k * 0.09;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = mtof(m);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.8);
        o.connect(g).connect(panner);
        o.start(t0);
        o.stop(t0 + 1.9);
      });
    } else if (kind === 'chime') {
      // 变形时一串上行的铃声
      const notes = [76, 79, 83, 88];
      notes.forEach((m, k) => {
        const t0 = at + k * 0.07;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = mtof(m);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.08, t0 + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
        o.connect(g).connect(panner);
        o.start(t0);
        o.stop(t0 + 1.5);
      });
    }
  }

  names = new Map(); // 临时网址 → 原文件名

  setTracks(urls) {
    const wasSynth = !this.tracks.length;
    this.tracks = urls;
    if (this.trackIndex >= urls.length) this.trackIndex = 0;
    if (this.ctx && this.enabled && wasSynth && urls.length) this.play();
  }

  get usingSynth() {
    return this.tracks.length === 0;
  }

  get title() {
    if (!this.enabled) return '';
    if (this.usingSynth) return '♪ ' + SONGS[this.songIndex].name;
    const url = this.tracks[this.trackIndex];
    // 网上版加的歌是临时网址（看不出名字），用原文件名
    const name = (this.names.get(url) || decodeURIComponent(url.split('/').pop())).replace(/\.[^.]+$/, '');
    return '♪ ' + name;
  }

  async play() {
    if (!this.ctx) this.init();
    await this.ctx.resume();
    this.enabled = true;
    this._stopSynth();
    if (this.usingSynth) {
      this.audio.pause();
      this._startSynth();
    } else {
      this.audio.src = this.tracks[this.trackIndex];
      try {
        await this.audio.play();
      } catch {
        // 格式不支持就跳下一首
        if (this.tracks.length > 1) return this.next();
      }
    }
    this.onChange();
  }

  pause() {
    this.enabled = false;
    this.audio.pause();
    this._stopSynth();
    this.onChange();
  }

  toggle() {
    return this.enabled && this.ctx ? this.pause() : this.play();
  }

  next() {
    if (this.usingSynth) this.songIndex = (this.songIndex + 1) % SONGS.length;
    else this.trackIndex = (this.trackIndex + 1) % this.tracks.length;
    if (this.enabled) this.play();
    else this.onChange();
  }

  // 每帧调用，返回平滑后的音量 0~1
  updateLevel() {
    if (!this.analyser || !this.enabled) {
      this.level *= 0.9;
      return this.level;
    }
    this.analyser.getByteTimeDomainData(this._buf);
    let sum = 0;
    for (let i = 0; i < this._buf.length; i++) {
      const v = (this._buf[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.min(1, Math.sqrt(sum / this._buf.length) * 4);
    this.level = rms > this.level ? rms : this.level * 0.9;
    return this.level;
  }

  // ---------- 八音盒合成 ----------
  _startSynth() {
    const song = SONGS[this.songIndex];
    const events = buildEvents(song);
    const spb = 60 / song.bpm;
    const total = events.length ? Math.max(...events.map((e) => e.t + e.d)) + 2 : 8;
    let start = this.ctx.currentTime + 0.15;
    let cursor = 0;
    let loops = 0;

    const tick = () => {
      const horizon = this.ctx.currentTime + 0.2;
      while (true) {
        const ev = events[cursor];
        const at = start + ev.t * spb;
        if (at > horizon) break;
        this._voice(ev, at, spb);
        cursor++;
        if (cursor >= events.length) {
          cursor = 0;
          start += total * spb;
          loops++;
          // 每首放两遍后换下一首
          if (loops >= 2) {
            this.songIndex = (this.songIndex + 1) % SONGS.length;
            const delay = Math.max(0, (start - this.ctx.currentTime) * 1000);
            clearInterval(this._timer);
            this._timer = setTimeout(() => this.enabled && this.usingSynth && this.play(), delay);
            return;
          }
        }
      }
    };
    this._timer = setInterval(tick, 25);
    tick();
  }

  _stopSynth() {
    clearInterval(this._timer);
    clearTimeout(this._timer);
    this._timer = null;
  }

  _voice(ev, at, spb) {
    const ctx = this.ctx;
    if (ev.kind === 'bell') return this._sleighBell(at);
    if (!ev.m) return;
    const f = mtof(ev.m);
    const out = ctx.createGain();
    out.connect(this.synthBus);

    if (ev.kind === 'lead') {
      // 八音盒/钟琴：基音 + 几个泛音，快速起音、指数衰减
      const partials = [[1, 0.5], [2, 0.18], [3.01, 0.07], [4.2, 0.04]];
      const dur = Math.max(1.2, ev.d * spb * 2.2);
      out.gain.setValueAtTime(0.0001, at);
      out.gain.exponentialRampToValueAtTime(0.32, at + 0.006);
      out.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      for (const [mul, amp] of partials) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f * mul;
        g.gain.setValueAtTime(amp, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur / mul);
        o.connect(g).connect(out);
        o.start(at);
        o.stop(at + dur + 0.05);
      }
    } else {
      // 低音：柔和的三角波
      const dur = ev.d * spb * 0.95;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      out.gain.setValueAtTime(0.0001, at);
      out.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
      out.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(out);
      o.start(at);
      o.stop(at + dur + 0.05);
    }
  }

  _sleighBell(at) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.06, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    src.connect(hp).connect(g).connect(this.synthBus);
    src.start(at);
    src.stop(at + 0.2);
  }
}

function buildEvents(song) {
  const events = [];
  let t = 0;
  for (const [m, d] of song.melody) {
    events.push({ t, d, m, kind: 'lead' });
    t += d;
  }
  const off = song.pickup || 0;
  song.bass.forEach((b, bar) => {
    const barStart = off + bar * song.beatsPerBar;
    const parts = Array.isArray(b) ? b : [b];
    const len = song.beatsPerBar / parts.length;
    parts.forEach((m, i) => {
      // 4/4 拍的低音每小节弹两下（第 1、3 拍）
      const hits = song.beatsPerBar === 4 && parts.length === 1 ? [0, 2] : [0];
      const d = song.beatsPerBar === 4 && parts.length === 1 ? 2 : len;
      for (const h of hits) events.push({ t: barStart + i * len + h, d, m, kind: 'bass' });
    });
    // 雪橇铃：每半拍一下
    if (song.bells) for (let k = 0; k < song.beatsPerBar * 2; k++) events.push({ t: barStart + k * 0.5, d: 0.25, kind: 'bell' });
  });
  return events.sort((a, b) => a.t - b.t);
}

function makeImpulse(ctx, seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}

function makeNoise(ctx, seconds = 0.3) {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
