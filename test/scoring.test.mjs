import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, NEUTRAL, FULL_SONG, FULL_BPM, SECTIONS, keyPose, mirror } from '../js/moves.js';
import { Judge, PASS, advice, average, limbAngles, matchPose } from '../js/scoring.js';
import { fakeLandmarks } from '../js/sim.js';

const W = 640, H = 480;
const see = (pose) => limbAngles(fakeLandmarks(pose, W, H), W, H);
function play(moveId, poseAt, upperOnly = false) {
  const j = new Judge(60, upperOnly);
  for (let b = 0; b < 8; b++) j.add(b, keyPose(moveId, b), moveId);
  for (let b = 0; b < 8; b++) j.feed(b, see(poseAt(b)));
  return j.settle(99);
}

for (const [id, m] of Object.entries(MOVES)) {
  test(`${m.name}：跟著跳滿分、站著不動不會過`, () => {
    for (const upper of [false, true]) {
      assert.ok(average(play(id, (b) => keyPose(id, b), upper)) > 0.99);
      const idle = average(play(id, () => NEUTRAL, upper));
      assert.ok(idle < PASS - 0.15, `站著不動 ${idle.toFixed(2)}`);
    }
  });
  test(`${m.name}：每個角度差 20 度仍然會過`, () => {
    const off = (b) => keyPose(id, b).map((v, i) => (i < 8 ? v + (i % 2 ? 20 : -20) : v));
    const s = average(play(id, off));
    assert.ok(s >= PASS, s.toFixed(2));
  });
}

test('左右做反會被扣到不及格', () => {
  for (const id of ['tap', 'bow', 'robot', 'disco', 'wave']) {
    const s = average(play(id, (b) => mirror(keyPose(id, b))));
    assert.ok(s < PASS, `${id} ${s.toFixed(2)}`);
  }
});
test('沒有人入鏡是 0 分', () => assert.equal(matchPose(MOVES.push.keys[1], null).score, 0));
test('手沒舉高時，提示往上', () => {
  assert.match(advice(play('push', () => NEUTRAL)), /往上/);
  assert.match(advice(play('push', (b) => keyPose('push', b).map((v, i) => NEUTRAL[i] + (v - NEUTRAL[i]) * 0.6))), /往上/);
});
test('整首歌約一分鐘，而且每個動作都有教', () => {
  const sec = (FULL_SONG.length * 8 * 60) / FULL_BPM;
  assert.ok(sec > 55 && sec < 70);
  const taught = new Set(SECTIONS.flatMap((s) => s.moves));
  assert.ok(FULL_SONG.every((e) => !e.move || taught.has(e.move)));
});
