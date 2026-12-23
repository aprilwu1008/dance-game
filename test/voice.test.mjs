import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseVoice } from '../js/voice.js';
const v = (...langs) => langs.map((lang) => ({ lang }));
test('各種手機的中文語音代碼都認得，台灣優先', () => {
  assert.equal(chooseVoice(v('en-US', 'zh-CN', 'zh-TW')).lang, 'zh-TW');
  assert.equal(chooseVoice(v('zh_CN_#Hans', 'zh_TW_#Hant')).lang, 'zh_TW_#Hant');
  assert.equal(chooseVoice(v('cmn-Hant-TW', 'cmn-CN')).lang, 'cmn-Hant-TW');
  assert.equal(chooseVoice(v('zh-HK', 'zh-CN')).lang, 'zh-CN');
  assert.equal(chooseVoice([]), null);
});
