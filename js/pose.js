// 鏡頭與 MediaPipe 姿勢偵測。影像只在瀏覽器裡處理。
const PKG = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

// 網址加 ?ios=1 可在電腦上測 iPhone 的行為
export const IOS = new URLSearchParams(location.search).has('ios') || /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const LONG_SIDE = 384; // 送去辨識的畫面大小，再大也不會更準
const WORKER_STALL = 5000;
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
  loadModel() {
    this.loading ??= this.#startWorker(IOS ? 'CPU' : 'GPU').catch((e) => {
      this.loading = null;
      throw Object.assign(new Error(`model: ${e.message}`), { name: 'ModelError' });
    });
    return this.loading;
  }
  async #startWorker(delegate) {
    this.worker?.terminate();
    this.ready = this.busy = false;
    this.delegate = delegate;
    const code = await (await fetch(new URL('./pose-worker.js', import.meta.url))).text();
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = (this.worker = new Worker(url, { type: 'module' }));
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), 60000);
        worker.onerror = (e) => { clearTimeout(timer); reject(new Error(e.message || 'worker')); };
        worker.onmessage = ({ data }) => {
          clearTimeout(timer);
          if (data.type === 'ready') resolve(); else reject(new Error(data.message));
        };
        worker.postMessage({ type: 'load', pkg: PKG, model: MODEL, delegate });
      });
    } catch (e) {
      worker.terminate();
      if (delegate === 'GPU') return this.#startWorker('CPU');
      throw e;
    } finally { URL.revokeObjectURL(url); }
    worker.onmessage = ({ data }) => this.#receive(data);
    worker.onerror = () => this.#restart();
    this.ready = true;
  }
  #receive(data) {
    if (data.type === 'error') { this.#restart(); return; }
    this.busy = false;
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
    if (++this.restarts > 3) { this.error = Object.assign(new Error('model keeps failing'), { name: 'ModelError' }); return; }
    this.loading = this.#startWorker('CPU');
    this.loading.catch((e) => { this.loading = null; this.error = Object.assign(e, { name: 'ModelError' }); });
  }
  // 每個遊戲畫格呼叫一次：有新畫面就送去背景辨識。回傳是否收到新結果
  update() {
    const v = this.video, now = performance.now();
    if (this.busy && now - this.sentAt > WORKER_STALL) this.#restart();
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
