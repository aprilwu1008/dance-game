// 鏡頭與 MediaPipe 姿勢偵測。影像只在瀏覽器裡處理。
const PKG = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const STALL = 2000; // 毫秒：這麼久沒有新畫面就當作鏡頭中斷

export class PoseTracker {
  constructor(video) {
    this.video = video;
    this.landmarks = null;
    this.lastFrame = -1;
    this.recoveries = 0;
    this.cost = 0; // 每次偵測花的毫秒數
    this.nextAt = 0;
    this.dark = false;
    this.thumb = document.createElement('canvas');
    this.thumb.width = this.thumb.height = 16;
    this.thumb2d = this.thumb.getContext('2d', { willReadFrequently: true });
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
  }
  loadModel() {
    this.loading ??= this.#load().catch((e) => {
      this.loading = null;
      throw Object.assign(new Error(`model: ${e.message}`), { name: 'ModelError' });
    });
    return this.loading;
  }
  async #load(delegate) {
    const { FilesetResolver, PoseLandmarker } = await import(`${PKG}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${PKG}/wasm`);
    const create = (type) => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: type }, runningMode: 'VIDEO', numPoses: 1,
    });
    this.delegate = delegate ?? 'GPU';
    this.model = await create(this.delegate).catch((e) => {
      if (delegate) throw e;
      this.delegate = 'CPU';
      return create('CPU');
    });
  }
  // 每個遊戲畫格呼叫一次；鏡頭有新畫面才偵測，回傳是否有更新
  update() {
    const v = this.video, now = performance.now();
    const frame = v.requestVideoFrameCallback ? this.frames : v.currentTime;
    if (!this.model || !this.stream || v.readyState < 2 || frame === this.lastFrame || now < this.nextAt) return false;
    if (!v.requestVideoFrameCallback) this.frameAt = now;
    this.lastFrame = frame;
    try {
      this.landmarks = this.model.detectForVideo(v, now).landmarks[0] ?? null;
    } catch (e) {
      // 手機顯示晶片出狀況時，改用 CPU 重來一次
      this.landmarks = null;
      this.model = null;
      if (this.delegate === 'CPU') throw e;
      this.loading = this.#load('CPU');
      this.loading.catch((x) => { this.error = Object.assign(x, { name: 'ModelError' }); });
      return true;
    }
    const cost = performance.now() - now;
    this.frameAt = performance.now(); // 第一次偵測可能卡好幾秒，不能算成鏡頭中斷
    this.cost = this.cost ? this.cost * 0.9 + cost * 0.1 : cost;
    // 偵測太慢的手機，至少留一半時間給畫面，才不會整頁卡住
    this.nextAt = now + Math.min(cost, 200) * 2;
    if (now > (this.lightAt ?? 0)) { this.lightAt = now + 700; this.#checkLight(); }
    return true;
  }
  #checkLight() {
    this.thumb2d.drawImage(this.video, 0, 0, 16, 16);
    const d = this.thumb2d.getImageData(0, 0, 16, 16).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    this.light = sum / 256;
    this.dark = this.light < 28;
  }
}
