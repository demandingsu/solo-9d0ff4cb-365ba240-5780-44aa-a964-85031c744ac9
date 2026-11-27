/*
 * 剧场灯光走台 —— 纯逻辑引擎（无 DOM 依赖）。
 * 浏览器中挂到 window.LxEngine，Node 中通过 module.exports 引入，供自动化测试使用。
 *
 * 规则：
 *  - 每盏灯独立按提示（cue）序列线性淡变；提示未涉及的灯保持当前淡变不变。
 *  - 淡变中途收到下一条提示时，以“当前时刻按原提示算出的亮度”为新起点，继续向新目标淡变。
 *  - 亮度是时间的纯函数：任意时刻直接计算的结果，与从头播放到该时刻完全一致，支持任意拖动。
 *  - 固定（pin）的灯始终返回固定亮度；解除固定后立即恢复当前时刻按提示应有的亮度。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LxEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /** 按触发时间稳定排序（同一时刻按 id 次序确定地处理），不修改原数组。 */
  function sortedCues(cues) {
    return cues
      .map(function (c) {
        return {
          id: c.id,
          time: Number(c.time),
          fade: Math.max(0, Number(c.fade) || 0),
          levels: c.levels || {},
        };
      })
      .sort(function (a, b) {
        return (a.time - b.time) || (a.id - b.id);
      });
  }

  /**
   * 计算 time 时刻所有灯的亮度。
   * @param {number} time 当前时间（秒）
   * @param {Array}  cues 提示表
   * @param {Array<string>} lightIds 灯编号列表
   * @param {Object<string, number>} [pinned] 被固定的灯 -> 固定亮度
   * @returns {Object<string, number>} 灯编号 -> 亮度 0..100
   */
  function lightLevelsAt(time, cues, lightIds, pinned) {
    pinned = pinned || {};
    const ordered = sortedCues(cues);
    const result = {};

    lightIds.forEach(function (lightId) {
      if (Object.prototype.hasOwnProperty.call(pinned, lightId)) {
        result[lightId] = clamp(Number(pinned[lightId]) || 0, 0, 100);
        return;
      }

      // 当前正在进行的淡变段；每遇到一条涉及本灯的提示就先把上一段结算掉。
      let level = 0;        // 上一段结算后的亮度（交接点/落定点/瞬变点）
      let start = 0;        // 当前段起点亮度
      let segStart = 0;     // 当前段开始时间
      let segEnd = 0;       // 当前段结束时间
      let goal = 0;         // 当前段目标亮度
      let active = false;   // 是否有进行中的淡变段

      for (let i = 0; i < ordered.length; i++) {
        const cue = ordered[i];
        const tgt = cue.levels[lightId];
        if (tgt === undefined || tgt === null || cue.time > time) {
          // 该提示不涉及本灯，或提示尚未触发：本灯不受影响
          if (cue.time > time) break;
          continue;
        }

        const nextGoal = clamp(Number(tgt) || 0, 0, 100);

        // 结算上一段到本提示触发时刻。
        // 淡变中途收到新提示时，取到的正是当时按原提示算出的亮度（淡变交接）。
        if (active) {
          const p = clamp((cue.time - segStart) / (segEnd - segStart), 0, 1);
          level = start + (goal - start) * p;
          active = false;
        }

        if (cue.fade === 0) {
          // 瞬变：直接跳到目标亮度
          level = nextGoal;
        } else {
          // 以触发时刻亮度为起点，向新目标线性淡变
          start = level;
          segStart = cue.time;
          segEnd = cue.time + cue.fade;
          goal = nextGoal;
          active = true;
        }
      }

      if (active) {
        const p = clamp((time - segStart) / (segEnd - segStart), 0, 1);
        level = start + (goal - start) * p;
      }

      result[lightId] = clamp(level, 0, 100);
    });

    return result;
  }

  /** 整条提示表覆盖到的最晚时刻（含淡变收尾），外加留白。 */
  function timelineDuration(cues, margin) {
    let end = 0;
    cues.forEach(function (c) {
      const t = Number(c.time) || 0;
      const f = Math.max(0, Number(c.fade) || 0);
      if (t + f > end) end = t + f;
    });
    return Math.max(10, end + (margin === undefined ? 2 : margin));
  }

  function nextCueId(cues) {
    return cues.reduce(function (m, c) { return Math.max(m, Number(c.id) || 0); }, 0) + 1;
  }

  return {
    clamp: clamp,
    sortedCues: sortedCues,
    lightLevelsAt: lightLevelsAt,
    timelineDuration: timelineDuration,
    nextCueId: nextCueId,
  };
});
