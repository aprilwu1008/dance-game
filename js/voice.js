// 老師的聲音。手機要求第一句話在點按鈕的當下說，之後才允許自動開口。
const synth = globalThis.speechSynthesis;
const ZH = [/^zh[-_](TW|Hant)/i, /^cmn[-_].*(TW|Hant)/i, /^(zh|cmn)/i];

export function chooseVoice(voices) {
  for (const re of ZH) {
    const v = voices.find((x) => re.test(x.lang) && !/HK|yue/i.test(x.lang));
    if (v) return v;
  }
  return null;
}

export class Voice {
  constructor(onTalk) {
    this.onTalk = onTalk; // 說話時把音樂壓低
    this.enabled = true;
    this.silent = false; // 不朗讀，只留看字的時間
    this.muted = false;
    this.busyUntil = 0;
  }
  get supported() { return !!synth; }
  get busy() { return performance.now() < this.busyUntil; }

  // chatter：可有可無的應援，老師正在講話時就略過，不打斷教學
  say(text, { chatter = false, now = false } = {}) {
    if (!text || (chatter && this.busy)) return false;
    this.log?.push(text);
    // 有些手機不會回報「講完了」，用字數估時間，避免音樂一直被壓低
    const ms = 700 + text.length * 210;
    this.busyUntil = performance.now() + ms;
    clearTimeout(this.done);
    if (!this.enabled || this.silent || this.muted) return false;
    this.onTalk(true);
    this.done = setTimeout(() => this.#finish(), ms + 1500);
    if (!synth) return false;
    const u = (this.current = new SpeechSynthesisUtterance(text)); // 保留參照，避免被回收而中斷
    const v = chooseVoice(synth.getVoices());
    if (v) u.voice = v;
    u.lang = v?.lang.replace('_', '-') ?? 'zh-TW'; // 找不到清單也照樣講，交給系統選
    u.rate = 1.1;
    u.onend = u.onerror = () => { if (this.current === u) this.#finish(); };
    clearTimeout(this.next);
    if (now) { synth.resume(); synth.speak(u); return true; }
    // cancel 後立刻 speak，部分手機會把新的一句也吃掉，所以隔一下
    const wait = synth.speaking || synth.pending ? 80 : 0;
    if (wait) synth.cancel();
    this.next = setTimeout(() => { synth.resume(); synth.speak(u); }, wait);
    return true;
  }
  #finish() {
    clearTimeout(this.done);
    this.busyUntil = 0;
    this.onTalk(false);
  }
  // 靜音：馬上停止朗讀，但保留看字的時間
  setMuted(on) {
    this.muted = on;
    if (!on || !this.current) return;
    const until = this.busyUntil;
    this.stop();
    this.busyUntil = until;
  }
  stop() {
    clearTimeout(this.next);
    this.current = null;
    if (!this.silent) synth?.cancel();
    this.#finish();
  }
}
