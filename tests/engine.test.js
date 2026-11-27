/* 灯光引擎自测：node tests/engine.test.js
 * 覆盖：线性淡变、淡变中途交接、未涉及灯具照常运行、拖动与从头播放一致、
 *       编辑早先提示后重算、固定/解除固定、边界与瞬变。 */
'use strict';

const assert = require('assert');
const Engine = require('../static/js/engine.js');
const seed = require('../static/js/default-cues.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ✓ ' + name);
}
function approx(actual, expected, eps) {
  assert.ok(Math.abs(actual - expected) <= (eps === undefined ? 1e-9 : eps),
    '期望 ' + expected + '，实际 ' + actual);
}

const IDS = ['L1', 'L2', 'L3', 'L4'];

// 1. 全灭起点
test('初始时刻所有灯全灭', function () {
  const lv = Engine.lightLevelsAt(0, seed.CUES, IDS);
  IDS.forEach(function (id) { assert.strictEqual(lv[id], 0); });
});

// 2. 基础线性淡变：t=2.5 时 L1 从 0 用 3s 淡到 80 的中点
test('线性淡变中点亮度正确', function () {
  const lv = Engine.lightLevelsAt(2.5, seed.CUES, IDS);
  approx(lv.L1, 40);
  approx(lv.L2, 30);
  approx(lv.L3, 0); // 尚未触发
});

// 3. 淡变中途交接：L1 在 t=3 收到新目标 30（fade 4）
//    原提示 t=1 fade3 -> 80，t=3 时按原提示亮度 = 80 * (3-1)/3 = 53.333...
test('淡变中途收到新提示：从当时原提示亮度接续淡变', function () {
  const at3 = Engine.lightLevelsAt(3, seed.CUES, IDS);
  approx(at3.L1, 80 * 2 / 3, 1e-9);
  // 交接后再淡 2 秒（到 t=5）：从 53.333 向 30 走 50%
  const at5 = Engine.lightLevelsAt(5, seed.CUES, IDS);
  approx(at5.L1, (80 * 2 / 3 + 30) / 2, 1e-9);
  // cue#2 淡变在 t=7 结束：t=6 处于 3/4 处 = 53.333 + (30-53.333)*0.75
  const at6 = Engine.lightLevelsAt(6, seed.CUES, IDS);
  approx(at6.L1, 80 * 2 / 3 + (30 - 80 * 2 / 3) * 0.75, 1e-9);
  // t=7 落定为 30，随后 cue#4 再次交接向 90 淡变，t=8 为其 1/4 处
  const at7 = Engine.lightLevelsAt(7, seed.CUES, IDS);
  approx(at7.L1, 30, 1e-9);
  const at8 = Engine.lightLevelsAt(8, seed.CUES, IDS);
  approx(at8.L1, 30 + (90 - 30) * 0.25, 1e-9);
});

// 4. 一条提示只涉及部分灯，其他灯按自己的提示照常运行
test('提示未涉及的灯照常运行', function () {
  // cue#2 (t=3) 只动 L3/L1；L2 继续沿 cue#1 (t=1 fade3 ->60) 淡变
  const lv = Engine.lightLevelsAt(3.5, seed.CUES, IDS);
  approx(lv.L2, 60 * (3.5 - 1) / 3, 1e-9);
});

// 5. 拖动一致性：逐秒“播放”推进得到的亮度，必须与直接跳到该时刻完全相同
test('任意时刻直接计算与从头逐刻推进结果一致', function () {
  const grid = [];
  for (let t = 0; t <= 25; t += 0.37) grid.push(Number(t.toFixed(3)));
  grid.forEach(function (t) {
    const direct = Engine.lightLevelsAt(t, seed.CUES, IDS);
    IDS.forEach(function (id) {
      // 用更细的时间网格模拟从头播放到 t
      let prev = Engine.lightLevelsAt(0, seed.CUES, IDS)[id];
      for (let u = 0.01; u <= t + 1e-9; u += 0.01) {
        prev = Engine.lightLevelsAt(Math.min(u, t), seed.CUES, IDS)[id];
      }
      approx(direct[id], prev, 1e-7);
    });
  });
});

// 6. 固定：固定的灯不受播放/拖动影响；其他灯正常
test('固定的灯在任意时刻保持固定亮度，其余灯正常计算', function () {
  const pinned = { L2: 42 };
  [0, 2.5, 6, 12, 24].forEach(function (t) {
    const lv = Engine.lightLevelsAt(t, seed.CUES, IDS, pinned);
    assert.strictEqual(lv.L2, 42);
    const without = Engine.lightLevelsAt(t, seed.CUES, IDS);
    IDS.filter(function (id) { return id !== 'L2'; }).forEach(function (id) {
      approx(lv[id], without[id]);
    });
  });
});

// 7. 解除固定：立即回到当前时刻按提示应有的亮度
test('解除固定后立即恢复提示亮度', function () {
  const pinned = { L1: 77 };
  const t = 9;
  const pinnedLv = Engine.lightLevelsAt(t, seed.CUES, IDS, pinned);
  assert.strictEqual(pinnedLv.L1, 77);
  const freed = Engine.lightLevelsAt(t, seed.CUES, IDS, {});
  const expected = Engine.lightLevelsAt(t, seed.CUES, IDS);
  approx(freed.L1, expected.L1);
});

// 8. 修改早先提示后，当前时刻按新提示重算
test('编辑早先提示后当前时刻立即重算', function () {
  const edited = seed.CUES.map(function (c) {
    return { id: c.id, time: c.time, fade: c.fade, levels: Object.assign({}, c.levels) };
  });
  const t = 2;
  const before = Engine.lightLevelsAt(t, edited, IDS);
  edited[0].fade = 8;          // 把最早一条淡变拉长
  edited[0].levels.L1 = 100;   // 并改变目标
  const after = Engine.lightLevelsAt(t, edited, IDS);
  assert.ok(Math.abs(after.L1 - before.L1) > 1e-6, 'L1 亮度应随提示修改而变化');
  // 手算：修改前 cue#1(t=1,fade3)->80，t=2 处 = 80*(1/3) ≈ 26.67；
  // 修改后 cue#1(t=1,fade8)->100，t=2 处 = 100*(1/8) = 12.5；
  // cue#2 在 t=3 才触发，不影响 t=2。
  approx(before.L1, 80 / 3, 1e-9);
  approx(after.L1, 12.5, 1e-9);
});

// 9. 瞬变（fade=0）立即跳变
test('fade=0 的提示立即跳变', function () {
  const cues = [{ id: 1, time: 2, fade: 0, levels: { L1: 55 } }];
  approx(Engine.lightLevelsAt(1.99, cues, IDS).L1, 0);
  approx(Engine.lightLevelsAt(2, cues, IDS).L1, 55);
  approx(Engine.lightLevelsAt(5, cues, IDS).L1, 55);
});

// 10. 交接点正好落在前一段淡变结束时刻：两段首尾相接，无跳变
test('淡变首尾相接处连续无跳变', function () {
  const cues = [
    { id: 1, time: 0, fade: 4, levels: { L1: 80 } },
    { id: 2, time: 4, fade: 4, levels: { L1: 20 } },
  ];
  approx(Engine.lightLevelsAt(4, cues, IDS).L1, 80);
  approx(Engine.lightLevelsAt(4.001, cues, IDS).L1, 80 - 60 * 0.001 / 4, 1e-9);
  approx(Engine.lightLevelsAt(8, cues, IDS).L1, 20);
});

// 11. 多条同灯提示全部在查询时刻之前：最终落在最后一条目标
test('所有淡变结束后稳定在最终目标', function () {
  const lv = Engine.lightLevelsAt(100, seed.CUES, IDS);
  approx(lv.L1, 50);   // cue#8 最后设定 L1=50
  approx(lv.L2, 0);    // cue#9
  approx(lv.L3, 100);  // cue#8
  approx(lv.L4, 0);    // cue#9
});

// 12. 越界/脏数据不产生越界亮度
test('亮度始终被夹在 0..100，非法输入按 0 处理', function () {
  const cues = [
    { id: 1, time: 0, fade: 2, levels: { L1: 150 } },
    { id: 2, time: 1, fade: 1, levels: { L1: -40 } },
  ];
  [0, 0.5, 1, 2, 3].forEach(function (t) {
    const v = Engine.lightLevelsAt(t, cues, IDS).L1;
    assert.ok(v >= 0 && v <= 100, '亮度越界: ' + v);
  });
  // 目标 150 被夹为 100；t=0.5 为淡变 1/4 处 = 25
  approx(Engine.lightLevelsAt(0.5, cues, IDS).L1, 25);
});

console.log('\n全部通过：' + passed + ' 项测试。');
