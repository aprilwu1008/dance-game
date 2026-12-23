import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const { version, files } = JSON.parse(readFileSync('version.json', 'utf8'));
test('version.json 和程式的版本一致，而且列出所有檔案', () => {
  assert.ok(readFileSync('js/main.js', 'utf8').includes(`const VERSION = ${version};`));
  assert.deepEqual([...files].sort(), ['index.html', 'style.css', ...readdirSync('js').map((f) => `js/${f}`)].sort());
});
