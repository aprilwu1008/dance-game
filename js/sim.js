// 模擬玩家：網址加 ?sim=good / half / idle / wrong（左手一直沒舉），沒有鏡頭也能測整個流程。
import { NEUTRAL, lerpPose, skeleton } from './moves.js';
import { LM } from './scoring.js';

export function fakeLandmarks(pose, width, height) {
  const j = skeleton(pose);
  const scale = height * 0.78;
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  for (const [name, idx] of Object.entries(LM)) {
    const [x, y] = j[name];
    lm[idx] = { x: 1 - (width / 2 + x * scale) / width, y: (height * 0.95 + y * scale) / height, visibility: 1 };
  }
  return lm;
}

export function simPose(mode, coach) {
  if (mode === 'idle') return NEUTRAL;
  if (mode === 'half') return lerpPose(NEUTRAL, coach, 0.6);
  if (mode === 'wrong') return coach.map((v, i) => (i < 2 ? NEUTRAL[i] : v));
  return coach;
}
