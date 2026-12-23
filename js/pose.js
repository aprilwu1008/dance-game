// 鏡頭與 MediaPipe 姿勢偵測。影像只在瀏覽器裡處理。
const PKG = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export class PoseTracker {
  constructor(video) {
    this.video = video;
    this.landmarks = null;
    this.lastFrame = -1;
    this.lastSeen = 0;
  }
  get width() { return this.video.videoWidth || 640; }
  get height() { return this.video.videoHeight || 480; }

  async openCamera() {
    if (this.stream?.active) return;
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'InsecureContext' });
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
    this.video.srcObject = this.stream;
    await this.video.play();
  }
  closeCamera() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.landmarks = null;
  }
  loadModel() {
    this.loading ??= this.#load().catch((e) => {
      this.loading = null;
      throw Object.assign(new Error(`model: ${e.message}`), { name: 'ModelError' });
    });
    return this.loading;
  }
  async #load() {
    const { FilesetResolver, PoseLandmarker } = await import(`${PKG}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${PKG}/wasm`);
    const create = (delegate) => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1,
    });
    this.model = await create('GPU').catch(() => create('CPU'));
  }
  // 每個遊戲畫格呼叫一次；鏡頭有新畫面才偵測，回傳是否有更新
  update() {
    const v = this.video;
    if (!this.model || !this.stream || v.readyState < 2 || v.currentTime === this.lastFrame) return false;
    this.lastFrame = v.currentTime;
    this.landmarks = this.model.detectForVideo(v, performance.now()).landmarks[0] ?? null;
    if (this.landmarks) this.lastSeen = performance.now();
    return true;
  }
}
