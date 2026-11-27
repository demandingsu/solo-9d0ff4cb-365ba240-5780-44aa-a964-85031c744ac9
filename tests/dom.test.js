/* 页面级集成自测：node tests/dom.test.js
 * 用零依赖的最小 DOM 桩加载真实的 index.html 与三份浏览器脚本，
 * 模拟：初始全灭、播放推进、拖动 seek、编辑提示重算、固定/解除固定、归零。 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log('  ✓ ' + name); }
function approx(a, b, eps) {
  assert.ok(Math.abs(a - b) <= (eps === undefined ? 1e-6 : eps), '期望 ' + b + '，实际 ' + a);
}
// 页面数值显示保留 1 位小数，断言显示值时使用
const DISP_EPS = 0.051;

// ---------- 最小 DOM 桩 ----------
function parseHTML(html) {
  const nodes = [];
  const voidTags = { INPUT: true, BR: true, HR: true, IMG: true, META: true, LINK: true };
  const re = /<(\w+)([^>]*?)(\/?)>|<\/(\w+)>/g;
  const stack = [{ children: nodes }];
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) {
      const el = new El(m[1]);
      const attrRe = /([\w-]+)="([^"]*)"/g;
      let am;
      while ((am = attrRe.exec(m[2])) !== null) {
        el.setAttribute(am[1], am[2]);
      }
      stack[stack.length - 1].children.push(el);
      // 自闭合（<x/>）或原生 void 元素不入栈
      if (!m[3] && !voidTags[el.tagName]) stack.push(el);
    } else if (m[4] && stack.length > 1) {
      stack.pop();
    }
  }
  return nodes;
}

class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attributes = {};
    // dataset 与 attributes 双向同步（模拟浏览器行为）
    this.dataset = new Proxy(this.attributes, {
      get(obj, key) { return obj['data-' + key]; },
      set(obj, key, val) { obj['data-' + key] = String(val); return true; },
      has(obj, key) { return ('data-' + key) in obj; },
    });
    this.style = {};
    this._listeners = {};
    this.hidden = false;
    this._text = '';
    this._innerHTML = '';
    this.value = '';
  }
  get textContent() {
    return this._text + this.children.map(function (c) { return c.textContent; }).join('');
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(html) {
    this._innerHTML = html;
    this.children = [];
    this._text = '';
    parseHTML(html).forEach((c) => this.appendChild(c));
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
  }
  getAttribute(k) { return this.attributes[k]; }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  dispatch(type, ev) {
    (this._listeners[type] || []).forEach(function (fn) {
      fn(ev || { target: null, preventDefault() {} });
    });
  }
  // 仅实现页面用到的查询（支持 ".a"、"tag.a"、"[attr="v"]"）
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  querySelectorAll(sel) {
    const out = [];
    const attrMatch = sel.match(/^\[([\w-]+)="([^"]*)"\]$/);
    const mm = sel.match(/^([a-z]*)?\.([\w-]+)$/);
    const tag = mm && mm[1] ? mm[1].toUpperCase() : null;
    const cls = mm ? mm[2] : null;
    const walk = function (el) {
      el.children.forEach(function (c) {
        let ok = true;
        if (attrMatch) ok = c.attributes[attrMatch[1]] === attrMatch[2];
        if (cls) {
          const classes = (c.attributes.class || '').split(/\s+/);
          ok = classes.indexOf(cls) >= 0 && (!tag || c.tagName === tag);
        }
        if (ok) out.push(c);
        walk(c);
      });
    };
    walk(this);
    return out;
  }
  get classList() {
    const self = this;
    return {
      toggle(name, on) {
        const cls = (self.attributes.class || '').split(/\s+/).filter(Boolean);
        const i = cls.indexOf(name);
        if (on === undefined) on = i < 0;
        if (on && i < 0) cls.push(name);
        if (!on && i >= 0) cls.splice(i, 1);
        self.attributes.class = cls.join(' ');
      },
    };
  }
}

const ids = {};
const document = {
  getElementById(id) { return ids[id] || null; },
  createElement(tag) { return new El(tag); },
  addEventListener() {},
};

// requestAnimationFrame：同步收集回调，由测试手动驱动时间
let rafQueue = [];
let now = 0;
const sandbox = {
  console,
  document,
  requestAnimationFrame(fn) { rafQueue.push(fn); return rafQueue.length; },
  cancelAnimationFrame() { rafQueue = []; },
  performance: { now: () => now },
};
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);

// 先建页面 id 元素（模拟 DOM 就绪），再按 index.html 的顺序加载脚本
function buildIds() {
  ['playBtn', 'stopBtn', 'resetCuesBtn', 'addCueBtn', 'seek', 'timeNow',
    'timeMax', 'cueMarkers', 'lights', 'cueBody'].forEach(function (id) {
    ids[id] = new El(id === 'seek' ? 'input' : 'div');
  });
  ids.seek.value = '0';
}
buildIds();

const root = path.join(__dirname, '..', 'static');
['js/engine.js', 'js/default-cues.js', 'js/app.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
});

const Engine = sandbox.LxEngine;
const IDS = ['L1', 'L2', 'L3', 'L4'];

function cardLevel(lightId) {
  const card = ids.lights.children.find(function (c) { return c.dataset.light === lightId; });
  return Number(card.querySelector('.light-level').textContent);
}
function cardPinned(lightId) {
  const card = ids.lights.children.find(function (c) { return c.dataset.light === lightId; });
  return (card.attributes.class || '').indexOf('pinned') >= 0;
}
function pinButton(lightId) {
  const card = ids.lights.children.find(function (c) { return c.dataset.light === lightId; });
  return card.querySelector('.pin-btn');
}
function pinSlider(lightId) {
  const card = ids.lights.children.find(function (c) { return c.dataset.light === lightId; });
  return card.querySelector('.pin-slider');
}
// 驱动 rAF 播放 wallMs 毫秒。浏览器首帧回调与播放起点几乎同一时刻（dt≈0），
// 这里首帧以当前 now 触发，之后每 50ms 一帧。返回实际经过的墙钟时间。
function advance(wallMs) {
  const start = now;
  const target = start + wallMs;
  let first = true;
  while (first || now + 50 <= target) {
    if (!first) now += 50;
    first = false;
    const q = rafQueue.slice(); // 快照：执行期间新注册的回调留给下一帧
    rafQueue = [];
    q.forEach(function (fn) { fn(now); });
    if (rafQueue.length === 0) break; // 播放结束自动停
  }
  return (now - start) / 1000;
}

// ---------- 测试 ----------
test('页面初始渲染：4 盏灯全灭，提示表 9 条，时间为 0', function () {
  assert.strictEqual(ids.lights.children.length, 4);
  IDS.forEach(function (id) { approx(cardLevel(id), 0); });
  assert.strictEqual(ids.cueBody.children.length, 9);
  assert.strictEqual(ids.timeNow.textContent, '0.0');
});

test('播放 2.5 秒后亮度与引擎直算一致，暂停生效', function () {
  ids.playBtn.dispatch('click');                 // 播放
  const elapsed = advance(2500);
  ids.playBtn.dispatch('click');                 // 暂停
  const shownT = Number(ids.timeNow.textContent);
  approx(shownT, elapsed, 1e-9);
  const expect = Engine.lightLevelsAt(elapsed, sandbox.LxDefaultCues.CUES, IDS);
  IDS.forEach(function (id) { approx(cardLevel(id), expect[id], DISP_EPS); });
  const frozen = cardLevel('L1');
  advance(500);                                  // 暂停后 rAF 不再推进
  approx(cardLevel('L1'), frozen, DISP_EPS);
});

test('拖动 seek 到任意时刻，结果等于从头播放到该时刻', function () {
  ids.seek.value = '6.3';
  ids.seek.dispatch('input', { target: ids.seek });
  const expect = Engine.lightLevelsAt(6.3, sandbox.LxDefaultCues.CUES, IDS);
  IDS.forEach(function (id) { approx(cardLevel(id), expect[id], DISP_EPS); });
  assert.strictEqual(ids.playBtn.textContent, '▶ 播放'); // 拖动会暂停
});

test('修改早先提示后当前时刻立即按新提示重算', function () {
  ids.seek.value = '2';
  ids.seek.dispatch('input', { target: ids.seek });
  const before = cardLevel('L1');
  const firstRow = ids.cueBody.children[0];      // 排序后第一行 = cue#1
  const l1Input = firstRow.querySelectorAll('.f-lvl')[0];
  l1Input.value = '100';
  l1Input.dispatch('input', { target: l1Input });
  const after = cardLevel('L1');
  assert.ok(Math.abs(after - before) > DISP_EPS, '亮度应随编辑变化');
  const expect = Engine.lightLevelsAt(2, JSON.parse(JSON.stringify(
    sandbox.LxDefaultCues.CUES.map(function (c) {
      return c.id === 1 ? Object.assign({}, c, { levels: Object.assign({}, c.levels, { L1: 100 }) }) : c;
    }))), IDS);
  approx(after, expect.L1, DISP_EPS);
});

test('固定一盏灯后播放与拖动都保持，解除立即回到应有亮度', function () {
  pinButton('L3').dispatch('click');
  assert.ok(cardPinned('L3'));
  const pinnedValue = cardLevel('L3');

  // 播放推进，固定值不变
  ids.playBtn.dispatch('click');
  advance(2000);
  ids.playBtn.dispatch('click');
  approx(cardLevel('L3'), pinnedValue, DISP_EPS);

  // 拖动到别处，固定值仍不变；其他灯正常
  ids.seek.value = '14';
  ids.seek.dispatch('input', { target: ids.seek });
  approx(cardLevel('L3'), pinnedValue, DISP_EPS);
  const expect = Engine.lightLevelsAt(14, sandbox.LxDefaultCues.CUES, IDS);
  IDS.filter(function (id) { return id !== 'L3'; }).forEach(function (id) {
    approx(cardLevel(id), expect[id], DISP_EPS);
  });

  // 固定期间可拖动固定亮度
  pinSlider('L3').value = '77';
  pinSlider('L3').dispatch('input', { target: pinSlider('L3') });
  approx(cardLevel('L3'), 77, DISP_EPS);

  // 解除固定：立即回到当前时刻按提示应有的亮度
  pinButton('L3').dispatch('click');
  assert.ok(!cardPinned('L3'));
  approx(cardLevel('L3'), expect.L3, DISP_EPS);
});

test('归零按钮回到 0 秒并暂停，未固定的灯全灭', function () {
  ids.stopBtn.dispatch('click');
  approx(Number(ids.seek.value), 0, 0);
  IDS.forEach(function (id) { approx(cardLevel(id), 0, DISP_EPS); });
});

test('新增/删除提示与恢复内置表可用', function () {
  const n0 = ids.cueBody.children.length;
  ids.addCueBtn.dispatch('click');
  assert.strictEqual(ids.cueBody.children.length, n0 + 1);
  ids.cueBody.children[ids.cueBody.children.length - 1]
    .querySelector('.del-btn').dispatch('click');
  assert.strictEqual(ids.cueBody.children.length, n0);
  ids.resetCuesBtn.dispatch('click');
  assert.strictEqual(ids.cueBody.children.length, 9);
  IDS.forEach(function (id) { approx(cardLevel(id), 0, DISP_EPS); });
});

console.log('\n页面级集成测试全部通过：' + passed + ' 项。');
