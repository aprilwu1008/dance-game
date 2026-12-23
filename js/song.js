// 原創舞曲，全部用 Web Audio 即時合成；換 BPM 不會變調。
const LOUD = 0.8, DUCKED = 0.4;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

// 每個八拍兩小節，和弦成對輪替
const CHORDS = {
  A: [[[45, [60, 64, 67]], [50, [60, 66, 69]]], [[45, [60, 64, 67]], [52, [59, 62, 68]]]],
  B: [[[41, [57, 60, 64]], [43, [59, 62, 67]]], [[40, [59, 62, 67]], [45, [60, 64, 69]]]],
  C: [[[45, [60, 64, 67]], [41, [57, 60, 64]]], [[48, [60, 64, 67]], [43, [59, 62, 67]]]],
};
// [十六分音符位置, 音高, 長度]，每個八拍 32 格
const MELODY = {
  A: [[[10, 72, 2], [12, 76, 2], [14, 74, 4], [26, 69, 2], [28, 72, 3]], [[10, 72, 2], [12, 76, 2], [14, 79, 4], [26, 76, 2], [28, 74, 2], [30, 71, 2]]],
  B: [
    [[0, 76, 3], [3, 76, 3], [6, 74, 2], [8, 72, 4], [12, 69, 2], [14, 72, 2], [16, 74, 3], [19, 74, 3], [22, 72, 2], [24, 71, 4], [28, 67, 2], [30, 71, 2]],
    [[0, 79, 3], [3, 79, 3], [6, 76, 2], [8, 74, 4], [12, 71, 2], [14, 74, 2], [16, 72, 2], [18, 74, 2], [20, 76, 4], [24, 69, 6]],
  ],
  C: [[[0, 81, 6], [8, 79, 6], [16, 76, 6], [24, 74, 6]], [[0, 79, 6], [8, 76, 6], [16, 74, 4], [20, 76, 4], [24, 79, 8]]],
};

export class Song {
  constructor() {
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    const loud = ctx.createGain(), limit = ctx.createDynamicsCompressor();
    // 最後一關柔性壓縮：放大音量又不破音
    const soft = (this.output = ctx.createWaveShaper());
    soft.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 1.6) * 0.97);
    comp.threshold.value = -20; comp.ratio.value = 4;
    loud.gain.value = 1.5;
    limit.threshold.value = -3; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.1;
    this.master.connect(comp).connect(loud).connect(limit).connect(soft).connect(ctx.destination);
    this.master.gain.value = LOUD;
    // 旋律共用的回音
    this.echo = ctx.createDelay(1);
    const fb = ctx.createGain(), wet = ctx.createGain();
    fb.gain.value = 0.3; wet.gain.value = 0.25;
    this.echo.connect(fb).connect(this.echo);
    this.echo.connect(wet).connect(this.master);
    const noise = (this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate));
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  // 必須在點擊事件裡呼叫，iOS 才會出聲
  unlock() {
    // iPhone 靜音鍵會關掉 Web Audio；宣告成「播放媒體」就不受影響
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch { /* 舊版不支援 */ } }
    else if (/iPhone|iPad|iPod/.test(navigator.userAgent)) this.#silentLoop();
    return this.ctx.resume();
  }
  // 舊版 iOS：循環播放一段無聲音檔，效果同上
  #silentLoop() {
    if (!this.keeper) {
      const rate = 8000, wav = new DataView(new ArrayBuffer(44 + rate));
      const str = (at, s) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
      str(0, 'RIFF'); wav.setUint32(4, 36 + rate, true); str(8, 'WAVEfmt '); wav.setUint32(16, 16, true);
      wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true); wav.setUint32(28, rate, true);
      wav.setUint16(32, 1, true); wav.setUint16(34, 8, true); str(36, 'data'); wav.setUint32(40, rate, true);
      for (let i = 0; i < rate; i++) wav.setUint8(44 + i, 128);
      this.keeper = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
      this.keeper.loop = true;
    }
    this.keeper.play().catch(() => {});
  }
  releaseSession() {
    if (navigator.audioSession) { try { navigator.audioSession.type = 'auto'; } catch { /* 舊版不支援 */ } }
    this.keeper?.pause();
  }
  get silent() { return this.ctx.state !== 'running'; }

  // getEight(i) 回傳第 i 個八拍的配樂段落，回傳 null 就收尾
  start(bpm, getEight) {
    this.stop();
    this.bpm = bpm;
    this.getEight = getEight;
    this.step = 0;
    this.out = this.ctx.createGain();
    this.out.connect(this.master);
    this.t0 = this.ctx.currentTime + 0.25;
    this.echo.delayTime.value = (60 / bpm) * 0.75;
    this.timer = setInterval(() => this.#schedule(), 40);
    this.#schedule();
  }
  stop() {
    clearInterval(this.timer);
    this.timer = null;
    if (!this.out) return;
    const out = this.out, t = this.ctx.currentTime;
    out.gain.setTargetAtTime(0, t, 0.04);
    setTimeout(() => out.disconnect(), 400);
    this.out = null;
  }
  // 耳朵聽到的目前拍數（從 0 開始）
  beat() {
    const lag = this.ctx.outputLatency || this.ctx.baseLatency || 0;
    return ((this.ctx.currentTime - lag - this.t0) * this.bpm) / 60;
  }
  pause() { return this.ctx.suspend(); }
  resume() { return this.ctx.resume(); }
  // 不能朗讀時的提示音：go = 換你跳、good = 稱讚、hint = 看文字
  cue(kind) {
    if (this.silent) return;
    const notes = { go: [76, 76, 83], good: [72, 76, 79, 84], hint: [79] }[kind];
    const keep = this.out;
    this.out = this.master;
    notes.forEach((n, i) => this.#tone(this.ctx.currentTime + 0.02 + i * 0.09, n, 0.16, 'triangle', 0.5, 6000));
    this.out = keep;
  }
  duck(on) { this.ducked = on; this.#level(); }
  setMuted(on) { this.muted = on; this.#level(); }
  #level() { this.master.gain.setTargetAtTime(this.muted ? 0 : this.ducked ? DUCKED : LOUD, this.ctx.currentTime, 0.05); }

  #schedule() {
    const len = 15 / this.bpm;
    while (this.t0 + this.step * len < this.ctx.currentTime + 0.2) {
      const t = this.t0 + this.step * len;
      const eight = Math.floor(this.step / 32), s = this.step % 32;
      const music = this.getEight(eight);
      if (!music) { this.#ending(t); clearInterval(this.timer); return; }
      this.#play(music, eight, s, t, len);
      this.step++;
    }
  }
  #play(music, eight, s, t, len) {
    const q = s % 4;
    if (music === 'I') {
      if (q === 0) this.#kick(t, 0.7);
      if (q === 2) this.#hat(t, 0.12, 0.03);
      if (s >= 16 && q === 0) { this.#clap(t, 0.4); this.#tone(t, 81, len, 'square', 0.2, 4000); }
      return;
    }
    const soft = music === 'C';
    if (soft ? s % 16 === 0 || s % 16 === 10 : q === 0) this.#kick(t, 0.9);
    if (s % 8 === 4) this.#clap(t, soft ? 0.3 : 0.5);
    if (q === 2) this.#hat(t, 0.2, music === 'B' ? 0.12 : 0.04);
    else if (!soft) this.#hat(t, 0.06, 0.025);
    if (s >= 28 && eight % 4 === 0) this.#clap(t, 0.12 + (s - 28) * 0.08);

    const [root, chord] = CHORDS[music][eight % 2][s >> 4];
    const b = s % 16;
    if (music === 'B') { if (b % 2 === 0) this.#tone(t, b % 4 ? root + 12 : root, len * 1.6, 'sawtooth', 0.24, 2000); }
    else if ([0, 3, 6, 10, 12].includes(b)) this.#tone(t, b === 6 || b === 12 ? root + 12 : root, len * 2, 'sawtooth', 0.26, 1800);
    const stabs = music === 'B' ? [2, 6, 10, 14] : soft ? [0] : [3, 6, 11];
    if (stabs.includes(b)) for (const n of chord) this.#tone(t, n, soft ? len * 14 : len * 1.3, 'sawtooth', soft ? 0.09 : 0.12, soft ? 1800 : 3600);
    for (const [at, n, l] of MELODY[music][eight % 2]) {
      if (at === s) this.#tone(t, n, l * len * 0.95, music === 'C' ? 'triangle' : 'square', music === 'C' ? 0.3 : music === 'A' ? 0.17 : 0.2, 4500, true);
    }
  }
  #ending(t) {
    this.#kick(t, 1); this.#clap(t, 0.6); this.#hat(t, 0.35, 0.7);
    for (const n of [45, 57, 64, 69, 72, 76]) this.#tone(t, n, 1.6, 'sawtooth', 0.07, 2400, true);
  }
  #env(t, dur, vol) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    g.connect(this.out);
    return g;
  }
  #tone(t, note, dur, type, vol, cutoff, echo) {
    const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.#env(t, dur + 0.08, vol);
    o.type = type; o.frequency.value = hz(note);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(cutoff * 0.4, t + dur);
    o.connect(f).connect(g);
    if (echo) g.connect(this.echo);
    o.start(t); o.stop(t + dur + 0.1);
  }
  #kick(t, vol) {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    o.connect(this.#env(t, 0.28, vol * 0.75)); o.start(t); o.stop(t + 0.3);
    this.#noise(t, 0.03, vol * 0.35, 'bandpass', 1200); // 敲擊聲，小喇叭也聽得到拍點
  }
  #noise(t, dur, vol, type, freq) {
    const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    n.buffer = this.noise; f.type = type; f.frequency.value = freq;
    n.connect(f).connect(this.#env(t, dur, vol)); n.start(t, Math.random() * 0.2, dur + 0.05);
  }
  #hat(t, vol, dur) { this.#noise(t, dur, vol, 'highpass', 8000); }
  #clap(t, vol) { for (const d of [0, 0.012, 0.025]) this.#noise(t + d, 0.13, vol, 'bandpass', 1700); }
}
