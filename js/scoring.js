import { BONES, LIMBS, NEUTRAL, isLeg } from './moves.js';

// MediaPipe Pose 的關節編號
export const LM = {
  head: 0, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
  lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28,
};
const VISIBLE = 0.5;
export const PASS = 0.65;

export const angleDiff = (a, b) => ((a - b + 540) % 360 + 360) % 360 - 180;

// 回傳 8 個肢段的角度；看不清楚的肢段是 null。
export function limbAngles(landmarks, width, height) {
  if (!landmarks) return null;
  return BONES.map(([a, b], i) => {
    const p = landmarks[LM[a]], q = landmarks[LM[b]];
    if ((p.visibility ?? 1) < VISIBLE || (q.visibility ?? 1) < VISIBLE) return null;
    // 鏡頭原圖中玩家的左邊在畫面右側，所以左側肢段往外是 x 變大
    const out = (q.x - p.x) * width * (LIMBS[i][0] === 'L' ? 1 : -1);
    return (Math.atan2(out, (q.y - p.y) * height) * 180) / Math.PI;
  });
}

// 左右不同的肢段（例如單腳點地）加重計分，做反邊才會被抓到
const partner = (i) => i ^ 2;
const limbWeight = (target, i) => {
  const uneven = target[partner(i)] == null ? 0 : Math.abs(angleDiff(target[i], target[partner(i)]));
  return 0.15
    + Math.min(1, Math.abs(angleDiff(target[i], NEUTRAL[i])) / 60)
    + 1.5 * Math.min(1, isLeg(i) ? Math.max(0, uneven - 10) / 15 : uneven / 90);
};

function limbScore(err, i) {
  const [full, zero] = isLeg(i) ? [14, 30] : [20, 60];
  return Math.max(0, Math.min(1, (zero - Math.abs(err)) / (zero - full)));
}

// 比對一個瞬間。離站姿越遠的肢段權重越高，站著不動就拿不到分數。
export function matchPose(target, angles, upperOnly = false) {
  let sum = 0, weight = 0;
  const limbs = LIMBS.map((_, i) => {
    if (target[i] == null || (upperOnly && isLeg(i))) return null;
    const w = limbWeight(target, i);
    const seen = angles?.[i] != null;
    // 手看不到算沒做到；腳偶爾被擋住則不計
    if (!seen && isLeg(i) && angles) return null;
    const s = seen ? limbScore(angleDiff(target[i], angles[i]), i) : 0;
    sum += s * w; weight += w;
    return { score: s, actual: seen ? angles[i] : null, target: target[i], weight: w };
  });
  return { score: weight ? sum / weight : 0, weight, limbs };
}

const BEFORE = 0.2, AFTER = 0.35; // 秒：拍點前後可接受的範圍

export class Judge {
  constructor(bpm, upperOnly) {
    this.before = (BEFORE * bpm) / 60;
    this.after = (AFTER * bpm) / 60;
    this.upperOnly = upperOnly;
    this.events = [];
  }
  add(beat, target, move) {
    this.events.push({ beat, target, move, best: matchPose(target, null, this.upperOnly) });
  }
  feed(beat, angles) {
    if (!angles) return;
    for (const e of this.events) {
      if (beat < e.beat - this.before || beat > e.beat + this.after) continue;
      const m = matchPose(e.target, angles, this.upperOnly);
      if (m.score >= e.best.score) e.best = m;
    }
  }
  // 取出已經過了判定時間的拍點
  settle(beat) {
    const done = this.events.filter((e) => beat > e.beat + this.after);
    if (done.length) this.events = this.events.filter((e) => beat <= e.beat + this.after);
    return done;
  }
}

export function average(events) {
  let s = 0, w = 0;
  for (const e of events) { s += e.best.score * e.best.weight; w += e.best.weight; }
  return w ? s / w : 0;
}

const PART = { U: '手臂', F: '前臂', T: '大腿', S: '小腿' };

// 找出一組拍點裡最需要修正的肢段，轉成一句白話。
export function advice(events) {
  const loss = new Map();
  for (const e of events) {
    e.best.limbs.forEach((l, i) => {
      if (!l || l.score > 0.7) return;
      const r = (d) => (d * Math.PI) / 180;
      const item = l.actual == null
        ? { key: `${i}:hide`, text: `${side(i)}手要讓鏡頭看得到` }
        : direction(i, Math.sin(r(l.target)) - Math.sin(r(l.actual)), Math.cos(r(l.actual)) - Math.cos(r(l.target)));
      const cur = loss.get(item.key) ?? { text: item.text, v: 0 };
      cur.v += (1 - l.score) * l.weight;
      loss.set(item.key, cur);
    });
  }
  return [...loss.values()].sort((a, b) => b.v - a.v)[0]?.text ?? '';
}
// 剛跳完的這一拍要不要馬上糾正：整體不及格，或有一隻手腳明顯做錯
export function mistake(event, bar) {
  const { score, limbs } = event.best;
  const wrong = limbs.some((l) => l && l.score < 0.25 && l.weight >= 0.6);
  return score < bar || wrong ? advice([event]) : '';
}
const side = (i) => (LIMBS[i][0] === 'L' ? '左' : '右');
function direction(i, out, up) {
  if (isLeg(i)) return { key: `${i}:${out > 0}`, text: out > 0 ? `${side(i)}腳再打開一點` : `${side(i)}腳收回來一點` };
  // 高低差夠明顯就先講高低，比「往內往外」好懂
  const dir = Math.abs(up) >= Math.min(0.35, Math.abs(out)) ? (up > 0 ? '再往上' : '再往下') : (out > 0 ? '再往外' : '再往內');
  return { key: `${i}:${dir}`, text: `${side(i)}${PART[LIMBS[i][1]]}${dir}一點` };
}
