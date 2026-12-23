import test from 'node:test';
import assert from 'node:assert/strict';
import { NEUTRAL } from '../js/moves.js';
import { KEYS, PARTS, VIDEO_END, VIDEO_PASS, demoPose, fillPose } from '../js/idol.js';
import { Judge, average, advice, limbAngles, matchPose } from '../js/scoring.js';
import { fakeLandmarks } from '../js/sim.js';

const see = (p) => limbAngles(fakeLandmarks(p, 640, 480), 640, 480);
function play(keys, poseAt, upper = false) {
  const j = new Judge(60, upper);
  for (const k of keys) j.add(k.t, k.pose, k.part);
  for (const k of keys) j.feed(k.t, see(poseAt(k)));
  return j.settle(Infinity);
}
for (const p of PARTS) {
  test(`${p.name}：跟著跳會過、差 20 度會過、站著不動不會過`, () => {
    for (const upper of [false, true]) {
      assert.ok(average(play(p.keys, (k) => fillPose(k.pose), upper)) > 0.99);
      const idle = average(play(p.keys, () => NEUTRAL, upper));
      assert.ok(idle < VIDEO_PASS - 0.15, `站著不動 ${idle.toFixed(2)}`);
    }
    const off = average(play(p.keys, (k) => fillPose(k.pose).map((v, i) => (i < 8 ? v + (i % 2 ? 20 : -20) : v))));
    assert.ok(off >= VIDEO_PASS, off.toFixed(2));
  });
}
test('時間表照順序，而且都在所屬段落內', () => {
  for (const p of PARTS) for (const k of p.keys) assert.ok(k.t > p.from && k.t < p.to, `${p.name} ${k.t}`);
  KEYS.forEach((k, i) => i && assert.ok(k.t > KEYS[i - 1].t));
  assert.ok(PARTS.at(-1).to <= VIDEO_END);
});
test('不評分的肢段不影響分數，也不會出現在建議裡', () => {
  const k = KEYS.find((x) => x.pose[2] == null);
  assert.ok(matchPose(k.pose, see(fillPose(k.pose))).score > 0.99);
  assert.doesNotMatch(advice(play([k], () => NEUTRAL)), /右/);
});
test('照著小人跳，每個評分拍點都會得分', () => {
  for (const k of KEYS) {
    assert.ok(matchPose(k.pose, see(demoPose(k.t))).score > 0.95, k.cue);
    assert.ok(Math.abs(demoPose(k.t)[10] % 360) < 1, `${k.cue} 要面向前方`);
  }
});
test('小人的動作連續，不會瞬間跳動', () => {
  for (let t = 0; t < VIDEO_END; t += 1 / 60) {
    const a = demoPose(t), b = demoPose(t + 1 / 60);
    a.slice(0, 10).forEach((v, i) => assert.ok(Math.abs(b[i] - v) < 32, `${t.toFixed(2)} ${i}`));
  }
});
