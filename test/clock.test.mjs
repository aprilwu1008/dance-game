import test from 'node:test';
import assert from 'node:assert/strict';
import { PracticeClock } from '../js/clock.js';

const fakeSong = () => ({ now: 0, bpm: 0, on: false, start(bpm) { this.bpm = bpm; this.t0 = this.now; this.on = true; }, stop() { this.on = false; }, beat() { return ((this.now - this.t0) * this.bpm) / 60; } });

test('半速時，現實 2 秒等於影片 1 秒；暫停、拖曳、繼續都接得上', () => {
  const song = fakeSong(), clock = new PracticeClock(() => song);
  clock.play(5.4, 0.5);
  const from = clock.time;
  assert.ok(from <= 5.4 && from > 5);
  song.now += 2;
  assert.ok(Math.abs(clock.time - from - 1) < 1e-9);
  clock.pause();
  const held = clock.time;
  song.now += 5;
  assert.equal(clock.time, held);
  assert.equal(song.on, false);
  clock.seek(5.6);
  assert.equal(clock.time, 5.6);
  clock.resume();
  assert.ok(song.on && clock.time <= 5.6 && clock.time > 5.2);
});
