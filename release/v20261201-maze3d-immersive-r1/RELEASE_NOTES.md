# v20261201-maze3d-immersive-r1

## Build

- Frontend package: `game-deploy.zip`
  - sha256 `4b9ed1b0574d283952f3fa75fb6564065b412c9149f7600c13439d32d2d542f6`
  - size 181.98 MB
- Backend package: `backend-deploy.zip`
  - sha256 `7fd2c4f01375b23919dc1d98a60d64457acdef7b9a3ad000cc22e5c3fc161b44`
  - size 0.31 MB
- Frontend build version: `v20261201-maze3d-immersive-r1`
- Frontend runtime signature: `player-collision-bottom-aligned-v1`（本轮碰撞运行时未改动，签名保持不变）
- Deploy mode: `pm2-clean-start-runtime-gated-permissions-gated`

## 本轮更新

### 1. 3D 编程迷宫接入主站

- 新增 `/maze3d` 路由，独立 viewport，不再被根布局的 `initialScale=0.5` 缩小
- 迷宫从 `3D迷宫板块/` 独立工程并入 `lib/maze*` / `components/maze*`，旧副本目录已删除
- 首页新增「3D 编程迷宫」入口卡片和顶部快捷入口
- 开放世界新增迷宫传送门（x=2400），支持 `/maze3d?from=world`，返回键回岛上
- 全屏 3D 路由隐藏聊天与宠物浮动挂件，保留金币和错误提示

### 2. 迷宫沉浸式 UI

- 材质条 / 小地图 / 小跟班默认收起，需要时再展开
- 进关三步引导（写指令 → 运行 → 找出口），可跳过
- 加载文案统一为「加载资源中」
- 小跟班缩小并退到右下角，不再挡住迷宫

### 3. 代码编辑面板

- 默认面板 380 × 300，字号 13px
- 新增「放大编辑」：最大 820 × 720、字号 15px，支持 Esc 收起
- 指令可一键插入到光标处
- 放大面板「运行并回到迷宫」会先收起再执行

### 4. 学习闭环

- `lib/maze3d/knowledge.ts`：18 个 Python 知识点
- `lib/maze3d/progress.ts`：掌握度、最佳成绩、待复习、每日通关记录
- 答错或先错后对的知识点进入待复习
- 通关回写站内 XP 与金币，后端新增 `maze_clear` 允许来源（上限 150）

### 5. 题库分级与每日一图

- 题目分入门 / 进阶 / 挑战，对应简单 / 中等 / 困难
- 抽题按掌握度优先：薄弱知识点 → 本档未做过 → 全题库兜底
- 每日一图按 `YYYY-MM-DD + 难度` 派生种子，零点自动换图
- 难度页显示档位与当天日期，HUD 显示「每日」标记

### 6. 创意工坊测试模式卡死修复

- 根因：`LevelEditorScene.shutdown()` 从未被 Phaser 调用，store 订阅一直挂着；
  `game.destroy()` 后僵尸回调用到 `displayList=null` 抛错，打断「退出测试」流程
- 修复：`create()` 把 `shutdown` / `destroy` 挂到 Phaser 场景生命周期，真正退订
- `shutdown()` 幂等，`displayList` 判空兜底，`handleExitTest` 的 `exitTestMode()` 加 try/catch

### 7. 加载 / 错误态统一

- 新增 `components/ui/GameLoading.tsx` 与 `components/ui/GamePanelState.tsx`
- 世界、大乱斗、战役关卡、代码研究、社区关卡、创意工坊、加载关卡弹窗统一使用
- 删除旧的 `.cr-loading` 样式

### 8. 战役页面

- 整页英文文案改为中文
- 新增「返回大厅」，保留「返回世界」

### 9. 部署工具修正

- `scripts/verify-deploy-packages.ps1` 的 PM2 内存限制检查放错了分支：
  512M 是前端 `game`，后端 `game-backend` 实际是 400M
- 已把检查拆到各自分支，未改动部署脚本本身

## 构建期验证

- `npx tsc --noEmit` 干净
- `npx jest` 221/221 通过
- `node scripts/qa-maze3d.mjs` 34 项全过（含分级、每日一图、放大编辑、快捷插入、Esc 收起）
- `node scripts/qa-editor-testmode.mjs` 连跑多轮「测试 → 通关 → 退出」无卡死
- 生产模式 `next start -p 3100` 本地冒烟：
  - `/build-info.json?release=v20261201-maze3d-immersive-r1` 返回新标记
  - `/maze3d`、`/world`、`/editor`、`/campaign` 全部 200
  - `/world` chunk 图中能命中 `player-collision-bottom-aligned-v1`
- 两个 zip 通过 `scripts/verify-deploy-packages.ps1`（LF-only + 数据库安全 + PM2 限制）

## 部署与数据安全

- 流程仍走 `deploy/DEPLOY_SERVER_EXACT.md`
- 后端包继续 DB-free，数据库继续固定在 `/www/data/game-backend/code_adventure.db`
- 6 小时 DB 备份 cron 保持就位
- 前端包已包含 `public/models/maze-wall.glb`、`public/dino/vendor/*` 等迷宫与恐龙所需静态资源

## 已知遗留

- 迷宫题库目前 18 题，可继续扩充
- 每日一图暂无「今日排行榜」
- CSP / Permissions-Policy / COOP / CORP 仍未上线
