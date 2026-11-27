# 剧场灯光走台页

一个用于剧场排练走台的灯光提示（cue）演练页面：Python 提供静态页面，
浏览器端用原生 JavaScript 完成全部灯光计算与交互，无第三方前端依赖。

## 功能

- **内置提示表**：4 盏灯、9 条提示，含多组淡变中途交接，从全灭开始。
- **播放 / 暂停 / 归零**：requestAnimationFrame 按墙钟时间推进，空格键切换播放。
- **任意拖动**：时间轴可拖到任意时刻；亮度是时间的纯函数，直接计算的结果
  与从头播放到该时刻完全一致。
- **可编辑提示**：目标亮度（留空表示本提示不改变该灯）、触发时间、淡变时长
  均可改；改动后当前时刻立即按新提示重算。支持新增 / 删除 / 恢复内置表。
- **线性淡变与交接**：每盏灯独立按提示线性淡变；淡变中途收到下一条提示时，
  以“当时按原提示算出的亮度”为新起点继续淡变；提示未涉及的灯照常运行。
- **临时固定（试灯）**：可固定任意一盏灯的亮度，播放与拖动期间保持不变，
  固定期间还能手动调亮度；解除固定后立即回到当前时刻按提示应有的亮度。

## 目录结构

```
server.py               # 标准库 http.server 静态服务
Dockerfile              # python:3.11-slim，非 root 运行，含 healthcheck
docker-compose.yml      # 一键启动，映射 8000 端口
static/
  index.html
  style.css
  js/
    engine.js           # 纯逻辑引擎：lightLevelsAt(time, cues, lights, pinned)
    default-cues.js     # 内置灯具与提示表
    app.js              # 页面交互（原生 JS）
tests/
  engine.test.js        # 引擎单元测试（node，12 项）
  dom.test.js           # 页面级集成测试，零依赖 DOM 桩（node，7 项）
```

## 用 Docker Compose 启动

```bash
docker compose up --build
# 浏览器打开 http://localhost:8000/
```

## 不用 Docker 的本地运行

```bash
python3 server.py            # 默认 0.0.0.0:8000，可用 PORT 覆盖
```

## 自测

```bash
node tests/engine.test.js    # 淡变交接、拖动一致性、固定/解除、编辑重算等
node tests/dom.test.js       # 播放、拖动、编辑、固定、增删提示的页面级测试
```

## 核心计算约定

`engine.js` 对每盏灯按时间顺序遍历涉及它的提示：每遇到一条新提示，先把上一段
淡变结算到该提示的触发时刻（中途交接取到的就是原提示在该时刻的亮度），再以此
为起点向新目标线性淡变。因此任意时刻都可以独立重算，不需要保存播放过程状态，
天然支持拖动与提示编辑后的重算。
