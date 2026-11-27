/* 内置走台提示表：4 盏灯，从全灭开始，包含多组淡变中途交接。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LxDefaultCues = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIGHTS = [
    { id: 'L1', name: '面光 1' },
    { id: 'L2', name: '面光 2' },
    { id: 'L3', name: '侧光' },
    { id: 'L4', name: '逆光' },
  ];

  // time/fade 单位：秒；levels 只列出本提示要改变的灯，未列出的灯照常运行
  const CUES = [
    { id: 1, time: 1,  fade: 3, levels: { L1: 80, L2: 60 } },
    { id: 2, time: 3,  fade: 4, levels: { L3: 70, L1: 30 } }, // L1 淡到 80 的途中改目标 30（交接）
    { id: 3, time: 5,  fade: 2, levels: { L4: 50 } },
    { id: 4, time: 7,  fade: 4, levels: { L1: 90, L2: 10 } }, // L1/L2 再次在淡变中交接
    { id: 5, time: 10, fade: 2, levels: { L3: 20 } },
    { id: 6, time: 12, fade: 5, levels: { L4: 90, L1: 0 } },
    { id: 7, time: 15, fade: 3, levels: { L2: 85 } },
    { id: 8, time: 18, fade: 4, levels: { L1: 50, L3: 100 } },
    { id: 9, time: 21, fade: 3, levels: { L2: 0, L4: 0 } },
  ];

  function clone() {
    return {
      lights: LIGHTS.map(function (l) { return { id: l.id, name: l.name }; }),
      cues: CUES.map(function (c) {
        return { id: c.id, time: c.time, fade: c.fade, levels: Object.assign({}, c.levels) };
      }),
    };
  }

  return { LIGHTS: LIGHTS, CUES: CUES, clone: clone };
});
