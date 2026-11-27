/* 剧场灯光走台 —— 页面交互（原生 JavaScript，无第三方依赖）。 */
(function () {
  'use strict';

  const Engine = window.LxEngine;
  const seed = window.LxDefaultCues.clone();
  const LIGHTS = seed.lights;
  const LIGHT_IDS = LIGHTS.map(function (l) { return l.id; });

  // ---- 应用状态 ----
  let cues = seed.cues;                 // 可编辑的提示表
  let currentTime = 0;                  // 当前时间（秒）
  let playing = false;
  let rafId = null;
  let lastTs = null;
  const pinned = {};                    // lightId -> 固定亮度；空对象表示没有固定的灯

  // ---- DOM ----
  const $ = function (id) { return document.getElementById(id); };
  const playBtn = $('playBtn');
  const stopBtn = $('stopBtn');
  const resetBtn = $('resetCuesBtn');
  const addBtn = $('addCueBtn');
  const seek = $('seek');
  const timeNow = $('timeNow');
  const timeMax = $('timeMax');
  const cueMarkers = $('cueMarkers');
  const lightsEl = $('lights');
  const cueBody = $('cueBody');

  function duration() { return Engine.timelineDuration(cues); }

  // ---- 渲染：灯具区 ----
  function renderLights(levels) {
    if (!lightsEl.dataset.ready) {
      lightsEl.dataset.ready = '1';
      LIGHTS.forEach(function (light) {
        const card = document.createElement('div');
        card.className = 'light-card';
        card.dataset.light = light.id;
        card.innerHTML =
          '<div class="light-title">' +
            '<span><span class="light-name"></span><span class="light-id"></span></span>' +
            '<span class="light-level">0</span>' +
          '</div>' +
          '<div class="light-bar"><div class="light-fill"></div></div>' +
          '<div class="light-tools">' +
            '<input type="range" min="0" max="100" step="1" value="0" class="pin-slider">' +
            '<button type="button" class="pin-btn">固定</button>' +
          '</div>' +
          '<div class="pin-note" hidden>已固定：播放与拖动期间保持此亮度</div>';
        card.querySelector('.light-name').textContent = light.name;
        card.querySelector('.light-id').textContent = light.id;

        const slider = card.querySelector('.pin-slider');
        const pinBtn = card.querySelector('.pin-btn');

        slider.addEventListener('input', function () {
          if (!Object.prototype.hasOwnProperty.call(pinned, light.id)) return;
          pinned[light.id] = Number(slider.value);
          updateLights(); // 固定亮度改变，立即反映
        });

        pinBtn.addEventListener('click', function () {
          if (Object.prototype.hasOwnProperty.call(pinned, light.id)) {
            // 解除固定：立即回到当前时刻按提示应有的亮度（由统一渲染完成）
            delete pinned[light.id];
          } else {
            // 固定当前显示亮度（即当前时刻的亮度，播放/拖动都会保留）
            pinned[light.id] = Engine.lightLevelsAt(currentTime, cues, LIGHT_IDS, pinned)[light.id];
          }
          renderLights(Engine.lightLevelsAt(currentTime, cues, LIGHT_IDS, pinned));
        });

        lightsEl.appendChild(card);
      });
    }

    LIGHT_IDS.forEach(function (id) {
      const card = lightsEl.querySelector('[data-light="' + id + '"]');
      const isPinned = Object.prototype.hasOwnProperty.call(pinned, id);
      const value = levels[id];
      card.classList.toggle('pinned', isPinned);
      card.querySelector('.light-level').textContent = value.toFixed(1);
      card.querySelector('.light-fill').style.width = value.toFixed(2) + '%';
      const slider = card.querySelector('.pin-slider');
      slider.value = Math.round(value);
      const pinBtn = card.querySelector('.pin-btn');
      pinBtn.textContent = isPinned ? '解除固定' : '固定';
      pinBtn.classList.toggle('on', isPinned);
      card.querySelector('.pin-note').hidden = !isPinned;
    });
  }

  function updateLights() {
    renderLights(Engine.lightLevelsAt(currentTime, cues, LIGHT_IDS, pinned));
  }

  // ---- 渲染：提示表（结构变化时整体重建） ----
  function renderCueTable() {
    cueBody.innerHTML = '';
    const rows = Engine.sortedCues(cues);
    rows.forEach(function (cue) {
      const tr = document.createElement('tr');
      tr.dataset.cueId = cue.id;
      tr.innerHTML =
        '<td class="cue-id">#' + cue.id + '</td>' +
        '<td><input type="number" min="0" step="0.5" class="f-time"></td>' +
        '<td><input type="number" min="0" step="0.5" class="f-fade"></td>' +
        LIGHT_IDS.map(function () { return '<td class="lvl"><input type="number" min="0" max="100" step="1" class="f-lvl"></td>'; }).join('') +
        '<td><button type="button" class="del-btn">删除</button></td>';

      tr.querySelector('.f-time').value = cue.time;
      tr.querySelector('.f-fade').value = cue.fade;
      LIGHT_IDS.forEach(function (lid, idx) {
        const input = tr.querySelectorAll('.f-lvl')[idx];
        const v = cue.levels[lid];
        if (v !== undefined && v !== null) input.value = v;
        input.addEventListener('input', function () {
          const target = cues.find(function (c) { return c.id === cue.id; });
          if (!target) return;
          if (input.value === '') {
            delete target.levels[lid]; // 留空：本提示不改变该灯
          } else {
            target.levels[lid] = Engine.clamp(Number(input.value) || 0, 0, 100);
          }
          // 改完立即按新提示重算当前时刻
          refreshAfterCueChange();
        });
      });

      tr.querySelector('.f-time').addEventListener('input', function (e) {
        const target = cues.find(function (c) { return c.id === cue.id; });
        if (target) {
          target.time = Math.max(0, Number(e.target.value) || 0);
          refreshAfterCueChange();
        }
      });
      tr.querySelector('.f-fade').addEventListener('input', function (e) {
        const target = cues.find(function (c) { return c.id === cue.id; });
        if (target) {
          target.fade = Math.max(0, Number(e.target.value) || 0);
          refreshAfterCueChange();
        }
      });
      tr.querySelector('.del-btn').addEventListener('click', function () {
        cues = cues.filter(function (c) { return c.id !== cue.id; });
        fullRender();
      });

      cueBody.appendChild(tr);
    });
  }

  function refreshAfterCueChange() {
    updateMarkersAndRange();
    updateLights();       // 早先提示被修改：当前时刻立即按新提示重算
    updateClockAndSeek();
  }

  // ---- 时间轴 ----
  function updateMarkersAndRange() {
    const d = duration();
    seek.max = d.toFixed(1);
    timeMax.textContent = d.toFixed(1);
    cueMarkers.innerHTML = '';
    Engine.sortedCues(cues).forEach(function (cue) {
      const m = document.createElement('div');
      m.className = 'cue-marker';
      m.style.left = (Math.min(1, cue.time / d) * 100) + '%';
      m.title = '#' + cue.id + ' @ ' + cue.time + 's';
      cueMarkers.appendChild(m);
    });
  }

  function updateClockAndSeek() {
    const d = duration();
    if (currentTime > d) currentTime = d;
    seek.value = currentTime.toFixed(1);
    timeNow.textContent = currentTime.toFixed(1);
  }

  function fullRender() {
    renderCueTable();
    updateMarkersAndRange();
    updateClockAndSeek();
    updateLights();
  }

  // ---- 播放控制 ----
  function setPlaying(next) {
    playing = next;
    playBtn.textContent = playing ? '⏸ 暂停' : '▶ 播放';
    if (playing) {
      lastTs = null;
      rafId = requestAnimationFrame(tick);
    } else if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function tick(ts) {
    if (!playing) return;
    if (lastTs === null) lastTs = ts;
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    currentTime += dt;
    const d = duration();
    if (currentTime >= d) {
      currentTime = d;
      updateClockAndSeek();
      updateLights();
      setPlaying(false);
      return;
    }
    updateClockAndSeek();
    updateLights();
    rafId = requestAnimationFrame(tick);
  }

  // ---- 事件绑定 ----
  playBtn.addEventListener('click', function () { setPlaying(!playing); });

  stopBtn.addEventListener('click', function () {
    setPlaying(false);
    currentTime = 0;
    updateClockAndSeek();
    updateLights();
  });

  // 拖动时间轴：亮度由引擎按时间直接计算，与从头播放结果一致
  seek.addEventListener('input', function () {
    setPlaying(false);
    currentTime = Number(seek.value);
    updateClockAndSeek();
    updateLights();
  });

  addBtn.addEventListener('click', function () {
    const id = Engine.nextCueId(cues);
    cues.push({ id: id, time: Math.round(currentTime * 2) / 2, fade: 2, levels: {} });
    fullRender();
  });

  resetBtn.addEventListener('click', function () {
    const fresh = window.LxDefaultCues.clone();
    cues = fresh.cues;
    currentTime = 0;
    Object.keys(pinned).forEach(function (k) { delete pinned[k]; });
    setPlaying(false);
    fullRender();
  });

  document.addEventListener('keydown', function (e) {
    if (e.code === 'Space' && !/INPUT|TEXTAREA|BUTTON/.test(e.target.tagName)) {
      e.preventDefault();
      setPlaying(!playing);
    }
  });

  // ---- 初始渲染：全灭开始 ----
  fullRender();
})();
