// 〈アイドル〉分段學習用的時鐘：不放影片，改用遊戲自己的節拍，照歌曲速度推進「影片時間」。
// （YouTube 規定播放時影片要看得到，不能藏起來只放聲音。）用法和 video.js 的 Clip 相同。
const BPM = 166, BEAT = 60 / BPM; // 原曲速度
const FIRST = 0.24; // 影片裡第一拍的時間

export class PracticeClock {
  constructor(getSong) { this.getSong = getSong; this.playing = false; this.at = 0; }
  get time() { return this.playing ? this.at + this.getSong().beat() * BEAT : this.at; }
  play(t, rate = this.rate) {
    this.rate = rate;
    this.at = FIRST + Math.floor((t - FIRST) / BEAT) * BEAT; // 從整拍開始，鼓點才會對上動作
    this.playing = true;
    this.getSong().start(BPM * rate, () => 'B');
  }
  pause() {
    if (!this.playing) return;
    this.at = this.time;
    this.playing = false;
    this.getSong().stop();
  }
  seek(t) { this.at = t; }
  resume() { if (!this.playing) this.play(this.at); }
}
