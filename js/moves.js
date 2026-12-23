// 舞步資料與骨架運算。
// 左右一律指「玩家自己的左右」；畫面是鏡像，所以玩家的左邊就在畫面左邊。
// 角度：0 = 垂直向下，90 = 向外水平，180 = 垂直向上；負值或超過 180 = 往身體內側。
// 姿勢陣列順序：[左上臂, 左前臂, 右上臂, 右前臂, 左大腿, 左小腿, 右大腿, 右小腿, 身體傾斜, 重心位移]

export const LIMBS = ['LU', 'LF', 'RU', 'RF', 'LT', 'LS', 'RT', 'RS'];
export const isLeg = (i) => i >= 4;

const pose = (arms, legs = [5, 5, 5, 5], lean = 0, dx = 0) => [...arms, ...legs, lean, dx];
export const mirror = (p) => [p[2], p[3], p[0], p[1], p[6], p[7], p[4], p[5], -p[8], -p[9]];

export const NEUTRAL = pose([14, 14, 14, 14]);
export const FINISH = pose([45, -45, 150, 150], [6, 6, 26, 26], 4, 0.03);

const HIPS = [45, -45, 45, -45];
const tap = pose(HIPS, [34, 34, 5, 5], 0, 0.03);
const bow = pose([90, 90, 80, -95], [16, 16, 8, 8], 0, -0.03);
const robot = pose([90, 180, 90, 0], [12, 12, 12, 12]);
const wave = pose([148, 148, 212, 212], [14, 14, 14, 14], -6, -0.04);
const discoUp = pose([45, -45, 145, 145], [10, 10, 18, 18], 4, 0.03);
const discoDown = pose([45, -45, -35, -35], [10, 10, 18, 18], -3, -0.01);
const squat = pose([90, 180, 90, 180], [42, -4, 42, -4]);
const chest = pose([80, -95, 80, -95]);

export const MOVES = {
  tap: { name: '側點步', tip: '雙手叉腰，左腳點出去、收回來，再換右腳',
    keys: [tap, pose(HIPS), mirror(tap), pose(HIPS)] },
  push: { name: '推天花板', tip: '手先收到肩膀旁邊，再往上推直',
    keys: [pose([35, 165, 35, 165]), pose([170, 180, 170, 180]), pose([35, 165, 35, 165]), pose([170, 180, 170, 180])] },
  bow: { name: '左右開弓', tip: '雙手收到胸前，像拉弓一樣往旁邊伸直',
    keys: [bow, chest, mirror(bow), chest] },
  robot: { name: '機器人', tip: '手肘抬到肩膀高，一手朝上、一手朝下，兩拍交換',
    keys: [robot, robot, mirror(robot), mirror(robot)] },
  wave: { name: '大揮手', tip: '雙手舉高，一起往左揮，再往右揮',
    keys: [wave, wave, mirror(wave), mirror(wave)] },
  star: { name: '大字開合', tip: '手腳一起打開成大字，再一起收回來',
    keys: [pose([135, 135, 135, 135], [24, 24, 24, 24]), NEUTRAL, pose([135, 135, 135, 135], [24, 24, 24, 24]), NEUTRAL] },
  disco: { name: '迪斯可', tip: '一手叉腰，另一手指天、再指對側地板，四拍換手',
    keys: [discoUp, discoDown, discoUp, discoDown, mirror(discoUp), mirror(discoDown), mirror(discoUp), mirror(discoDown)] },
  squat: { name: '蹲下舉手', tip: '膝蓋往外蹲下，雙手舉成球門，兩拍後站直',
    keys: [squat, squat, NEUTRAL, NEUTRAL] },
};

export const SECTIONS = [
  { id: 'A', title: '第一段', moves: ['tap', 'push', 'bow', 'robot'] },
  { id: 'B', title: '第二段', moves: ['wave', 'star', 'disco', 'squat'] },
];

// 整首歌：一格 = 一個八拍。music 是配樂段落，move 為 null 時是前奏。
export const FULL_SONG = [
  { music: 'I', move: null },
  ...SECTIONS[0].moves.map((move) => ({ music: 'A', move })),
  ...SECTIONS[1].moves.map((move) => ({ music: 'B', move })),
  { music: 'C', move: 'robot' }, { music: 'C', move: 'tap' },
  { music: 'B', move: 'wave' }, { music: 'B', move: 'disco' },
];
export const FULL_BPM = 104;
export const PRACTICE_BPM = 88;
export const TEACH_BPM = 72;

export function keyPose(moveId, beat) {
  if (!moveId) return NEUTRAL;
  const { keys } = MOVES[moveId];
  return keys[beat % keys.length];
}

export const lerpPose = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const LEN = { torso: 0.3, shoulder: 0.1, hip: 0.055, upper: 0.155, fore: 0.15, thigh: 0.24, shin: 0.24, neck: 0.1 };
const rad = (d) => (d * Math.PI) / 180;
const step = ([x, y], side, deg, len) => [x + side * Math.sin(rad(deg)) * len, y + Math.cos(rad(deg)) * len];

// 由姿勢角度算出各關節座標：y 往下為正，0 是地板，身高約 1。
export function skeleton(p) {
  const [lu, lf, ru, rf, lt, ls, rt, rs, lean, dx, turn = 0] = p;
  const sin = Math.sin(rad(lean)), cos = Math.cos(rad(lean));
  const hip = [dx, 0];
  const chestPt = [dx + sin * LEN.torso, -cos * LEN.torso];
  const j = { hip, chest: chestPt, head: [chestPt[0] + sin * LEN.neck, chestPt[1] - cos * LEN.neck] };
  j.lSh = [chestPt[0] - cos * LEN.shoulder, chestPt[1] - sin * LEN.shoulder];
  j.rSh = [chestPt[0] + cos * LEN.shoulder, chestPt[1] + sin * LEN.shoulder];
  j.lHip = [dx - LEN.hip, 0];
  j.rHip = [dx + LEN.hip, 0];
  j.lEl = step(j.lSh, -1, lu, LEN.upper); j.lWr = step(j.lEl, -1, lf, LEN.fore);
  j.rEl = step(j.rSh, 1, ru, LEN.upper); j.rWr = step(j.rEl, 1, rf, LEN.fore);
  j.lKn = step(j.lHip, -1, lt, LEN.thigh); j.lAn = step(j.lKn, -1, ls, LEN.shin);
  j.rKn = step(j.rHip, 1, rt, LEN.thigh); j.rAn = step(j.rKn, 1, rs, LEN.shin);
  const floor = Math.max(j.lAn[1], j.rAn[1]);
  const face = Math.cos(rad(turn)); // 轉圈：左右寬度跟著變窄、翻面
  for (const k of Object.keys(j)) j[k] = [dx + (j[k][0] - dx) * face, j[k][1] - floor];
  return j;
}

export const BONES = [
  ['lSh', 'lEl'], ['lEl', 'lWr'], ['rSh', 'rEl'], ['rEl', 'rWr'],
  ['lHip', 'lKn'], ['lKn', 'lAn'], ['rHip', 'rKn'], ['rKn', 'rAn'],
];
