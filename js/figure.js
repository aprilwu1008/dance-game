// 示範小人：臉、頭髮、衣服，以及看得懂的手勢。單位是身高（約 1），y 往下為正。
import { skeleton } from './moves.js';

const INK = 0x1c1a27, SKIN = 0xffd9b8, TOP = 0xfffaf0, SHORTS = 0x453c6b, HAIR = 0x5b3a34, SHOE = 0xfffaf0, PINK = 0xff4f8b, BLUSH = 0xff9d8f;
export const LEFT = 0xffd43b, RIGHT = 0x7fdcff;
const EDGE = 0.011;
// 手要放的位置（相對胸口，叉腰則相對髖部；x 以左手為準，右手左右相反）與手指方向
const SPOTS = {
  heart: { x: -0.068, y: 0.095 },
  cheek: { x: -0.072, y: -0.03, dir: [0.1, -1] },
  kiss: { x: -0.045, y: 0, dir: [0.35, -1] },
  chin: { x: -0.035, y: 0.012, dir: [0.3, -1] },
  you: { x: -0.085, y: 0.045, dir: [0, -1] },
  clap: { x: 0, y: 0, dir: [0, -1] }, // 位置見 placeHands
  ya: { x: -0.07, y: -0.01, dir: [-0.1, -1] },
  hip: { from: 'Hip', x: -0.045, y: -0.045, dir: [0.5, 1] },
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const unit = ([x, y]) => { const n = Math.hypot(x, y) || 1; return [x / n, y / n]; };
const turnBy = ([x, y], deg) => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [x * c - y * s, x * s + y * c]; };

// 把手移到指定位置，手肘不動；只影響畫面，不影響評分用的角度
export function placeHands(j, hands) {
  const out = { ...j };
  // 拍手：以兩手中間為準，往身體外側移一點，才不會和臉疊在一起
  const mid = mix(j.lWr, j.rWr, 0.5), away = mid[0] > j.chest[0] ? 0.05 : -0.05;
  [['l', 1], ['r', -1]].forEach(([k, m], i) => {
    const h = hands?.[i], spot = SPOTS[h?.spot];
    if (!spot || !h.w) return;
    const from = spot.from ? j[k + spot.from] : j.chest;
    const to = h.shape === 'clap' ? [mid[0] + away - m * (0.02 + h.gap * 0.062), mid[1]] : [from[0] + spot.x * m, from[1] + spot.y];
    out[`${k}Wr`] = mix(j[`${k}Wr`], to, h.w);
  });
  return out;
}

// body：量測出來的動作（idol-motion.js 的 bodyAt）；沒有時由姿勢角度推算
export function drawFigure(g, pose, cx, floor, size, { pulse = 0, hands = null, body = null } = {}) {
  const j = placeHands(body?.j ?? skeleton(pose), hands);
  const bob = pulse * 0.015;
  const P = ([x, y], up) => ({ x: cx + x * size, y: floor + (y + (up ? bob : 0)) * size });
  const rad = ((pose[10] ?? 0) * Math.PI) / 180;
  const facing = body?.facing ?? Math.cos(rad), side = body?.side ?? Math.sin(rad);
  const face = body?.face ?? { turn: facing, side, nod: 0, tilt: 0 };
  const dot = (p, r, c, up) => { const q = P(p, up); g.fillStyle(c).fillCircle(q.x, q.y, r * size); };
  const poly = (pts, c, up) => g.fillStyle(c).fillPoints(pts.map((p) => P(p, up)), true);
  const oval = (p, rx, ry, c, up) => { const q = P(p, up); g.fillStyle(c).fillEllipse(q.x, q.y, rx * 2 * size, ry * 2 * size, 24); };
  // 兩端粗細不同的肢段
  const limb = (a, b, ra, rb, c, up) => {
    const [ux, uy] = unit([b[0] - a[0], b[1] - a[1]]);
    poly([[a[0] - uy * ra, a[1] + ux * ra], [b[0] - uy * rb, b[1] + ux * rb], [b[0] + uy * rb, b[1] - ux * rb], [a[0] + uy * ra, a[1] - ux * ra]], c, up);
    dot(a, ra, c, up); dot(b, rb, c, up);
  };
  // 先畫一圈深色外框，再畫顏色，關節才不會有接縫
  const outlined = (parts, up) => {
    for (const [a, b, ra, rb] of parts) limb(a, b, ra + EDGE, rb + EDGE, INK, up);
    for (const [a, b, ra, rb, c] of parts) limb(a, b, ra, rb, c, up);
  };

  const { head, chest } = j;
  const heart = !!hands && hands.every((h) => h?.shape === 'heart' && h.w > 0.6);
  const roll = [Math.cos(face.tilt), Math.sin(face.tilt)];
  const at = (x, y) => [head[0] + x * roll[0] - y * roll[1], head[1] + x * roll[1] + y * roll[0]];
  // 側身時離鏡頭遠的那隻手，和背對時的雙手，要畫在身體後面
  const behind = (k) => facing < -0.25 || (Math.abs(side) > 0.6 && k === (side > 0 ? 'r' : 'l'));
  drawArms('lr'.split('').filter(behind));
  oval(at(0, 0.004), 0.1 + EDGE, 0.106 + EDGE, INK, 1);
  outlined([[at(-0.062, 0.02), at(-0.066, 0.082), 0.034, 0.026, HAIR], [at(0.062, 0.02), at(0.066, 0.082), 0.034, 0.026, HAIR]], 1);
  oval(at(0, 0.004), 0.1, 0.106, HAIR, 1);

  // 腿、鞋子、短褲
  const legs = [['l', -1, LEFT], ['r', 1, RIGHT]];
  if (side > 0) legs.reverse(); // 離鏡頭近的腳後畫
  for (const [k, m, c] of legs) {
    const hip = j[`${k}Hip`], kn = j[`${k}Kn`], an = j[`${k}An`];
    const d = unit([an[0] - kn[0], an[1] - kn[1]]);
    const toe = body?.toes[k === 'l' ? 0 : 1] ?? (d[1] < 0.3 ? [0, 1] : [d[1] * m * facing, -d[0] * m]);
    outlined([[hip, kn, 0.045, 0.034, c], [kn, an, 0.034, 0.026, c]]);
    outlined([[an, [an[0] + toe[0] * 0.05, an[1] + toe[1] * (body ? 0.03 : 0.05)], 0.027, 0.022, SHOE]]);
    outlined([[hip, mix(hip, kn, 0.36), 0.05, 0.05, SHORTS]]);
  }
  // 上衣
  const waist = mix(j.hip, chest, 0.3);
  const w = 0.066 * facing, thick = 0.03 + 0.016 * (1 - Math.abs(facing)); // 側身時也有厚度
  const shirt = [j.lSh, j.rSh, [waist[0] + w, waist[1]], [j.rHip[0], j.rHip[1] - 0.02], [j.lHip[0], j.lHip[1] - 0.02], [waist[0] - w, waist[1]]];
  const edge = (o, c) => shirt.forEach((p, i) => limb(p, shirt[(i + 1) % shirt.length], thick + o, thick + o, c, i < 2));
  edge(EDGE, INK); poly(shirt, TOP, 1); edge(0, TOP);
  limb([j.lHip[0], j.lHip[1] - 0.004], [j.rHip[0], j.rHip[1] - 0.004], 0.032, 0.032, SHORTS);
  if (facing > 0) poly([[chest[0] - 0.045 * facing, chest[1] - 0.028], [chest[0] + 0.045 * facing, chest[1] - 0.028], [chest[0], chest[1] + 0.022]], SHORTS, 1);
  limb(mix(chest, head, 0.1), mix(chest, head, 0.5), 0.026, 0.026, facing > 0 ? SKIN : HAIR, 1);

  // 臉：轉身時五官跟著移動，背對時只看到頭髮
  if (face.turn > -0.1) {
    const f = (x, y) => at(x * face.turn + face.side * 0.05, y + face.nod * 0.05);
    oval(f(0, 0.012), 0.08 * (0.55 + 0.45 * face.turn), 0.084, SKIN, 1);
    for (const m of [-1, 1]) {
      oval(f(m * 0.032, 0.014), 0.0095, 0.0145, INK, 1);
      dot(f(m * 0.032 + 0.003, 0.009), 0.0038, TOP, 1);
      oval(f(m * 0.05, 0.036), 0.013, 0.008, BLUSH, 1);
    }
    const smile = [-1, -0.5, 0, 0.5, 1].map((t) => f(t * 0.02, 0.046 + (1 - t * t) * 0.012));
    for (let i = 0; i < 4; i++) limb(smile[i], smile[i + 1], 0.0042, 0.0042, INK, 1);
    const fringe = [];
    for (let a = 180; a <= 360; a += 15) fringe.push(at(Math.cos((a * Math.PI) / 180) * 0.092, 0.006 + Math.sin((a * Math.PI) / 180) * 0.1));
    fringe.push(f(0.074, 0.012), f(0.05, -0.022), f(0.018, -0.03), f(-0.012, -0.014), f(-0.048, -0.028), f(-0.074, 0.012));
    poly(fringe, HAIR, 1);
  }

  // 手臂和手畫在最上面，才看得到手勢
  if (heart) { armLimbs(['l', 'r']); drawHeart(chest); return; }
  drawArms('lr'.split('').filter((k) => !behind(k)));
  if (hands?.[0]?.hit && hands[0].w > 0.5) drawClap(mix(j.lWr, j.rWr, 0.5));

  function armLimbs(which) {
   for (const [k, c] of [['l', LEFT], ['r', RIGHT]]) if (which.includes(k)) {
    outlined([[j[`${k}Sh`], j[`${k}El`], 0.037, 0.031, c], [j[`${k}El`], j[`${k}Wr`], 0.031, 0.025, c]], 1);
   }
  }
  function drawArms(which) {
   armLimbs(which);
   [['l', 1], ['r', -1]].forEach(([k, m], i) => {
    if (!which.includes(k)) return;
    const h = hands?.[i], wr = j[`${k}Wr`], el = j[`${k}El`];
    const palm = body?.palms[i];
    let dir = unit(palm && Math.hypot(...palm) > 0.25 ? palm : [wr[0] - el[0], wr[1] - el[1]]);
    const aim = SPOTS[h?.spot]?.dir;
    if (h?.shape === 'clap') dir = unit(mix(dir, [-m * h.gap * 0.5, -1], h.w)); // 分開時手掌往外倒
    else if (aim) dir = unit(mix(dir, unit([aim[0] * m, aim[1]]), h.w));
    const inward = pose[i * 2 + 1];
    const shape = h && h.w > 0.5 ? h.shape : !body && inward < -25 && inward > -85 ? 'fist' : 'open'; // 叉腰時握拳
    drawHand(wr, dir, m * (facing < 0 ? -1 : 1), shape);
   });
  }

  function drawHand(wr, dir, m, shape) {
    const palm = [wr[0] + dir[0] * 0.026, wr[1] + dir[1] * 0.026];
    const finger = (deg, len, r = 0.0105) => { const v = turnBy(dir, deg); return [palm, [palm[0] + v[0] * len, palm[1] + v[1] * len], r, r, SKIN]; };
    const parts = [[wr, palm, 0.022, shape === 'open' ? 0.027 : 0.031, SKIN]];
    if (shape === 'open') parts.push(finger(-27, 0.062), finger(-9, 0.071), finger(9, 0.071), finger(27, 0.062), finger(68 * m, 0.05, 0.012));
    if (shape === 'clap') parts.push([palm, [palm[0] + dir[0] * 0.07, palm[1] + dir[1] * 0.07], 0.024, 0.017, SKIN]);
    if (shape === 'point') parts.push(finger(0, 0.088, 0.0125));
    if (shape === 'you') parts.push([[palm[0], palm[1] - 0.004], palm, 0.0165, 0.0165, SKIN]); // 指向鏡頭：只看得到指尖
    if (shape === 'ya') parts.push(finger(-17, 0.09, 0.0125), finger(17, 0.09, 0.0125));
    outlined(shape === 'you' ? parts.slice(0, 1) : parts, 1);
    if (shape === 'you') outlined(parts.slice(1), 1);
  }
  // 拍到的瞬間，手的周圍放射短線
  function drawClap([x, y]) {
    for (const deg of [-75, -45, -15, 15, 45, 75]) {
      const a = (deg * Math.PI) / 180, p = (r) => [x + Math.sin(a) * r, y - 0.05 - Math.cos(a) * r];
      outlined([[p(0.105), p(0.15), 0.008, 0.008, LEFT]], 1);
    }
  }
  // 兩隻手各彎成半顆心，中間透出粉紅色；旁邊再飄一顆小愛心，縮小時也認得出來
  function drawHeart(c) {
    const mid = [c[0], c[1] + 0.066], k = 0.0052;
    const half = (m, s) => Array.from({ length: 9 }, (_, i) => heartAt(mid, m * (i / 8) * Math.PI, s));
    const both = (s) => [...half(1, s), ...half(-1, s).reverse()];
    poly(both(k), PINK, 1);
    const parts = [];
    for (const [m, wr] of [[-1, j.lWr], [1, j.rWr]]) {
      const h = half(m, k);
      for (let i = 0; i < 8; i++) parts.push([h[i], h[i + 1], 0.0165, 0.0165, SKIN]);
      parts.push([wr, h[5], 0.022, 0.018, SKIN]);
    }
    outlined(parts, 1);
    limb(heartAt(mid, 0, k), [mid[0], mid[1] - 0.048], 0.003, 0.003, INK, 1); // 兩手指尖相碰的線
    const beat = 1 + 0.12 * Math.sin(performance.now() / 140);
    const up = [c[0] + 0.175, c[1] - 0.17];
    const small = (s) => Array.from({ length: 20 }, (_, i) => heartAt(up, (i / 20) * Math.PI * 2, s));
    poly(small(0.0044 * beat), TOP, 1); poly(small(0.0033 * beat), PINK, 1);
  }
  function heartAt([x, y], a, s) {
    return [x + 16 * Math.sin(a) ** 3 * s, y - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * s];
  }
}
