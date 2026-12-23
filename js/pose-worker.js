// 背景執行緒：只負責動作辨識，卡住也不會拖累畫面。
// 由 pose.js 讀成 blob 啟動，才會沿用頁面的 CSP；下面再擋一次，確保只能下載模型、送不出資料。
const ALLOW = ['https://cdn.jsdelivr.net/', 'https://storage.googleapis.com/'];
const check = (url, method = 'GET') => {
  if (method.toUpperCase() !== 'GET' || !ALLOW.some((a) => String(url).startsWith(a))) throw new TypeError(`blocked: ${url}`);
};
const realFetch = self.fetch.bind(self);
self.fetch = async (input, init) => {
  check(input?.url ?? input, init?.method ?? input?.method);
  return realFetch(input, init);
};
const realOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function open(method, url, ...rest) { check(url, method); return realOpen.call(this, method, url, ...rest); };

let model;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      const { FilesetResolver, PoseLandmarker } = await import(`${data.pkg}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${data.pkg}/wasm`, true);
      model = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetBuffer: data.model, delegate: data.delegate }, runningMode: 'VIDEO', numPoses: 1,
      });
      self.postMessage({ type: 'ready' });
      return;
    }
    const t = performance.now();
    const image = new ImageData(new Uint8ClampedArray(data.buffer), data.width, data.height);
    const found = model.detectForVideo(image, data.at).landmarks[0];
    self.postMessage({
      type: 'pose', cost: performance.now() - t,
      landmarks: found ? found.map(({ x, y, z, visibility }) => ({ x, y, z, visibility })) : null,
    });
  } catch (e) {
    self.postMessage({ type: 'error', message: String(e?.message ?? e) });
  }
};
