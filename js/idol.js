// 〈アイドル〉YOASOBI：音樂與影片由 YouTube 官方播放器播放，這裡只有評分用的姿勢時間表。
// 左右是畫面上的左右（照鏡子跳）；null = 鏡頭抓不準，不評分。姿勢格式見 moves.js。
import { NEUTRAL } from './moves.js';
import { poseAt } from './idol-motion.js';

export const VIDEO_ID = 'FzikkyaJ4nQ';
export const VIDEO_END = 24.55;
export const VIDEO_PASS = 0.55; // 節奏快，及格線比入門曲低

// 評分姿勢直接取自量到的動作，和示範小人一定一致。legs 為 true 時才評腿（站姿明顯、鏡頭抓得準的拍點）
const key = (t, cue, legs = false) => ({ t, cue, pose: poseAt(t, true).map((v, i) => (i >= 4 && i < 8 && !legs ? null : v)) });

export const PARTS = [
  { id: 'v1', name: '頭上畫拱', from: 0.1, to: 5.45, tip: '雙手在頭上圍成拱形，握拳托下巴、左右踏步，雙手在胸前繞圈後攤開，再轉一圈',
    keys: [
      key(0.6, '雙手舉到頭上'),
      key(1.73, '左手托下巴，右腳踏出', true),
      key(2.45, '換左腳踏出', true),
      key(3.68, '雙手往兩側攤開'),
      key(5.1, '轉完，手打開'),
    ] },
  { id: 'v2', name: '飛吻指鏡頭', from: 5.4, to: 9.8, tip: '右手叉腰，左手給一個飛吻、再指向鏡頭，接著雙手往左上、右上輪流甩',
    keys: [
      key(5.65, '右手叉腰，左手飛吻再指鏡頭'),
      key(7.07, '雙手往左上甩'),
      key(7.53, '雙手往右上甩'),
      key(7.93, '再往左上甩'),
      key(9.33, '雙手甩到左上，停住'),
    ] },
  { id: 'v3', name: '展翅', from: 9.75, to: 13.3, tip: '邊踏步邊把手往兩側打開，往上舉直，再轉一圈停在手打平',
    keys: [
      key(10.07, '手往兩側打開'),
      key(10.73, '雙手舉直'),
      key(12.3, '轉完，手打平'),
      key(12.93, '停住'),
    ] },
  { id: 'v4', name: '遮臉比愛心', from: 13.25, to: 17.15, tip: '雙腳打開，左手橫放、右手遮臉，再用雙手在胸前比愛心，最後左手從右指到左',
    keys: [
      key(13.8, '左手橫放，右手遮臉', true),
      key(14.4, '停住', true),
      key(15.27, '雙手在胸前比愛心', true),
      key(16.87, '右手叉腰，左手指到左邊', true),
    ] },
  { id: 'v5', name: '跳開指天', from: 17.1, to: 21.3, tip: '蹲下握拳捧臉，跳起來雙手舉高，到右上方拍手 3 下，再左手叉腰、右手指天、指鏡頭',
    keys: [
      key(17.33, '蹲下，雙手握拳捧臉'),
      key(17.73, '跳開，雙手舉高', true),
      key(19, '雙手在右上方拍 3 下', true),
      key(19.93, '左手叉腰，右手指天再指鏡頭', true),
    ] },
  { id: 'v6', name: '愛心收尾', from: 21.2, to: VIDEO_END, tip: '右手往外畫，雙手打開轉一圈，最後胸前比愛心、右腳往後勾',
    keys: [
      key(21.6, '右手往外伸直', true),
      key(22, '雙手打開', true),
      key(23.9, '胸前比愛心，右腳勾起', true),
      key(24.2, '停住', true),
    ] },
];
export const KEYS = PARTS.flatMap((p) => p.keys.map((k) => ({ ...k, part: p.id })));

export const fillPose = (pose) => pose.map((v, i) => v ?? NEUTRAL[i]);

// 手勢：[開始, 結束, 哪隻手（0 左 1 右）, 手形, 放的位置]，位置見 figure.js
const HANDS = [
  [1.35, 2.5, 0, 'fist', 'chin'],
  [5.45, 5.7, 0, 'open', 'kiss'], [5.8, 5.88, 0, 'point'], [6.08, 6.5, 0, 'you', 'you'], [5.6, 6.5, 1, 'fist', 'hip'],
  [14.96, 15.72, 0, 'heart', 'heart'], [14.96, 15.72, 1, 'heart', 'heart'],
  [16.05, 16.95, 0, 'point'], [16.1, 16.95, 1, 'fist', 'hip'],
  [17.28, 17.38, 0, 'fist', 'cheek'], [17.28, 17.38, 1, 'fist', 'cheek'],
  [18.5, 19.35, 0, 'clap', 'clap'], [18.5, 19.35, 1, 'clap', 'clap'],
  [19.65, 20.1, 1, 'point'], [20.3, 20.62, 1, 'you', 'you'], [20.8, 21.12, 1, 'ya', 'ya'], [19.7, 21.2, 0, 'fist', 'hip'],
  [23.7, 99, 0, 'heart', 'heart'], [23.7, 99, 1, 'heart', 'heart'],
];
// 拍手：[時間, 兩手距離 0～1]，0 是拍到。量測時兩隻手疊在一起分不開，所以另外看影片逐格記下來
const CLAP = [[18.36, 0.5], [18.42, 0], [18.62, 0], [18.77, 1], [18.9, 0], [19, 0.8], [19.1, 0], [19.42, 0]];
export const CLAP_HITS = [18.42, 18.9, 19.1];
function clapGap(t) {
  const i = CLAP.findIndex(([at]) => at >= t);
  if (i <= 0) return i ? 0 : CLAP[0][1];
  const [t0, a] = CLAP[i - 1], [t1, b] = CLAP[i];
  return a + ((b - a) * (t - t0)) / (t1 - t0);
}
// 小人旁邊的文字：看小人不容易看懂的細節
const NOTES = [
  [0.1, 1, '指尖碰頭頂'], [1.3, 2.6, '拳頭托下巴'], [2.65, 3.5, '雙手繞圈'], [3.55, 3.95, '往外攤開'], [4, 5, '轉一圈'],
  [5.4, 5.78, '飛吻'], [5.8, 6.6, '指向鏡頭'], [6.95, 8.45, '甩手甩頭'], [8.5, 9, '雙手繞圈'], [9.2, 9.65, '往左上甩'],
  [10.6, 11, '雙手舉高'], [11.2, 12.05, '轉一圈'], [13.45, 14.7, '張開手遮臉'], [14.85, 15.8, '比愛心'],
  [16, 16.98, '從右指到左'], [17.12, 17.52, '握拳捧臉'], [18.3, 19.45, '拍手 3 下'], [19.6, 20.15, '指向天空'],
  [20.22, 20.7, '指向鏡頭'], [20.72, 21.2, '比 YA'], [22.25, 23, '轉一圈'], [23.5, 99, '比愛心'],
];
export const demoNote = (t) => NOTES.find(([from, to]) => t >= from && t < to)?.[2] ?? '';
const EASE = 0.2; // 手移到定位要花的秒數
export function demoHands(t) {
  return [0, 1].map((side) => {
    let best = null;
    for (const [from, to, s, shape, spot] of HANDS) {
      if (s !== side) continue;
      const w = Math.min(1, (t - from) / EASE + 1, (to - t) / EASE + 1);
      if (w > (best?.w ?? 0)) best = { shape, spot, w: w * w * (3 - 2 * w) };
    }
    if (best?.shape === 'clap') Object.assign(best, { gap: clapGap(t), hit: CLAP_HITS.some((h) => t >= h && t < h + 0.13) && clapGap(t) < 0.4 });
    return best;
  });
}
export const demoPose = (t) => poseAt(t); // 小人在影片時間 t 的角度
export const nearestKey = (t, reach) => KEYS.reduce((best, k) => (Math.abs(k.t - t) <= reach && (!best || Math.abs(k.t - t) < Math.abs(best.t - t)) ? k : best), null);
