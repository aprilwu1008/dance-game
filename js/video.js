// YouTube 官方嵌入播放器的包裝。選了 YouTube 歌曲才會載入。
const fail = (message) => Object.assign(new Error(message), { name: 'VideoError' });
let api;
function loadApi() {
  api ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { api = null; reject(fail('youtube api')); };
    document.head.append(s);
  });
  return api;
}

export class Clip {
  constructor(box) { this.box = box; }
  load(videoId) {
    this.ready ??= this.#create(videoId).catch((e) => { this.ready = null; this.box.replaceChildren(); throw e; });
    return this.ready;
  }
  async #create(videoId) {
    const YT = await loadApi();
    const slot = document.createElement('div');
    this.box.replaceChildren(slot);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(fail('youtube timeout')), 20000);
      this.player = new YT.Player(slot, {
        host: 'https://www.youtube-nocookie.com', videoId, width: '100%', height: '100%',
        playerVars: { controls: 0, playsinline: 1, rel: 0, disablekb: 1, fs: 0 },
        events: {
          onReady: () => { clearTimeout(timer); this.setMuted(!!this.muted); resolve(); },
          onError: (e) => { clearTimeout(timer); this.error = fail(`youtube ${e.data}`); reject(this.error); },
        },
      });
    });
  }
  // 靜音要等播放器準備好才能設定，先記著
  setMuted(on) { this.muted = on; if (this.player?.mute) { if (on) this.player.mute(); else this.player.unMute(); } }
  seek(t) { this.player.seekTo(t, true); }
  get time() { return this.player.getCurrentTime(); }
  get playing() { return this.player.getPlayerState() === 1; }
  get ended() { return this.player.getPlayerState() === 0; }
  play(from, rate) {
    this.player.seekTo(from, true);
    this.player.setPlaybackRate(rate);
    this.player.playVideo();
  }
  resume() { this.player.playVideo(); }
  pause() { this.player?.pauseVideo?.(); }
}
