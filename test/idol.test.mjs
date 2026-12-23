import test from 'node:test';
import assert from 'node:assert/strict';
import { NEUTRAL } from '../js/moves.js';
import { placeHands } from '../js/figure.js';
import { bodyAt } from '../js/idol-motion.js';
import { CLAP_HITS, KEYS, PARTS, VIDEO_END, VIDEO_PASS, demoHands, demoNote, demoPose, fillPose } from '../js/idol.js';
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
    if (k.t !== 19) assert.ok(bodyAt(k.t).facing > 0.7, `${k.cue} 要面向前方`); // 19 秒是側身
  }
});
test('小人會轉三圈，而且都轉回正面', () => {
  let turns = 0, back = false;
  for (let t = 0; t < VIDEO_END; t += 1 / 30) {
    const f = bodyAt(t).facing;
    if (f < -0.7) back = true;
    if (back && f > 0.7) { turns++; back = false; }
  }
  assert.equal(turns, 3);
  assert.equal(back, false);
});
test('兩次胸前愛心：雙手都比愛心，而且在胸前靠在一起', () => {
  for (const t of [15.32, 24.2]) {
    const hands = demoHands(t);
    assert.deepEqual(hands.map((h) => [h.shape, h.w]), [['heart', 1], ['heart', 1]]);
    const j = placeHands(bodyAt(t).j, hands);
    assert.ok(Math.abs(j.rWr[0] - j.lWr[0]) < 0.15);
    for (const w of [j.lWr, j.rWr]) assert.ok(w[1] > j.chest[1] && w[1] < j.hip[1]);
  }
});
test('手腳的移動連續，不會瞬間跳動', () => {
  const at = (t) => placeHands(bodyAt(t).j, demoHands(t));
  for (let t = 0; t < VIDEO_END; t += 1 / 60) {
    const a = at(t), b = at(t + 1 / 60);
    for (const k of ['lWr', 'rWr', 'lEl', 'rEl', 'lKn', 'rKn', 'lAn', 'rAn', 'head']) assert.ok(Math.hypot(a[k][0] - b[k][0], a[k][1] - b[k][1]) < 0.09, `${t.toFixed(2)} ${k}`);
  }
});
test('拍手三下：拍到時兩手貼近，中間會分開，而且有文字', () => {
  const gap = (t) => { const j = placeHands(bodyAt(t).j, demoHands(t)); return Math.hypot(j.lWr[0] - j.rWr[0], j.lWr[1] - j.rWr[1]); };
  assert.equal(CLAP_HITS.length, 3);
  for (const t of CLAP_HITS) {
    assert.ok(gap(t + 0.02) < 0.06, `${t} 沒有拍到 ${gap(t + 0.02)}`);
    assert.ok(demoHands(t + 0.02).every((h) => h.shape === 'clap' && h.hit));
    assert.match(demoNote(t), /拍手/);
  }
  for (const t of [18.77, 19]) assert.ok(gap(t) > 0.12, `${t} 沒有分開`);
});
