// Phaser 舞台：一半是示範的老師，一半是玩家的鏡頭畫面與骨架。
import { BONES, NEUTRAL, isLeg, skeleton } from './moves.js';
import { LM } from './scoring.js';

const INK = 0x1c1a27, CREAM = 0xfff3dc, LEFT = 0xffd43b, RIGHT = 0x7fdcff;
export const COLORS = { I: 0x2f6f62, A: 0xf0563d, B: 0xd6337c, C: 0x2f6f62 };
const FONT = '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';
const sideColor = (i) => (i % 4 < 2 ? LEFT : RIGHT);

export class Stage extends Phaser.Scene {
  constructor(video, clipBox) {
    super('stage');
    this.video = video;
    this.clipBox = clipBox;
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
    this.popText = text({ align: 'center' }).setOrigin(0.5).setAlpha(0);
    this.color = Phaser.Display.Color.IntegerToColor(this.view.color);
    this.scale.on('resize', () => this.layout());
    this.layout();
    this.onReady?.();
  }
  layout() {
    const W = this.scale.width, H = this.scale.height, dpr = window.__dpr;
    this.wide = W > H;
    this.coach = this.wide ? { x: 0, y: 0, w: W / 2, h: H } : { x: 0, y: 0, w: W, h: H * (this.menu ? 0.38 : this.clip ? 0.58 : 0.5) };
    const mine = this.menu || !this.clip ? 0.5 : 0.42;
    this.me = this.wide ? { x: W / 2, y: 0, w: W / 2, h: H } : { x: 0, y: H * (1 - mine), w: W, h: H * mine };
    const u = (this.u = Math.min(this.coach.w, this.coach.h * 1.1) / 100);
    const pad = u * 4;
    this.titleText.setFontSize(u * 9).setPosition(pad, pad * 0.8);
    this.subText.setFontSize(u * 4.4).setPosition(pad, pad * 0.8 + u * 12).setWordWrapWidth(this.coach.w - pad * 2, true);
    this.countText.setFontSize(u * 72).setPosition(this.coach.w / 2, this.coach.h * 0.56);
    this.nextText.setFontSize(u * 4.6);
    this.scoreText.setFontSize(u * 8).setPosition(this.me.x + pad, this.me.y + pad);
    this.popText.setFontSize(u * 11).setPosition(this.me.x + this.me.w / 2, this.me.y + this.me.h * 0.86);
    this.placeClip(dpr);
    const s = this.video.parentElement.style;
    s.left = `${this.me.x / dpr}px`; s.top = `${this.me.y / dpr}px`;
    s.width = `${this.me.w / dpr}px`; s.height = `${this.me.h / dpr}px`;
  }
  // YouTube 規定播放器不能被遮住：文字放在影片上方的橫條
  placeClip(dpr) {
    const on = this.clip && !this.menu;
    this.clipBox.classList.toggle('off', !on);
    if (!on) return;
    const bar = 120;
    this.titleText.setFontSize((this.wide ? 30 : 24) * dpr).setPosition(16 * dpr, 14 * dpr);
    this.subText.setFontSize((this.wide ? 22 : 19) * dpr).setPosition(16 * dpr, (this.wide ? 58 : 66) * dpr).setWordWrapWidth(this.coach.w - 32 * dpr, true);
    const s = this.clipBox.style;
    s.left = '0px'; s.top = `${bar}px`; s.width = `${this.coach.w / dpr}px`; s.height = `${this.coach.h / dpr - bar}px`;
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

    g.clear();
    const top = this.subText.text ? this.subText.y + this.subText.height : u * 6;
    const size = Math.min((floorY - top - u * 2) * 0.86, coach.w * 0.72);
    if (!clip) this.figure(g, v.pose, coach.w / 2, floorY, size, v.pulse);

    if (v.next) {
      const h = u * 13, w = Math.min(coach.w - u * 8, u * 62), x = u * 4, y = coach.h - h - u * 2;
      g.fillStyle(INK, 0.88).fillRoundedRect(x, y, w, h, u * 2);
      g.fillStyle(CREAM, 0.35).fillRect(x + h, y + h - u * 1.6, (w - h - u * 3) * v.next.progress, u * 0.7);
      this.figure(g, v.next.pose, x + h * 0.55, y + h * 0.92, h * 0.76, 0);
      set(this.nextText, `下一個：${v.next.name}`);
      this.nextText.setPosition(x + h + u, y + h * 0.46);
    } else set(this.nextText, '');

    if (v.player) this.player(g, v.player);
  }

  // 剪紙風人形；玩家左側的手腳是黃色，右側是藍色
  figure(g, pose, cx, floor, size, pulse) {
    const j = skeleton(pose);
    const at = (p, upper) => [cx + p[0] * size, floor + p[1] * size + (upper ? pulse * size * 0.015 : 0)];
    const thick = size * 0.075;
    const parts = [];
    for (const i of [4, 5, 6, 7]) parts.push([at(j[BONES[i][0]]), at(j[BONES[i][1]]), thick, sideColor(i)]);
    const arms = [0, 1, 2, 3].map((i) => [at(j[BONES[i][0]], 1), at(j[BONES[i][1]], 1), thick * 0.85, sideColor(i)]);
    for (const [a, b, t, c] of parts) this.bone(g, a, b, t, c);
    const body = [at(j.lSh, 1), at(j.rSh, 1), at(j.rHip), at(j.lHip)].map(([x, y]) => new Phaser.Math.Vector2(x, y));
    g.lineStyle(thick * 1.3, INK).strokePoints(body, true, true);
    for (const p of body) g.fillStyle(INK).fillCircle(p.x, p.y, thick * 0.65);
    g.fillStyle(INK).fillPoints(body, true);
    const h = at(j.head, 1);
    g.fillStyle(INK).fillCircle(h[0], h[1], size * 0.078);
    g.fillStyle(CREAM).fillCircle(h[0], h[1], size * 0.064);
    for (const [a, b, t, c] of arms) this.bone(g, a, b, t, c);
  }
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

export function createStage(video, clipBox) {
  const size = () => { window.__dpr = Math.min(window.devicePixelRatio || 1, 2); return [innerWidth * window.__dpr, innerHeight * window.__dpr].map(Math.round); };
  const [width, height] = size();
  const stage = new Stage(video, clipBox);
  const ready = new Promise((r) => { stage.onReady = r; });
  const game = new Phaser.Game({
    type: Phaser.AUTO, parent: 'stage', transparent: true, banner: false, audio: { noAudio: true },
    scale: { mode: Phaser.Scale.NONE, width, height, zoom: 1 / window.__dpr }, scene: stage,
  });
  addEventListener('resize', () => { const [w, h] = size(); game.scale.setZoom(1 / window.__dpr); game.scale.resize(w, h); });
  return ready.then(() => stage);
}
