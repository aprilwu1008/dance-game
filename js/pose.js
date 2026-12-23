// 鏡頭與 MediaPipe 姿勢偵測。影像只在瀏覽器裡處理。
const PKG = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

// 網址加 ?ios=1 可在電腦上測 iPhone 的行為
export const IOS = new URLSearchParams(location.search).has('ios') || /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const LONG_SIDE = 384; // 送去辨識的畫面大小，再大也不會更準
const FIRST_STALL = 25000, WORKER_STALL = 8000; // 毫秒：第一次辨識要暖機，手機省電時更慢
const START_LIMIT = 45000, DOWNLOAD_STALL = 20000;
const STALL = 2000; // 毫秒：這麼久沒有新畫面就當作鏡頭中斷

export class PoseTracker {
  constructor(video) {
    this.video = video;
    this.landmarks = null;
    this.lastFrame = -1;
    this.recoveries = 0;
    this.cost = 0; // 每次偵測花的毫秒數
    this.busy = false;
    this.restarts = 0;
    this.dark = false;
    this.shot = document.createElement('canvas');
    this.shot2d = this.shot.getContext('2d', { willReadFrequently: true });
  }
  get width() { return this.video.videoWidth || 640; }
  get height() { return this.video.videoHeight || 480; }

  async openCamera() {
    if (this.stream?.active && !this.stream.getVideoTracks()[0].muted) return;
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'InsecureContext' });
    const session = (this.session = {}); // 開到一半就離開時，用來丟掉晚到的串流
    this.stopTracks();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
    if (this.session !== session) { stream.getTracks().forEach((t) => t.stop()); return; }
    this.stream = stream;
    this.video.srcObject = stream;
    this.frameAt = performance.now();
    this.#countFrames(session);
    await this.video.play();
  }
  #countFrames(session) {
    if (!this.video.requestVideoFrameCallback) return;
    const next = () => this.video.requestVideoFrameCallback(() => {
      if (this.session !== session) return;
      this.frames = (this.frames ?? 0) + 1;
      this.frameAt = performance.now();
      next();
    });
    next();
  }
  stopTracks() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
  // 手機播語音或影片時，系統可能中斷鏡頭而且不會自己恢復，要重新開啟
  get stalled() {
    if (!this.stream) return false;
    const track = this.stream.getVideoTracks()[0];
    return track.readyState === 'ended' || track.muted || this.video.paused
      || (!this.covered && performance.now() - this.frameAt > STALL);
  }
  // 選單蓋住鏡頭時，有些手機會停止送畫面，那不算中斷
  setCovered(on) { this.covered = on; this.frameAt = performance.now(); }
  // 回傳 true 代表這次真的重開了鏡頭
  async recover() {
    if (this.recovering) return false;
    this.recovering = true;
    this.landmarks = null;
    try {
      const track = this.stream?.getVideoTracks()[0];
      // 只是被暫停的話，繼續播就好
      if (track?.readyState === 'live' && !track.muted && this.video.paused) {
        await this.video.play().catch(() => {});
        await new Promise((r) => setTimeout(r, 300));
        if (!this.stalled) return false;
      }
      this.stopTracks();
      this.recoveries++;
      await this.openCamera();
      return true;
    } finally { this.recovering = false; }
  }
  closeCamera() {
    this.session = null;
    this.stopTracks();
    this.video.srcObject = null;
    this.landmarks = null;
    this.recoveries = 0;
    this.restarts = 0;
  }
  // 依序嘗試：背景執行緒兩次，還是不行就改在主畫面辨識（可能稍微不順，但能玩）
  loadModel(onProgress) {
    this.loading ??= this.#load(onProgress).catch((e) => {
      this.loading = null;
      throw Object.assign(new Error(e.message), { name: 'ModelError' });
    });
    return this.loading;
  }
  async #load(onProgress) {
    this.bytes ??= await download(MODEL, onProgress);
    onProgress?.(1);
    const failures = [];
    for (const [delegate, inline] of [[IOS ? 'CPU' : 'GPU', false], ['CPU', false], ['CPU', true]]) {
      try { await this.#startWorker(delegate, inline); return; } catch (e) { failures.push(e.message); }
    }
    throw new Error(`start: ${[...new Set(failures)].join(' / ')}`);
  }
  async #startWorker(delegate, inline = false) {
    this.worker?.terminate();
    this.ready = this.busy = this.warm = false;
    this.delegate = delegate;
    this.inline = inline;
    let url = '', worker;
    if (inline) worker = new InlineWorker();
    else {
      const res = await fetch(new URL('./pose-worker.js', import.meta.url));
      if (!res.ok) throw new Error(`worker ${res.status}`);
      url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
      worker = new Worker(url, { type: 'module' });
    }
    this.worker = worker;
    let timer;
    try {
      await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), START_LIMIT);
        worker.onerror = (e) => reject(new Error(e.message || 'worker'));
        worker.onmessage = ({ data }) => (data.type === 'ready' ? resolve() : reject(new Error(data.message)));
        worker.postMessage({ type: 'load', pkg: PKG, model: this.bytes, delegate });
      });
    } catch (e) {
      worker.terminate();
      throw e;
    } finally { clearTimeout(timer); URL.revokeObjectURL(url); }
    worker.onmessage = ({ data }) => this.#receive(data);
    worker.onerror = () => this.#restart();
    this.ready = true;
  }
  #receive(data) {
    if (data.type === 'error') { this.#restart(); return; }
    this.busy = false;
    this.warm = true;
    if (performance.now() - (this.restartAt ?? 0) > 30000) this.restarts = 0; // 已經穩定一陣子
    this.cost = this.cost ? this.cost * 0.9 + data.cost * 0.1 : data.cost;
    if (this.recovering || !this.stream) return;
    this.landmarks = data.landmarks;
    this.fresh = true;
  }
  // 辨識卡死或出錯：只重開背景執行緒，畫面和音樂照常
  #restart() {
    if (!this.ready) return;
    this.landmarks = null;
    this.ready = false;
    this.restartAt = performance.now();
    if (++this.restarts > 4) { this.error = Object.assign(new Error('run: keeps failing'), { name: 'ModelError' }); this.loading = null; return; }
    this.loading = this.#startWorker('CPU', this.inline || this.restarts > 2); // 背景一直失敗就改在主畫面辨識
    this.loading.catch((e) => { this.loading = null; this.error = Object.assign(e, { name: 'ModelError' }); });
  }
  // 每個遊戲畫格呼叫一次：有新畫面就送去背景辨識。回傳是否收到新結果
  update() {
    const v = this.video, now = performance.now();
    if (this.busy && now - this.sentAt > (this.warm ? WORKER_STALL : FIRST_STALL)) this.#restart();
    const frame = v.requestVideoFrameCallback ? this.frames : v.currentTime;
    if (this.ready && !this.busy && this.stream && v.readyState >= 2 && v.videoWidth && frame !== this.lastFrame) {
      if (!v.requestVideoFrameCallback) this.frameAt = now;
      this.lastFrame = frame;
      this.#send(v, now);
    }
    const fresh = this.fresh;
    this.fresh = false;
    return fresh;
  }
  #send(v, now) {
    const k = Math.min(1, LONG_SIDE / Math.max(v.videoWidth, v.videoHeight));
    const width = Math.round(v.videoWidth * k), height = Math.round(v.videoHeight * k);
    if (this.shot.width !== width || this.shot.height !== height) { this.shot.width = width; this.shot.height = height; }
    this.shot2d.drawImage(v, 0, 0, width, height);
    const { data } = this.shot2d.getImageData(0, 0, width, height);
    if (now > (this.lightAt ?? 0)) { this.lightAt = now + 700; this.#checkLight(data); }
    this.busy = true;
    this.sentAt = now;
    this.worker.postMessage({ type: 'frame', buffer: data.buffer, width, height, at: now }, [data.buffer]);
  }
  #checkLight(d) {
    let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 97, n++) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    this.light = sum / n;
    this.dark = this.light < 28;
  }
}

// 下載模型：回報進度，太久沒有進度就重來，最多三次
async function download(url, onProgress) {
  let last;
  for (let tries = 0; tries < 3; tries++) {
    if (tries) await new Promise((r) => setTimeout(r, 1000 * tries));
    const stop = new AbortController();
    let timer;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), DOWNLOAD_STALL); };
    try {
      alive();
      const res = await fetch(url, { signal: stop.signal });
      if (!res.ok) throw new Error(String(res.status));
      const total = +res.headers.get('content-length') || 0, reader = res.body.getReader(), parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        alive();
        parts.push(value); got += value.length;
        if (total) onProgress?.(Math.min(1, got / total));
      }
      const bytes = new Uint8Array(got);
      parts.reduce((at, part) => { bytes.set(part, at); return at + part.length; }, 0);
      return bytes;
    } catch (e) { last = e.name === 'AbortError' ? 'timeout' : e.message; } finally { clearTimeout(timer); }
  }
  throw new Error(`download: ${last}`);
}

// 和背景執行緒用同一套訊息，但直接在主畫面執行
class InlineWorker {
  async postMessage(data) {
    try {
      if (data.type === 'load') {
        const { FilesetResolver, PoseLandmarker } = await import(`${data.pkg}/vision_bundle.mjs`);
        const model = await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${data.pkg}/wasm`), {
          baseOptions: { modelAssetBuffer: data.model.slice(), delegate: data.delegate }, runningMode: 'VIDEO', numPoses: 1,
        });
        if (this.closed) { model.close(); return; }
        this.model = model;
        this.onmessage({ data: { type: 'ready' } });
        return;
      }
      await new Promise((r) => setTimeout(r)); // 先讓這一格畫完
      if (this.closed) return;
      const t = performance.now();
      const image = new ImageData(new Uint8ClampedArray(data.buffer), data.width, data.height);
      const landmarks = this.model.detectForVideo(image, data.at).landmarks[0] ?? null;
      this.onmessage({ data: { type: 'pose', cost: performance.now() - t, landmarks } });
    } catch (e) {
      if (!this.closed) this.onmessage({ data: { type: 'error', message: String(e?.message ?? e) } });
    }
  }
  terminate() { this.closed = true; this.model?.close(); this.model = null; }
}
