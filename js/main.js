import { createStage, COLORS } from './stage.js';
import { FINISH, FULL_BPM, FULL_SONG, MOVES, NEUTRAL, PRACTICE_BPM, SECTIONS, TEACH_BPM, keyPose, lerpPose } from './moves.js';
import { Judge, LM, PASS, advice, average, limbAngles, matchPose, mistake } from './scoring.js';
import { IOS, PoseTracker } from './pose.js';
import { Song } from './song.js';
import { Voice } from './voice.js';
import { Clip } from './video.js';
import { PracticeClock } from './clock.js';
import { PARTS, VIDEO_END, VIDEO_ID, VIDEO_PASS, KEYS, demoHands, demoNote, demoPose, nearestKey } from './idol.js';
import { bodyAt } from './idol-motion.js';
import { fakeLandmarks, simPose } from './sim.js';

const VERSION = 15; // 每次發佈要和 version.json 一起加 1，手機才會自動更新
const $ = (id) => document.getElementById(id);
const sim = new URLSearchParams(location.search).get('sim');
const LATENCY = sim ? 0 : 0.11; // 鏡頭加上背景辨識，大約慢這麼多秒
const MAX_TRIES = 5;

const video = document.querySelector('video');
const tracker = new PoseTracker(video);
const stage = await createStage(video, $('clip'), $('seek'));
const clip = new Clip($('clip'));
const practice = new PracticeClock(() => song);
let source = clip; // 〈アイドル〉目前的時間來源：影片，或分段學習的節拍
const view = stage.view;
let song = null;
let upperOnly = false;
let paused = false;
let run = null; // 目前流程；離開時會被中止

class Stopped extends Error {}

// ---- 每個畫格 ----
let landmarks = null, angles = null, attract = 0;
let drawnAt = performance.now(), drawn = 0;
// 萬一畫面真的停住，給玩家一個按鈕重來，不要只剩一張不會動的圖
setInterval(() => {
  const stuck = !!run && !document.hidden && performance.now() - drawnAt > 4000;
  $('stuck').hidden = !stuck;
}, 1000);
stage.onFrame = (dt) => {
  drawnAt = performance.now();
  drawn++;
  if (!run) { idleCoach(dt); return; }
  guardSound();
  if (paused) return;
  try {
    if (run.camera) readPlayer();
    run.tick?.(dt / 1000);
  } catch (e) { run?.fail(e); }
};
// 鏡頭中斷就自動重連；一直中斷，代表語音或音效設定跟鏡頭互相干擾，逐步關掉
let mending = false;
function guardCamera() {
  if (tracker.error) { const e = tracker.error; tracker.error = null; throw e; }
  if (mending || !tracker.stalled) return;
  mending = true;
  const me = run;
  stage.pop('鏡頭重新連線中', false);
  tracker.recover().then((reopened) => {
    if (!reopened || run !== me) return;
    if (tracker.recoveries === 2 && $('opt-voice').checked) {
      $('opt-voice').checked = false;
      voice.stop();
      stage.pop('語音會中斷鏡頭\n改用文字提示', false);
    } else if (tracker.recoveries === 3) song?.releaseSession();
  }).catch((e) => { if (run === me) me.fail(e); }).finally(() => { setTimeout(() => { mending = false; }, 1500); });
}
function readPlayer() {
  if (!sim) guardCamera();
  if (sim) landmarks = fakeLandmarks(run.simPose ?? simPose(sim, view.pose), 640, 480);
  else { tracker.update(); landmarks = tracker.landmarks; }
  const width = sim ? 640 : tracker.width, height = sim ? 480 : tracker.height;
  angles = limbAngles(landmarks, width, height);
  view.player = { landmarks, width, height, sim: !!sim, match: run.target && angles ? matchPose(run.target, angles, upperOnly) : null };
}
const flat = Object.keys(MOVES).flatMap((id) => Array.from({ length: 8 }, (_, b) => keyPose(id, b)));
function idleCoach(dt) {
  attract += (dt / 1000) * 1.4;
  view.pose = poseAt((b) => flat[b % flat.length], attract);
  view.pulse = pulse(attract);
}
const pulse = (beat) => (1 - (beat - Math.floor(beat))) ** 2;
// 整拍到位、停半拍，再滑向下一個姿勢
function poseAt(get, beat) {
  const b = Math.max(0, Math.floor(beat)), f = beat - b;
  if (beat < 0 || f < 0.5) return get(b);
  const t = (f - 0.5) * 2;
  return lerpPose(get(b), get(b + 1), t * t * (3 - 2 * t));
}

// ---- 流程工具 ----
// 每個畫格呼叫 fn，直到它回傳非 undefined 的值
function loop(fn) {
  const me = run;
  if (!me || me.dead) return Promise.reject(new Stopped());
  return new Promise((resolve, reject) => {
    me.fail = (e) => { me.tick = null; reject(e); };
    me.tick = (dt) => { const r = fn(dt); if (r !== undefined) { me.tick = null; resolve(r); } };
  });
}
const wait = (sec) => { let t = 0; return loop((dt) => ((t += dt) >= sec ? true : undefined)); };

const voice = new Voice((talking) => song?.duck(talking));
// iPhone 一朗讀語音，就會讓鏡頭和畫面卡住（Safari、Chrome 都會），所以改用提示音和文字
voice.silent = IOS;
if (IOS) {
  $('opt-voice').checked = false;
  $('opt-voice').disabled = true;
  $('voice-label').textContent = '語音提示（iPhone 會卡住鏡頭，改用提示音）';
}
function say(text, options) {
  if (!options?.chatter) $('live').textContent = text;
  voice.enabled = $('opt-voice').checked;
  const waiting = options?.chatter && voice.busy;
  const spoken = voice.say(text, options);
  if (IOS && !waiting && text) {
    song?.cue(/換你跳/.test(text) ? 'go' : /學會了|太棒|很好|漂亮|就是這樣|讚/.test(text) ? 'good' : 'hint');
    if (text.length <= 12 && run && !options?.shown) stage.pop(text, true); // 長句已經寫在上方
  }
  return spoken;
}
function useSong() {
  if (!song) { song = new Song(); song.setMuted(muted); }
  return song;
}
// 靜音：音樂、語音、提示音和 YouTube 一起關；下次打開也記得
let muted = false;
function setMuted(on) {
  muted = on;
  song?.setMuted(on);
  voice.setMuted(on);
  clip.setMuted(on);
  $('btn-mute').ariaLabel = on ? '開聲音' : '靜音';
  $('btn-mute').classList.toggle('on', on);
  try { localStorage.setItem('muted', on ? '1' : ''); } catch { /* 無痕模式不能存 */ }
}
$('btn-mute').onclick = () => setMuted(!muted);
{ let saved = null; try { saved = localStorage.getItem('muted'); } catch { /* 無痕模式 */ } setMuted(!!saved); }
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const PRAISE = ['太棒了！', '很好！', '漂亮！', '就是這樣！', '讚喔！'];
const CHEER = ['加油！', '沒關係！', '跟著我！'];

// 音樂被系統中斷時自動接回；接不回來就請玩家點一下螢幕
function guardSound() {
  const blocked = !!song && song.silent && !paused && !(stage.clip && source === clip); // 播 YouTube 時不需要自己的音樂
  if (blocked && performance.now() - (guardSound.at ?? 0) > 1000) { guardSound.at = performance.now(); song.resume().catch(() => {}); }
  guardSound.since = blocked ? guardSound.since ?? performance.now() : null;
  $('sound').hidden = !(blocked && performance.now() - guardSound.since > 1200);
}
// 跳到一半走出鏡頭，老師會開口叫人
let lostFor = 0;
function noticeMissing(dt, aloud = true) {
  lostFor = landmarks ? 0 : lostFor + dt;
  if (lostFor > 2.5) { lostFor = -4; stage.pop('我看不到你', false); if (aloud) say('我看不到你，回到鏡頭前面來'); }
}
// 跳錯當下就說哪裡要改；做對了就收掉。aloud：同時唸出來（iPhone 是提示音）
let fixAt = 0, fixSaid = 0;
function correct(done, bar, aloud = false) {
  if (!landmarks) { view.fix = null; return; }
  for (const e of done) {
    const now = performance.now(), text = mistake(e, bar);
    if (!text) { if (now - fixAt > 700) view.fix = null; continue; }
    // 每句至少留 1.4 秒，才來得及看
    if (view.fix && now < view.fix.until && text !== view.fix.text && now - fixAt < 1400) continue;
    view.fix = { text, until: now + 2400 };
    fixAt = now;
    if (aloud && now - fixSaid > 5000) { fixSaid = now; say(text, { chatter: true, shown: true }); }
  }
}
function clearView() {
  Object.assign(view, { count: '', title: '', sub: '', next: null, score: null, player: null, pulse: 0, pose: NEUTRAL, hands: null, fix: null });
}
// 學習時的「上一段／下一段」；最後一段的下一步是把動作連起來跳
function showSteps(index, count, last) {
  stage.steps = count > 0;
  $('steps').hidden = !stage.steps;
  $('btn-prev').disabled = index === 0;
  $('btn-next').textContent = index === count - 1 ? last : '下一段';
  stage.layout();
}
function switchStep(by) {
  if (!run || $('steps').hidden || (by < 0 && $('btn-prev').disabled)) return;
  if (paused) togglePause(false);
  voice.stop();
  run.step = run.skip ? run.step + by : by; // 連按幾下就換幾段
  run.skip = true;
}
function show(id) {
  $('hud').hidden = !!id;
  stage.menu = !!id;
  tracker.setCovered(!!id);
  if (id) stage.clip = false;
  stage.layout();
  $('panel').hidden = !id;
  for (const s of ['home', 'card']) $(s).hidden = s !== id;
}

// ---- 站好位置 ----
async function calibrate() {
  show(null);
  clearView();
  view.color = COLORS.I;
  view.title = '先站好位置';
  run.target = null;
  run.simPose = NEUTRAL;
  song.start(PRACTICE_BPM, () => 'C');
  let held = 0, spoken = '', sayAt = 3.5; // 先讓開場白說完
  await loop((dt) => {
    const problem = placement();
    held = problem ? 0 : held + dt;
    view.sub = problem || '很好，站著別動';
    view.count = problem ? '' : String(Math.max(1, Math.ceil(2 - held)));
    sayAt -= dt;
    view.pulse = pulse(Math.max(0, song.beat()));
    if (problem && sayAt <= 0) { sayAt = view.sub === spoken ? 5 : 3; spoken = view.sub; say(spoken); }
    return held >= 2 ? true : undefined;
  });
  run.simPose = null;
  song.stop();
}
function placement() {
  if (!sim && (tracker.recovering || tracker.stalled)) return '鏡頭重新連線中，請等一下';
  if (!landmarks) return !sim && tracker.dark ? '太暗了，我看不清楚，請開燈' : '站到鏡頭前面，讓我看到你';
  const ok = (n) => { const p = landmarks[LM[n]]; return p.visibility >= 0.5 && p.x > 0.02 && p.x < 0.98 && p.y > 0.01 && p.y < 0.99; };
  if (!['head', 'lSh', 'rSh', 'lHip', 'rHip'].every(ok)) return '再退後一點，讓上半身完整入鏡';
  // 手舉直時大約比頭高出 0.7 個軀幹
  const torso = landmarks[LM.lHip].y - landmarks[LM.lSh].y;
  if (landmarks[LM.head].y < torso * 0.7) return '頭頂要留空間舉手，再退後一點，或把鏡頭往上轉';
  if (upperOnly) return '';
  if (!['lAn', 'rAn'].every(ok)) return '再退後一點，讓雙腳入鏡';
  if (landmarks[LM.lAn].y - landmarks[LM.head].y < 0.35) return '太遠了，往前走一點';
  return '';
}

// ---- 慢速教學：示範一個八拍，再跟著跳，做對才換下一個 ----
async function teach(moves, title) {
  const plan = [{ move: moves[0], demo: true }];
  const music = moves.every((m) => SECTIONS[1].moves.includes(m)) ? 'B' : 'A';
  let judge = new Judge(TEACH_BPM, upperOnly), recent = [], index = 0, tries = 0, at = -1, done = false, decided = -1;
  const forced = [];
  let opener = '站得很好！先看我跳。', checked = -1;
  run.skip = false;
  const play = () => song.start(TEACH_BPM, (i) => (done && i >= plan.length ? null : music));
  play();
  showSteps(0, moves.length, '連起來跳');
  view.color = COLORS[music];
  await loop((dt) => {
    const beat = song.beat();
    const eight = Math.max(0, Math.floor(beat / 8));
    const cur = plan[Math.min(eight, plan.length - 1)];
    if (eight !== at && eight < plan.length) {
      at = eight;
      if (!cur.demo) for (let b = 0; b < 8; b++) judge.add(eight * 8 + b, keyPose(cur.move, b), cur.move);
      const m = MOVES[cur.move];
      view.title = m.name;
      if (cur.demo) { view.sub = `先看一次：${m.tip}`; say(`${opener}${m.name}。${m.tip}`); opener = ''; }
      else if (tries === 0) { view.sub = `換你跟著跳。${m.tip}`; say('換你跳！'); }
    }
    dancePose(beat, (b) => keyPose((plan[b >> 3] ?? cur).move, b % 8));
    run.target = cur.demo ? null : keyPose(cur.move, Math.max(0, Math.round(beat)) % 8);
    view.score = `${title} ${Math.min(index + 1, moves.length)}/${moves.length}`;
    judge.feed(beat - (LATENCY * TEACH_BPM) / 60, angles);
    const settled = judge.settle(beat);
    recent.push(...settled);
    correct(settled, PASS);
    if (!cur.demo) noticeMissing(dt);
    // 跳到一半就先給回應
    if (!cur.demo && recent.length === 4 && checked !== eight) {
      checked = eight;
      if (average(recent) >= PASS) say(pickOne(PRAISE), { chatter: true });
      else if (landmarks) { const hint = advice(recent); say(hint === view.sub ? '跟著我，慢慢來' : hint, { chatter: true }); }
    }

    if (run.skip && !done) {
      run.skip = false;
      if (run.step > 0) forced.push(moves[index]);
      index = Math.max(0, index + run.step);
      if (index >= moves.length) { song.stop(); return true; }
      // 馬上從新的動作重新開始
      plan.length = 0;
      plan.push({ move: moves[index], demo: true });
      tries = 0; recent = []; judge = new Judge(TEACH_BPM, upperOnly);
      at = decided = checked = -1;
      opener = '';
      play();
      showSteps(index, moves.length, '連起來跳');
      return undefined;
    }
    // 每個八拍快結束時，決定下一個八拍要做什麼
    if (!done && beat >= eight * 8 + 7.6 && decided < eight) {
      decided = eight;
      if (cur.demo) plan.push({ move: cur.move });
      else {
        const s = average(recent), hint = advice(recent);
        recent = []; tries++;
        const pass = s >= PASS;
        if (pass || tries >= MAX_TRIES) {
          if (pass) { stage.pop('學會了！', true); stage.burst(); opener = '學會了！下一個，'; } else { forced.push(cur.move); stage.pop('先往下學，等一下再練', false); opener = '先往下學，等一下再練。'; }
          index++; tries = 0;
          if (index < moves.length) { plan.push({ move: moves[index], demo: true }); showSteps(index, moves.length, '連起來跳'); }
          else { done = true; showSteps(0, 0); }
        } else {
          stage.pop(s >= PASS - 0.2 ? '差一點，再來一次' : '沒關係，再來一次', false);
          view.sub = hint || MOVES[cur.move].tip;
          say(`${s >= PASS - 0.2 ? '差一點！' : '再來一次！'}${hint}`);
          plan.push({ move: cur.move });
        }
      }
    }
    return done && beat >= plan.length * 8 + 1 ? true : undefined;
  });
  song.stop();
  view.fix = null;
  showSteps(0, 0);
  run.target = null;
  return forced;
}
function dancePose(beat, get) {
  view.pose = poseAt(get, beat);
  view.pulse = beat < 0 ? 0 : pulse(beat);
  view.count = beat < 0 ? '' : String((Math.floor(beat) % 8) + 1);
}

// ---- 照拍子跳一段（練習、整首、只看示範共用） ----
async function dance(eights, bpm, { scored = true, title } = {}) {
  const judge = new Judge(bpm, upperOnly), all = [];
  const total = eights.length * 8;
  const last = eights.length === FULL_SONG.length ? FINISH : NEUTRAL;
  const get = (b) => (b >= total ? last : keyPose(eights[b >> 3].move, b % 8));
  eights.forEach((e, i) => { if (e.move) for (let b = 0; b < 8; b++) judge.add(i * 8 + b, keyPose(e.move, b), e.move); });
  let group = [], at = -1, called = -1, mood = '';
  song.start(bpm, (i) => eights[i]?.music ?? null);
  await loop((dt) => {
    const beat = song.beat();
    const i = Math.min(eights.length - 1, Math.max(0, Math.floor(beat / 8)));
    const cur = eights[i], next = eights[i + 1];
    if (i !== at) {
      at = i;
      view.color = COLORS[cur.music];
      view.title = cur.move ? MOVES[cur.move].name : title;
      view.sub = cur.move ? '' : '聽節拍，準備開始';
    }
    dancePose(beat, get);
    // 換動作前先報下一個動作的名字
    if (next && called !== i && beat >= i * 8 + 5) {
      called = i;
      say(mood ? `${mood}接著${MOVES[next.move].name}` : cur.move ? `下一個，${MOVES[next.move].name}` : `準備，${MOVES[next.move].name}`);
    }
    if (beat >= total) { view.count = ''; view.title = '漂亮收尾！'; }
    view.next = next ? { name: MOVES[next.move].name, pose: keyPose(next.move, 0), progress: Math.max(0, (beat % 8) / 8) } : null;
    if (scored) {
      if (cur.move && beat < total) noticeMissing(dt);
      run.target = cur.move && beat < total ? keyPose(cur.move, Math.max(0, Math.round(beat)) % 8) : null;
      judge.feed(beat - (LATENCY * bpm) / 60, angles);
      const settled = judge.settle(beat);
      correct(settled, PASS);
      for (const e of settled) {
        all.push(e); group.push(e);
        if (group.length === 4) {
          const s = average(group);
          if (s >= PASS || !view.fix) stage.pop(s >= 0.85 ? '太棒了！' : s >= PASS ? '不錯！' : '跟上來！', s >= PASS);
          group = [];
          // 應援跟著下一次報動作一起說；每兩個動作一次，才不會太吵
          if (e.beat % 8 === 3) mood = i % 2 === 1 && landmarks ? pickOne(s >= PASS ? PRAISE : CHEER) : '';
        }
      }
      view.score = all.length ? `${Math.round(average(all) * 100)} 分` : null;
    }
    return beat >= total + 3 ? true : undefined;
  });
  song.stop();
  run.target = null;
  return all;
}

// ---- 結果卡：可以點按鈕，也可以舉手選 ----
async function card({ title, text = '', list = [], right, left }) {
  clearView();
  view.color = COLORS.C;
  $('card-title').textContent = title;
  $('card-text').textContent = text;
  $('card-list').replaceChildren(...list.map(({ name, score, tip }) => {
    const li = document.createElement('li');
    li.className = tip ? 'weak' : '';
    li.append(name, document.createElement('i'), Object.assign(document.createElement('b'), { textContent: score }));
    li.children[0].style.setProperty('--v', `${score}%`);
    if (tip) li.append(Object.assign(document.createElement('span'), { textContent: tip }));
    return li;
  }));
  const hands = run.camera && !sim;
  $('card-right').textContent = (hands ? '舉右手：' : '') + right;
  $('card-left').textContent = (hands ? '舉左手：' : '') + left;
  show('card');
  $('card-title').focus();
  $('panel').scrollTop = 0;
  song.start(PRACTICE_BPM, () => 'C');
  say(`${title}。${text}${hands ? `要${right}，舉右手。要${left}，舉左手。` : ''}`);
  let choice, armed = false, beat = 0;
  const hold = { right: 0, left: 0 };
  $('card-right').onclick = () => { choice = 'right'; };
  $('card-left').onclick = () => { choice = 'left'; };
  const picked = await loop((dt) => {
    beat += dt * 1.6;
    view.pose = poseAt((b) => flat[b % flat.length], beat);
    view.pulse = pulse(beat);
    const up = { left: hands && raised('l'), right: hands && raised('r') };
    if (!up.left && !up.right) armed = true; // 先放下手才開始算，避免收尾動作誤觸
    for (const s of ['left', 'right']) {
      const only = armed && up[s] && !up[s === 'left' ? 'right' : 'left'];
      hold[s] = only ? hold[s] + dt : 0;
      $(`card-${s}`).style.setProperty('--hold', Math.min(1, hold[s] / 1.5));
      if (hold[s] >= 1.5) choice = s;
    }
    return choice;
  });
  for (const s of ['left', 'right']) $(`card-${s}`).style.setProperty('--hold', 0);
  song.stop();
  show(null);
  clearView();
  return picked;
}
function raised(s) {
  if (!landmarks) return false;
  const wr = landmarks[LM[`${s}Wr`]], sh = landmarks[LM[`${s}Sh`]];
  return wr.visibility >= 0.5 && wr.y < landmarks[LM.head].y && wr.y < sh.y;
}

function report(events, parts = Object.entries(MOVES).map(([id, m]) => ({ id, ...m })), goal = 80) {
  const total = Math.round(average(events) * 100);
  const rows = parts.map(({ id, name, tip }) => {
    const own = events.filter((e) => e.move === id);
    return { id, name, fallback: tip, score: Math.round(average(own) * 100), own };
  });
  const weak = rows.filter((r) => r.score < goal).sort((a, b) => a.score - b.score).slice(0, 3);
  for (const r of weak) r.tip = advice(r.own) || r.fallback;
  const title = total >= 85 ? `${total} 分，跳得很好！` : total >= 65 ? `${total} 分，你跳完了！` : `${total} 分，再練一下會更好`;
  const text = weak.length ? `先練「${weak.map((r) => r.name).join('」「')}」，進步最快。` : '每個動作都到位了，換個朋友來挑戰吧。';
  return { title, text, list: rows, weak: weak.map((r) => r.id) };
}

// ---- 主流程 ----
const HELLO = '嗨！我是你的舞蹈老師。退後一點，讓我看到你的全身。';
async function learn() {
  for (const s of SECTIONS) {
    await teach(s.moves, s.title);
    for (;;) {
      clearView();
      say(`${s.title}都學完了，連起來跳一次！`);
      const music = s.id;
      const events = await dance([{ music: 'I', move: null }, ...s.moves.map((move) => ({ music, move }))], PRACTICE_BPM, { title: `${s.title}連起來跳` });
      const score = Math.round(average(events) * 100);
      const last = s === SECTIONS[1];
      const pick = await card({
        title: `${s.title}：${score} 分`,
        text: score >= 65 ? '四個動作都接起來了。' : '有點趕不上很正常，再跳一次會更順。',
        right: last ? '跳整首' : '學第二段', left: '這段再跳一次',
      });
      if (pick === 'right') break;
    }
  }
}
async function perform() {
  for (;;) {
    clearView();
    say('整首歌，準備開始');
    const r = report(await dance(FULL_SONG, FULL_BPM, { title: '跳整首' }));
    const canPractice = r.weak.length > 0;
    const pick = await card({ ...r, right: '再跳一次', left: canPractice ? '練習弱的動作' : '從頭學一遍' });
    if (pick === 'left') { if (canPractice) await teach(r.weak, '加強'); else await learn(); }
  }
}
// ---- YouTube 歌曲 ----
// mode 是版面，見 stage.js 的 stack()
function clipView(title, sub = '', mode = 'demo') {
  stage.clip = true;
  stage.mode = mode;
  stage.layout();
  view.color = COLORS.B;
  view.title = title;
  view.sub = sub;
}
// 等老師講完再播影片，兩種聲音才不會互相打斷
async function tell(text) {
  say(text);
  await wait(0.4);
  await loop(() => (voice.busy && !run.skip ? undefined : true));
}
// 影片進度條：拖曳時影片停住、小人跟著動，放開就從那裡繼續
const seek = $('seek');
let dragging = false, jump = null;
seek.oninput = () => {
  if (!run?.seekTo) return;
  // 評分時只能往回拉；往前拉會跳過還沒跳的動作
  if (!dragging) run.seekMax = run.scoring ? source.time : Infinity;
  if (+seek.value > run.seekMax) seek.value = run.seekMax;
  dragging = true;
  source.pause();
  source.seek(+seek.value);
  showDemo(+seek.value);
};
seek.onchange = () => {
  if (!run?.seekTo) return;
  const t = +seek.value;
  dragging = false;
  jump = { t, at: performance.now() };
  source.seek(t);
  run.seekTo(t);
  if (!paused) source.resume();
};
function showDemo(t) {
  view.pose = demoPose(t);
  view.hands = demoHands(t);
  view.body = bodyAt(t);
  view.note = demoNote(t);
}
// 播放一段（影片或節拍）；scored 時依影片時間評分，回傳各拍點結果
async function playClip(from, to, rate, { scored = false, cues = true, from: player = clip } = {}) {
  source = player;
  const judge = new Judge(60 * rate, upperOnly), all = [];
  if (scored) for (const k of KEYS) if (k.t > from && k.t < to) judge.add(k.t, k.pose, k.part);
  const start = Math.max(0, from - (player === clip ? 0.4 * rate : 0.7));
  let begun = false, waited = 0, group = [], stuck = 0;
  run.clipOn = true;
  run.scoring = scored;
  Object.assign(seek, { min: start, max: to, value: start, disabled: true });
  player.play(start, rate);
  const sub = view.sub;
  // 拉進度條：小人立刻到位；評分時，從那裡開始重新計算
  run.seekTo = (t) => {
    showDemo(t);
    if (!scored) return;
    all.push(...judge.settle(Infinity));
    all.splice(0, all.length, ...all.filter((e) => e.beat < t));
    for (const k of KEYS) if (k.t >= t && k.t > from && k.t < to) judge.add(k.t, k.pose, k.part);
    group = [];
    showScore();
  };
  await loop((dt) => {
    if (player.error) throw player.error;
    if (dragging) return run.skip ? true : undefined;
    const t = player.time;
    if (jump) { // 播放器還沒跳到新位置前，時間不能採用
      if (Math.abs(t - jump.t) > 0.4 && performance.now() - jump.at < 1500) return run.skip ? true : undefined;
      jump = null;
    }
    if (!begun) {
      waited += dt;
      // 有些手機第一次一定要親手點影片才會出聲
      if (waited > 2.5 && player === clip) view.sub = '請點一下影片，開始播放';
      if (!player.playing || t < start - 0.4 || t > start + 2) return run.skip ? true : undefined;
      begun = true;
      seek.disabled = false;
      view.sub = sub;
    }
    stuck = player.playing ? 0 : stuck + dt;
    if (stuck > 2.5) view.sub = '影片停住了，點一下影片繼續';
    showDemo(t);
    seek.value = t;
    const k = nearestKey(t, 0.45);
    if (cues && k) view.sub = k.cue;
    run.target = scored && k ? k.pose : null;
    if (scored) {
      noticeMissing(dt, false);
      judge.feed(t - LATENCY * rate, angles);
      collect(judge.settle(t));
    }
    return run.skip || player.ended || t >= to ? true : undefined;
  });
  seek.disabled = true;
  run.seekTo = null;
  dragging = false;
  jump = null;
  player.pause();
  run.clipOn = false;
  collect(judge.settle(Infinity));
  view.fix = null;
  run.target = null;
  return all;

  function collect(done) {
    correct(done, VIDEO_PASS, player !== clip); // 播影片時不出聲，才不會蓋過歌曲
    for (const e of done) {
      all.push(e); group.push(e);
      if (group.length < 3) continue;
      const s = average(group);
      if (s >= VIDEO_PASS || !view.fix) stage.pop(s >= 0.8 ? '太棒了！' : s >= VIDEO_PASS ? '不錯！' : '跟上來！', s >= VIDEO_PASS);
      group = [];
    }
    if (done.length) showScore();
  }
  function showScore() { view.score = all.length ? `${Math.round(average(all) * 100)} 分` : null; }
}
// 每一小段：半速看一次，再跟著跳；過關或試滿 3 次就往下
async function teachClip(parts) {
  let opener = '站得很好！';
  for (let i = 0; i < parts.length; i = Math.max(0, i + run.step)) {
    const p = parts[i];
    run.skip = false;
    run.step = 1; // 按「上一段」會改成 -1
    showSteps(i, parts.length, '跳整首');
    const step = `第 ${i + 1}/${parts.length} 段`;
    source = practice;
    clipView(p.name, p.tip, 'turn');
    showDemo(p.from);
    view.score = step;
    await tell(`${opener}${p.name}。${p.tip}。先看我跳`);
    opener = '';
    await playClip(p.from, p.to, 0.5, { from: practice });
    for (let tries = 1; tries <= 3 && !run.skip; tries++) {
      clipView(p.name, '換你跟著跳', 'turn');
      await tell(tries === 1 ? '換你跳！' : '再來一次！');
      const events = await playClip(p.from, p.to, 0.5, { scored: true, from: practice });
      if (run.skip) break;
      const pass = average(events) >= VIDEO_PASS;
      if (pass) { stage.pop('學會了！', true); stage.burst(); opener = '學會了！下一段，'; break; }
      const hint = advice(events) || p.tip;
      view.sub = hint;
      view.score = step;
      await tell(`${tries < 3 ? '差一點！' : '先往下學，等一下再練。'}${hint}`);
    }
  }
  run.skip = false;
  showSteps(0, 0);
}
async function danceClip(rate) {
  clipView(rate < 1 ? '慢一點，跳整首' : '原速，跳整首', '跟著影片，準備開始', 'full');
  showDemo(0);
  view.score = null;
  await tell(rate < 1 ? '放慢一點，跳整首。準備好就開始' : '原速跳整首。準備，開始');
  return playClip(0, VIDEO_END, rate, { scored: true });
}
async function performClip(rate) {
  for (;;) {
    const r = report(await danceClip(rate), PARTS, 70);
    const slow = rate < 1;
    const pick = await card({ ...r, right: slow ? '用原速跳' : '再跳一次', left: r.weak.length ? '練習弱的段落' : '從頭學一遍' });
    if (pick === 'right') { rate = 1; continue; }
    await teachClip(r.weak.length ? PARTS.filter((p) => r.weak.includes(p.id)) : PARTS);
    rate = 0.75;
  }
}
// 載入影片並先播一次。人還在螢幕旁邊，需要點影片時才點得到
async function previewClip(full) {
  clipView('載入影片', '連到 YouTube，請等一下');
  await clip.load(VIDEO_ID);
  if (!run || run.dead) throw new Stopped();
  run.skip = false;
  $('btn-skip').hidden = !full;
  clipView('先看一次', full ? '看完就開始學，也可以按跳過' : '');
  await playClip(0, full ? VIDEO_END : 0.8, 1, { cues: false });
  run.skip = false;
  $('btn-skip').hidden = true;
}

async function start(kind) {
  const idol = document.querySelector('[name=song]:checked').value === 'idol';
  const me = (run = { camera: false, dead: false, fail() {} });
  upperOnly = $('opt-upper').checked;
  paused = false;
  landmarks = angles = null;
  let lock;
  try {
    useSong().unlock().catch(() => {});
    // 一定要在點按鈕的當下說第一句，手機才會放行後面的語音
    // YouTube 歌曲會先播影片，開場白留到站位時再說
    say(idol ? '先看一次影片' : kind === 'watch' ? '先看我跳一次' : HELLO, { now: true });
    lostFor = 0;
    show(null);
    clearView();
    $('btn-skip').hidden = true;
    navigator.wakeLock?.request('screen').then((l) => { if (me.dead) l.release(); else lock = l; }).catch(() => {});
    if (idol) await previewClip(kind !== 'dance');
    if (kind === 'watch') {
      for (let again = false; ; again = true) {
        if (!idol) await dance(FULL_SONG, FULL_BPM, { scored: false, title: '看一次示範' });
        else if (again) await previewClip(true);
        if (await card({ title: '看完了，換你試試', right: '再看一次', left: '開鏡頭開始學' }) === 'left') { kind = 'learn'; break; }
        me.camera = false;
      }
    }
    if (!sim) {
      stage.clip = false;
      stage.layout();
      view.title = '打開鏡頭';
      view.sub = '請在瀏覽器跳出的視窗按「允許」';
      await tracker.openCamera();
      if (me.dead) throw new Stopped();
      view.title = '準備中';
      view.sub = '第一次需要下載動作辨識模型，請等一下';
      await tracker.loadModel((p) => {
        if (me.dead) return;
        view.sub = p < 1 ? `第一次需要下載動作辨識模型 ${Math.round(p * 100)}%` : '正在啟動動作辨識，手機可能要等十幾秒';
      });
      if (me.dead) throw new Stopped();
    }
    me.camera = true;
    stage.clip = false;
    stage.layout();
    if (idol) say(HELLO);
    await calibrate();
    if (idol) {
      if (kind === 'learn') await teachClip(PARTS);
      await performClip(kind === 'learn' ? 0.75 : 1);
    }
    if (kind === 'learn') await learn();
    await perform();
  } catch (e) {
    if (e instanceof Stopped || me.dead) return;
    console.error(e);
    failed(e);
  } finally {
    lock?.release();
  }
}
function stop() {
  if (paused) togglePause(false);
  const me = run;
  run = null;
  if (me) { me.dead = true; me.fail(new Stopped()); }
  practice.pause();
  song?.stop();
  clip.pause();
  voice.stop();
  $('sound').hidden = true;
  tracker.closeCamera();
  clearView();
  showSteps(0, 0);
  view.color = COLORS.A;
  show('home');
}
function failed(e) {
  stop();
  const [title, text] = {
    NotAllowedError: ['鏡頭沒有打開', '請點網址列旁的鏡頭圖示，改成「允許」，再試一次。'],
    NotFoundError: ['找不到鏡頭', '請接上鏡頭，或換成手機、筆電再試一次。'],
    NotReadableError: ['鏡頭正在被使用', '請關掉其他使用鏡頭的程式（例如視訊會議），再試一次。'],
    InsecureContext: ['這個網址不能用鏡頭', '請改用 https 開頭的網址。'],
    VideoError: ['影片播不出來', '可能是網路、廣告阻擋程式，或作者關閉了嵌入。可以再試一次，或回首頁改選入門舞曲。'],
    ModelError: /^download/.test(e.message)
      ? ['動作辨識下載失敗', '請確認網路連線，再試一次。']
      : ['動作辨識沒有啟動', '手機可能太忙。請關掉其他分頁或低耗電模式，再試一次。'],
  }[e.name] ?? ['出了一點問題', '請重新整理頁面再試一次。'];
  $('card-title').textContent = title;
  $('card-text').textContent = e.name === 'ModelError' ? `${text}（代碼 ${e.message.slice(0, 80)}）` : text;
  $('card-list').replaceChildren();
  $('card-right').textContent = '再試一次';
  $('card-left').textContent = '只看示範，不開鏡頭';
  $('card-right').onclick = () => start('learn');
  $('card-left').onclick = () => start('watch');
  show('card');
  $('card-title').focus();
}
function togglePause(on = !paused) {
  if (!run || on === paused) return;
  paused = on;
  $('btn-pause').ariaLabel = on ? '繼續' : '暫停';
  $('btn-pause').classList.toggle('on', on);
  if (stage.clip) { if (on) source.pause(); else if (run.clipOn) source.resume(); }
  if (on) { voice.stop(); song.pause(); stage.pop('暫停中', false, true); } else { tracker.frameAt = performance.now(); song.resume(); stage.popText.setAlpha(0); }
}

for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => start(b.dataset.go);
$('card-home').onclick = stop;
$('btn-quit').onclick = stop;
$('btn-prev').onclick = () => switchStep(-1);
$('btn-next').onclick = () => switchStep(1);
$('btn-skip').onclick = () => { if (run) run.skip = true; };
$('btn-test').onclick = () => {
  if (muted) setMuted(false); // 要測試聲音，就先取消靜音
  useSong().unlock().catch(() => {});
  song.start(FULL_BPM, (i) => (i < 1 ? 'B' : null));
  say(IOS ? '有聽到音樂嗎？' : '嗨！聽得到音樂和我的聲音嗎？', { now: true });
  $('test-note').hidden = false;
};
$('sound').onclick = () => { song?.unlock().catch(() => {}); say('聽得到了嗎？我們繼續', { now: true }); };
$('stuck').onclick = () => location.reload();
$('btn-pause').onclick = () => togglePause();
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && run) stop();
  if (e.key === 'ArrowLeft' && e.target !== seek) switchStep(-1);
  if (e.key === 'ArrowRight' && e.target !== seek) switchStep(1);
  if (e.key === ' ' && run && e.target.tagName !== 'BUTTON') { e.preventDefault(); togglePause(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && $('panel').hidden) togglePause(true); });
view.color = COLORS.A;
show('home');
// 網址加 ?debug=1 會顯示鏡頭狀態，手機出問題時截圖就能判斷
if (new URLSearchParams(location.search).has('debug')) {
  const box = Object.assign(document.createElement('pre'), { id: 'debug' });
  document.body.append(box);
  let last = 0, lastDrawn = 0;
  setInterval(() => {
    const t = tracker.stream?.getVideoTracks()[0], n = tracker.frames ?? 0;
    box.textContent = [
      `第 ${VERSION} 版 畫面 ${drawn - lastDrawn}fps`,
      `鏡頭 ${t ? `${t.readyState}${t.muted ? ' 中斷' : ''}` : '未開'} ${video.paused ? '暫停' : '播放'} ${n - last}fps ${tracker.width}x${tracker.height}`,
      `重連 ${tracker.recoveries} 重啟 ${tracker.restarts} 亮度 ${Math.round(tracker.light ?? -1)} 偵測 ${tracker.delegate ?? '-'} ${Math.round(tracker.cost)}ms ${tracker.landmarks ? '有人' : '沒人'}`,
      `音樂 ${song?.ctx.state ?? '-'} 語音 ${globalThis.speechSynthesis ? speechSynthesis.getVoices().length : '不支援'} ${voice.busy ? '說話中' : ''}`,
    ].join('\n');
    last = n;
    lastDrawn = drawn;
  }, 1000);
}
if (sim) voice.log = [];
if (sim) window.__dance = { voice, clip, view, stage, song: () => song, run: () => run, tracker };
