// 〈アイドル〉YOASOBI：音樂與影片由 YouTube 官方播放器播放，這裡只有評分用的姿勢時間表。
// 左右是畫面上的左右（照鏡子跳）；null = 鏡頭抓不準，不評分。姿勢格式見 moves.js。
import { NEUTRAL, lerpPose } from './moves.js';

export const VIDEO_ID = 'FzikkyaJ4nQ';
export const VIDEO_END = 24.55;
export const VIDEO_PASS = 0.55; // 節奏快，及格線比入門曲低

const CLOSED = [5, 5, 5, 5], WIDE = [20, 20, 20, 20], ANY = [null, null, null, null];
const key = (t, cue, arms, legs = ANY, lean = 0) => ({ t, cue, pose: [...arms, ...legs, lean, 0] });

export const PARTS = [
  { id: 'v1', name: '頭上畫拱', from: 0.1, to: 5.45, tip: '雙手在頭上圍成拱形，接著一手托臉，再轉一圈把手打開',
    keys: [
      key(0.6, '雙手舉到頭上', [145, 220, 145, 220], CLOSED, 4),
      key(1.64, '托臉，右腳踏出', [25, 200, 25, -95], [5, 5, 25, 25]),
      key(2.36, '換左腳踏出', [25, 200, 25, -95], [25, 25, 5, 5]),
      key(3.8, '雙手遮臉', [30, 205, 30, 205]),
      key(5.24, '轉完，手打開', [92, 92, 92, 92]),
    ] },
  { id: 'v2', name: '噓一聲', from: 5.4, to: 9.8, tip: '右手叉腰，左手放嘴邊，接著雙手往左、往右甩',
    keys: [
      key(5.85, '右手叉腰，左手放嘴邊', [35, 200, 45, -45], CLOSED),
      key(6.32, '右腳往旁邊點', [45, 205, 45, -45], [5, 5, 26, 26]),
      key(7.04, '手往左上甩', [100, 150, null, null]),
      key(7.4, '手往右甩', [null, null, 65, 90]),
      key(9.2, '手往左邊推', [80, 90, null, null]),
      key(9.56, '左手往上帶', [80, 145, null, null]),
    ] },
  { id: 'v3', name: '展翅', from: 9.75, to: 13.3, tip: '手往兩側打開，往上舉直，轉一圈後停在大大張開',
    keys: [
      key(10.1, '手往兩側打開', [65, 65, 65, 65]),
      key(10.64, '雙手舉直', [172, 182, 172, 182]),
      key(11, '往下打開', [60, 60, 60, 60]),
      key(12.2, '轉完，手打平', [90, 90, 90, 90]),
      key(12.8, '停住', [90, 90, 90, 90], CLOSED),
    ] },
  { id: 'v4', name: '遮臉比手勢', from: 13.25, to: 17.25, tip: '雙腳打開，左手橫放、右手遮臉，再把雙手收到胸前比手勢',
    keys: [
      key(13.88, '左手橫放，右手遮臉', [25, -95, 25, 195], WIDE),
      key(14.5, '停住', [25, -95, 25, 195], WIDE),
      key(15.32, '雙手在胸前比手勢', [45, -115, 45, -115], WIDE),
      key(16.76, '左手舉起，右手叉腰', [40, 170, 50, -55], WIDE),
      key(17.12, '雙手舉到頭旁邊', [105, 165, 105, 190], WIDE),
    ] },
  { id: 'v5', name: '跳開指天', from: 17.2, to: 21.3, tip: '雙手往外打開，擺到右上方，再左手叉腰、右手指天',
    keys: [
      key(17.84, '雙手往外打開', [110, 110, 108, 108], [24, 24, 24, 24]),
      key(19.1, '雙手擺到右上方', [null, null, 72, 172], WIDE, 4),
      key(20, '左手叉腰，右手指天', [45, -45, 165, 178], WIDE),
      key(20.8, '右手收到臉前比 YA', [45, -45, 42, 212], WIDE),
    ] },
  { id: 'v6', name: '愛心收尾', from: 21.2, to: VIDEO_END, tip: '右手往外畫，轉一圈，最後胸前比愛心、右腳往後勾',
    keys: [
      key(21.68, '右手往外伸直', [45, -75, 88, 88], WIDE),
      key(22.04, '雙手打開', [75, 75, 88, 88], [22, 22, 22, 22]),
      key(23.9, '胸前比愛心，右腳勾起', [70, -105, 70, -105], [5, 5, -12, 92]),
      key(24.2, '停住', [70, -105, 70, -105], [5, 5, -12, 92]),
    ] },
];
export const KEYS = PARTS.flatMap((p) => p.keys.map((k) => ({ ...k, part: p.id })));

export const fillPose = (pose) => pose.map((v, i) => v ?? NEUTRAL[i]);
// 模擬玩家用：某個時間點的姿勢
export function videoPose(t) {
  const next = KEYS.findIndex((k) => k.t >= t);
  if (next === 0) return fillPose(KEYS[0].pose);
  if (next < 0) return fillPose(KEYS.at(-1).pose);
  const a = KEYS[next - 1], b = KEYS[next];
  return lerpPose(fillPose(a.pose), fillPose(b.pose), Math.max(0, 1 - (b.t - t) / Math.min(0.3, b.t - a.t)));
}
export const nearestKey = (t, reach) => KEYS.reduce((best, k) => (Math.abs(k.t - t) <= reach && (!best || Math.abs(k.t - t) < Math.abs(best.t - t)) ? k : best), null);
