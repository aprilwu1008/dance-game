// Phaser 舞台：一半是示範的老師，一半是玩家的鏡頭畫面與骨架。
import { BONES, NEUTRAL, isLeg } from './moves.js';
import { LEFT, RIGHT, drawFigure } from './figure.js';
import { LM } from './scoring.js';

const INK = 0x1c1a27, CREAM = 0xfff3dc;
export const COLORS = { I: 0x2f6f62, A: 0xf0563d, B: 0xd6337c, C: 0x2f6f62 };
const FONT = '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';
const BAR = 56; // 影片上方放標題和按鈕的高度
const SEEK = 44; // 影片進度條的高度
const MIN_CLIP = 200; // YouTube 規定的最小播放器尺寸
const sideColor = (i) => (i % 4 < 2 ? LEFT : RIGHT);

export class Stage extends Phaser.Scene {
  constructor(video, clipBox, seekBar) {
    super('stage');
    this.seekBar = seekBar;
    this.video = video;
    this.clipBox = clipBox;
    this.mode = 'demo'; // 影片模式的版面，見 stack()
    this.steps = false; // 下方有切換片段的按鈕
    this.clip = false; // 示範區改放 YouTube 影片
    // 由流程控制的畫面狀態
    this.view = { pose: NEUTRAL, color: COLORS.I, count: '', title: '', sub: '', next: null, score: null, player: null, pulse: 0 };
  }
  create() {
    this.bg = this.add.graphics();
    const text = (style = {}) => this.add.text(0, 0, '', { fontFamily: FONT, fontStyle: 'bold', color: '#fff3dc', ...style });
    this.countText = text({ color: '#1c1a27' }).setOrigin(0.5).setAlpha(0.2);
    this.g = this.add.graphics();
    this.titleText = text();
    this.subText = text();
    this.nextText = text().setOrigin(0, 0.5);
    this.scoreText = text().setOrigin(0, 0);
    this.noteText = text({ color: '#1c1a27' }).setOrigin(0.5);
    this.fixText = text({ color: '#1c1a27' }).setOrigin(0.5);
    this.popText = text({ align: 'center' }).setOrigin(0.5).setAlpha(0);
    this.color = Phaser.Display.Color.IntegerToColor(this.view.color);
    this.scale.on('resize', () => this.layout());
    this.layout();
    this.onReady?.();
  }
  layout() {
    const W = this.scale.width, H = this.scale.height, dpr = window.__dpr;
    this.wide = W > H;
    this.coach = this.wide ? { x: 0, y: 0, w: W / 2, h: H } : { x: 0, y: 0, w: W, h: H * (this.menu ? 0.38 : 0.5) };
    this.me = this.wide ? { x: W / 2, y: 0, w: W / 2, h: H } : { x: 0, y: H * 0.5, w: W, h: H * 0.5 };
    if (this.clip && !this.menu) this.stack(W, H, dpr);
    const u = (this.u = Math.min(this.coach.w, this.coach.h * 1.1) / 100);
    const pad = u * 4;
    this.titleText.setFontSize(u * 9).setPosition(pad, pad * 0.8);
    this.subText.setFontSize(u * 4.4).setPosition(pad, pad * 0.8 + u * 12).setWordWrapWidth(this.coach.w - pad * 2, true);
    this.countText.setFontSize(u * 72).setPosition(this.coach.w / 2, this.coach.h * 0.56);
    this.nextText.setFontSize(u * 4.6);
    this.scoreText.setFontSize(u * 8).setPosition(this.me.x + pad, this.me.y + pad);
    this.popText.setFontSize(u * 11).setPosition(this.me.x + this.me.w / 2, this.me.y + this.me.h * (this.steps ? 0.72 : 0.86));
    this.placeClip(dpr);
    const s = this.video.parentElement.style;
    s.left = `${this.me.x / dpr}px`; s.top = `${this.me.y / dpr}px`;
    s.width = `${this.me.w / dpr}px`; s.height = `${this.me.h / dpr}px`;
  }
  // 影片模式的三種版面（上／下）：
  // demo 看示範：影片／小人　turn 分段學習：小人／鏡頭（不放影片）　full 跳整首：影片／鏡頭（小人在角落）
  stack(W, H, dpr) {
    const { coach, me } = this, min = MIN_CLIP * dpr, seek = SEEK * dpr;
    const bar = BAR * dpr;
    if (this.mode === 'turn') {
      if (!this.wide) {
        coach.h = H * 0.52;
        Object.assign(me, { y: coach.h, h: H - coach.h });
      }
      const foot = this.wide ? 60 * dpr : 0; // 橫拿時下面有切換片段的按鈕
      this.seekAt = { x: 0, y: coach.h - seek - foot, w: coach.w };
      this.band = { x: 0, y: bar, w: coach.w, h: coach.h - bar - seek - foot };
      return;
    }
    if (!this.wide) {
      coach.h = bar + seek + Math.max(min, (H - bar - seek) * (this.mode === 'full' ? 0.5 : 0.56));
      Object.assign(me, { y: coach.h, h: H - coach.h });
    }
    this.film = { x: 0, y: bar, w: coach.w, h: coach.h - bar - seek };
    this.seekAt = { x: 0, y: coach.h - seek, w: coach.w };
    const line = this.wide ? 0 : 38 * dpr; // 直拿時，小人上面留一行說明
    this.band = { ...me, y: me.y + line, h: me.h - line };
    if (this.mode === 'full') {
      const h = Math.min(me.h * 0.55, 170 * dpr), w = h * 0.8, gap = 10 * dpr;
      this.band = { x: me.x + me.w - w - gap, y: me.y + me.h - h - gap, w, h };
    }
  }
  // YouTube 規定播放器不能被遮住：標題放影片上方，說明放影片下方（橫拿時在標題右邊）
  placeClip(dpr) {
    const on = this.clip && !this.menu;
    this.clipBox.classList.toggle('off', !on || this.mode === 'turn');
    this.seekBar.hidden = !on;
    if (!on) return;
    this.titleText.setFontSize(21 * dpr).setPosition(16 * dpr, 14 * dpr);
    this.scoreText.setFontSize(21 * dpr).setPosition(this.me.x + 16 * dpr, this.me.y + (this.wide ? 14 : 8) * dpr);
    this.subText.setFontSize((this.wide ? 15 : 17) * dpr);
    this.subAt = null;
    if (this.mode === 'full') this.popText.setX((this.me.x + this.band.x) / 2); // 不蓋到角落的小人
    const s = this.clipBox.style;
    const f = this.film, b = this.seekBar.style;
    const inset = 24; // 避開手機邊緣的返回手勢
    b.left = `${this.seekAt.x / dpr + inset}px`; b.top = `${this.seekAt.y / dpr}px`; b.width = `${this.seekAt.w / dpr - inset * 2}px`;
    if (this.mode !== 'turn') Object.assign(s, { left: `${f.x / dpr}px`, top: `${f.y / dpr}px`, width: `${f.w / dpr}px`, height: `${f.h / dpr}px` });
  }
  // 說明接在分數（橫拿時是標題）右邊，寬度跟著變
  placeSub() {
    const dpr = window.__dpr, { wide, me, coach } = this, before = wide ? this.titleText : this.scoreText;
    const x = before.text ? before.x + before.width + 14 * dpr : before.x;
    const y = before.y + (wide ? -4 : 2) * dpr, w = (wide ? coach.w : me.x + me.w) - x - 12 * dpr;
    if (this.subAt === `${x} ${y} ${w}`) return;
    this.subAt = `${x} ${y} ${w}`;
    this.subText.setPosition(x, y).setWordWrapWidth(w, true);
  }
  update(_, dt) {
    this.onFrame?.(dt);
    this.draw(dt);
  }
  pop(message, good, stay = false) {
    this.popText.setText(message).setAlpha(1).setScale(0.6).setAngle(-3);
    this.popText.setStroke('#1c1a27', this.u * 2.4).setColor(good ? '#ffd43b' : '#fff3dc');
    this.tweens.killTweensOf(this.popText);
    this.tweens.add({ targets: this.popText, scale: 1, duration: 180, ease: 'Back.out' });
    if (!stay) this.tweens.add({ targets: this.popText, alpha: 0, delay: 1300, duration: 250 });
  }
  burst() {
    for (let i = 0; i < 26; i++) {
      const r = this.add.rectangle(this.me.x + this.me.w / 2, this.me.y + this.me.h * 0.5, this.u * 3, this.u * 1.6, [LEFT, RIGHT, CREAM, COLORS.A][i % 4]);
      const a = (i / 26) * Math.PI * 2;
      const d = this.u * Phaser.Math.Between(25, 55);
      this.tweens.add({ targets: r, x: r.x + Math.cos(a) * d, y: r.y + Math.sin(a) * d + this.u * 12, angle: 400, alpha: 0, duration: 1100, ease: 'Cubic.out', onComplete: () => r.destroy() });
    }
  }

  draw(dt) {
    const v = this.view, { coach, u, g, bg } = this;
    const to = Phaser.Display.Color.IntegerToColor(v.color);
    const k = Math.min(1, dt / 180);
    this.color.setTo(...['red', 'green', 'blue'].map((c) => this.color[c] + (to[c] - this.color[c]) * k));
    bg.clear().fillStyle(this.color.color).fillRect(coach.x, coach.y, coach.w, coach.h);
    const clip = this.clip && !this.menu;
    const floorY = coach.h * (v.next ? 0.83 : 0.9);
    if (!clip) bg.fillStyle(INK, 0.28).fillEllipse(coach.w / 2, floorY + u, u * (54 + v.pulse * 5), u * 9);

    set(this.titleText, v.title); set(this.subText, v.sub); set(this.countText, clip ? '' : v.count);
    this.countText.setScale(1 + v.pulse * 0.06);
    set(this.scoreText, v.score == null ? '' : String(v.score));
    if (clip) this.placeSub();
    this.subText.setStroke('#1c1a27', clip && this.mode !== 'demo' ? 4 * window.__dpr : 0); // 疊在鏡頭上也看得清楚

    g.clear();
    const top = this.subText.text ? this.subText.y + this.subText.height : u * 6;
    const size = Math.min((floorY - top - u * 2) * 0.8, coach.w * 0.72);
    if (!clip) this.figure(g, v.pose, coach.w / 2, floorY, size, v.pulse);
    else if (this.mode !== 'full') this.guide(g, v.pose);

    if (v.next) {
      const h = u * 13, w = Math.min(coach.w - u * 8, u * 62), x = u * 4, y = coach.h - h - u * 2;
      g.fillStyle(INK, 0.88).fillRoundedRect(x, y, w, h, u * 2);
      g.fillStyle(CREAM, 0.35).fillRect(x + h, y + h - u * 1.6, (w - h - u * 3) * v.next.progress, u * 0.7);
      this.figure(g, v.next.pose, x + h * 0.55, y + h * 0.92, h * 0.76, 0);
      set(this.nextText, `下一個：${v.next.name}`);
      this.nextText.setPosition(x + h + u, y + h * 0.46);
    } else set(this.nextText, '');

    if (v.player && (!clip || this.mode !== 'demo')) this.player(g, v.player);
    if (clip && this.mode === 'full') this.guide(g, v.pose);
    if (!clip) set(this.noteText, '');
    this.fix(g);
  }
  // 跳錯時的即時提醒，寫在鏡頭畫面下緣
  fix(g) {
    const { fixText: n, me } = this, dpr = window.__dpr, now = performance.now(), f = this.view.fix;
    set(n, f && now < f.until && !this.menu ? f.text : '');
    if (!n.text) return;
    n.setFontSize((this.wide ? 18 : 20) * dpr);
    const w = n.width + 22 * dpr, h = n.height + 12 * dpr, y = me.y + me.h - 36 * dpr;
    const x = this.clip && this.mode === 'full' ? (me.x + this.band.x) / 2 : me.x + me.w / 2;
    g.fillStyle(INK).fillRoundedRect(x - w / 2 - 2 * dpr, y - h / 2 - 2 * dpr, w + 4 * dpr, h + 4 * dpr, h * 0.34);
    g.fillStyle(CREAM).fillRoundedRect(x - w / 2, y - h / 2, w, h, h * 0.3);
    n.setPosition(x, y);
  }

  // 影片模式的小人
  guide(g, pose) {
    const { band, bg } = this, full = this.mode === 'full';
    if (full) g.fillStyle(this.color.color, 0.9).fillRoundedRect(band.x, band.y, band.w, band.h, band.h * 0.08);
    else if (this.mode === 'demo') bg.fillStyle(this.color.color).fillRect(this.me.x, this.me.y, this.me.w, this.me.h);
    // 手往上舉直約是身高的 1.17 倍，要留得下；腳下也留空間，不貼著底邊
    const tall = Math.min(band.h * 0.75, band.w / (full ? 0.86 : 1.05));
    const free = band.h - tall * 1.18;
    const cx = band.x + band.w / 2, ground = band.y + band.h - Math.max(band.h * 0.115, free * 0.4);
    if (!full) bg.fillStyle(INK, 0.28).fillEllipse(cx, ground, tall * 0.62, tall * 0.08);
    this.figure(g, pose, cx, ground, tall, 0, this.view.hands, this.view.body);
    this.note(g, cx, ground - tall * 1.18, tall);
  }
  // 細節動作的文字：小人頭上放得下就放頭上，不然放右邊；角落的小人放在框的上面
  note(g, cx, top, tall) {
    const { band, noteText: n } = this, dpr = window.__dpr, full = this.mode === 'full';
    set(n, this.view.note ?? '');
    if (!n.text) return;
    n.setFontSize((full ? 16 : 18) * dpr);
    const w = n.width + 20 * dpr, h = n.height + 10 * dpr, right = band.x + band.w;
    let x = cx, y = top - h * 0.6;
    if (full) { x = right - w / 2; y = band.y - h / 2 - 6 * dpr; }
    else if (y - h / 2 < band.y) { x = Math.min(cx + tall * 0.56 + w / 2, right - w / 2 - 8 * dpr); y = top + tall * 0.12; }
    g.fillStyle(LEFT).fillRoundedRect(x - w / 2, y - h / 2, w, h, h * 0.3);
    n.setPosition(x, y);
  }
  // 玩家左側的手腳是黃色，右側是藍色
  figure(g, pose, cx, floor, size, pulse, hands, body) { drawFigure(g, pose, cx, floor, size, { pulse, hands, body }); }
  bone(g, a, b, thick, color) {
    for (const [t, c] of [[thick * 1.35, INK], [thick, color]]) {
      g.lineStyle(t, c).lineBetween(a[0], a[1], b[0], b[1]);
      g.fillStyle(c).fillCircle(a[0], a[1], t / 2).fillCircle(b[0], b[1], t / 2);
    }
  }

  // 鏡頭以高度填滿，和 CSS 的影片位置一致
  toScreen(lm, vw, vh) {
    const s = this.me.h / vh;
    return [this.me.x + this.me.w / 2 + (0.5 - lm.x) * vw * s, this.me.y + lm.y * this.me.h];
  }
  player(g, { landmarks, width, height, match, sim }) {
    const { me, u } = this;
    if (sim) g.fillStyle(0x34313f).fillRect(me.x, me.y, me.w, me.h);
    if (!landmarks) return;
    const pt = (name) => this.toScreen(landmarks[LM[name]], width, height);
    const inside = ([x, y]) => x > me.x && x < me.x + me.w && y > me.y && y < me.y + me.h;
    BONES.forEach(([a, b], i) => {
      const seen = Math.min(landmarks[LM[a]].visibility ?? 1, landmarks[LM[b]].visibility ?? 1) >= 0.5;
      const p = pt(a), q = pt(b);
      if (!seen || !inside(p) || !inside(q)) return;
      const limb = match?.limbs[i];
      const off = limb && limb.score < 0.5;
      this.bone(g, p, q, off ? u * 0.8 : u * 2.2, off ? CREAM : sideColor(i));
      if (!off) return;
      // 沒到位的肢段，用虛線畫出應該在的位置
      const len = Math.max(Math.hypot(q[0] - p[0], q[1] - p[1]), u * (isLeg(i) ? 14 : 9));
      const r = (limb.target * Math.PI) / 180, side = i % 4 < 2 ? -1 : 1;
      for (let d = 0; d <= len; d += u * 2.6) {
        const x = p[0] + side * Math.sin(r) * d, y = p[1] + Math.cos(r) * d;
        if (inside([x, y])) g.fillStyle(INK).fillCircle(x, y, u * 1.2).fillStyle(sideColor(i)).fillCircle(x, y, u * 0.85);
      }
    });
  }
}
function set(t, s) { if (t.text !== s) t.setText(s); }

export function createStage(video, clipBox, seekBar) {
  const size = () => { window.__dpr = Math.min(window.devicePixelRatio || 1, 3); return [innerWidth * window.__dpr, innerHeight * window.__dpr].map(Math.round); };
  const [width, height] = size();
  const stage = new Stage(video, clipBox, seekBar);
  const ready = new Promise((r) => { stage.onReady = r; });
  const game = new Phaser.Game({
    type: Phaser.CANVAS, // WebGL 在 iPhone 上沒有邊緣平滑，小人會有鋸齒
    parent: 'stage', transparent: true, banner: false, audio: { noAudio: true },
    scale: { mode: Phaser.Scale.NONE, width, height, zoom: 1 / window.__dpr }, scene: stage,
  });
  addEventListener('resize', () => { const [w, h] = size(); game.scale.setZoom(1 / window.__dpr); game.scale.resize(w, h);
    // Phaser 會留下舊的顯示尺寸，轉向或網址列收合後畫面會變形
    Object.assign(game.canvas.style, { width: `${innerWidth}px`, height: `${innerHeight}px` });
  });
  return ready.then(() => stage);
}
