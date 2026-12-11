# 沉浸式线上游玩与学习 · 分阶段计划

目标：把站内所有可玩板块（3D 编程迷宫、3D 打字闯关、恐龙大世界、战役、竞技场、编辑器）统一到
「进来就能玩、玩完能学到、随时能回大厅」的状态，同时把冗余文字和常驻 UI 收干净。

## 阶段一 · 3D 迷宫接入主工程（已完成）

- [x] 迷宫代码从 `3D迷宫板块/` 独立工程并入主工程：`lib/maze/`、`lib/maze3d/`、`components/maze/`、`components/maze3d/`
- [x] 新增 `/maze3d` 路由（独立 viewport，避免被根布局的 `initialScale=0.5` 缩小）
- [x] 首页加入「3D 编程迷宫」入口卡片 + 顶部快捷入口
- [x] 迷宫单元测试并入根 `__tests__/`，删除旧副本目录
- [x] `npx tsc --noEmit` 干净、`npx jest` 202/202 通过

## 阶段二 · 迷宫沉浸式优化

1. [x] **返回大厅**：游戏内 HUD 与结算面板都有返回按钮；从岛上进来就回岛上。
2. [x] **渐进式 HUD**：主题条、小地图、小跟班、底部提示全部改为「默认收起 / 需要时展开」，
   画面永远优先留给迷宫本身。
3. [x] **加载文案统一**：新增 `components/ui/GameLoading.tsx`，全站统一「加载资源中」，
   不再暴露资源来源（模型名、编辑器、3D 场景等）。
4. [x] **新手引导**：进关 3 步渐进引导（写指令 → 运行它 → 找出口），随时可跳过。
5. [x] **结算面板**：补充学习信息（本局答题、站内奖励、知识点掌握度、待复习清单）。
6. [x] **小跟班缩小外移**：原来飘在视线正中挡住迷宫，现在退到右下角当陪衬。

## 阶段三 · 学习闭环

1. [x] `lib/maze3d/knowledge.ts`：18 个 Python 知识点，题目 id → 知识点映射。
2. [x] `lib/maze3d/progress.ts`：掌握度、最佳成绩、待复习清单（localStorage 跨局保留）。
3. [x] 通关成绩回写 `gameStore`（XP / 金币）并同步到后端（新增 `maze_clear` 金币来源白名单）。
4. [x] 答错、或先选错再改对的知识点进入「待复习」，结算页直接点名。

## 阶段四 · 其他板块统一

1. [x] `/campaign` 补「返回大厅」，并把整页英文文案本地化成中文。
2. [x] `/world`、`/editor`、大乱斗、战役关卡统一用 `GameLoading`，文案只留「加载资源中」。
3. [x] 开放世界新增「3D 编程迷宫」传送门，迷宫与打字闯关一样能从岛上进出。
4. [x] 世界返回按钮文案统一为「返回大厅」。

## 阶段五 · 验收

- [x] `scripts/qa-maze3d.mjs` 端到端脚本（进入 → 引导 → HUD 展开收起 → 撞陷阱门答题 → 通关 → 结算 → 回大厅 → 首页入口）
- [x] `__tests__/maze3dSolve.test.ts` 自动解法单测（三个难度都能拿齐金币并通关）
- [x] 全量回归：jest 212/212、tsc 干净、qa-maze3d、qa-site-smoke、qa-typing3d（主流程 / 剧情 /
      知识点 / 移动端 / 跑酷 / 换关竞速 / 岛上）、qa-dino（终端 / iframe）全部通过

## 下一轮已落地

1. [x] **迷宫题库分级**：18 道题分成入门 / 进阶 / 挑战三档，
   对应简单 / 中等 / 困难；抽题时先看掌握度，最近答错或还没练明白的知识点优先出现。
   难度卡片和陷阱门弹窗都会显示当前档位。
2. [x] **每日一图**：按 `YYYY-MM-DD + 难度` 派生种子，同一天所有人同一张图，零点自动换。
   难度选择页有「经典关卡 / 每日一图」切换，HUD 显示「每日」标记，
   通关次数记进学习档案的 `dailyClear`。
3. [x] **统一面板状态组件**：新增 `components/ui/GamePanelState.tsx`
   （`GamePanelLoading` / `GamePanelError` / `GamePanelEmpty`），
   社区关卡、创意工坊、加载关卡弹窗都换成同一套；代码研究的加载页改用 `GameLoading`，
   顺带删掉了旧的 `.cr-loading` 样式。

## 下一轮可以做的

1. 迷宫题库可以继续扩到 30+ 题，每档再细分「必会 / 进阶」两层。
2. 每日一图可以加一个「今日排行榜」，当天通关最快的玩家上榜。
3. 开放世界目前没有「返回大厅」以外的快捷入口，迷宫与打字两个传送门之后，
   可以把战役 / 工坊也做成同样的传送门，路线更统一。

## 已修复 · 创意工坊测试模式卡死

现象：第一轮「测试 → 通关 → 退出」正常，第二轮点一次退出会卡在测试画面，
必须再点一次或刷新。

根因：`LevelEditorScene` 自己写了一个 `shutdown()`，但 Phaser 不会自动调用它，
只有 `scene.sys.events` 上的 `shutdown` / `destroy` 事件。结果 store 订阅从来没退掉：
第一轮退出时 `handleExitTest` 销毁了整局 Phaser 实例，旧场景的僵尸订阅还挂着，
第二轮 `exitTestMode()` 恢复快照时它去 `displayList.add()`，拿到的已经是 `null`，
抛错打断 `handleExitTest`，画面就停在测试场景。第二次点击时 `isTestMode` 已经是 false，
`exitTestMode()` 直接 early return，流程反而能走完，所以「第二次才好」。

修复：

- `create()` 里把 `shutdown` 和 `destroy` 都挂到 Phaser 的场景生命周期上，退出时真正退订
- `shutdown()` 做成幂等，避免 stop / destroy 两次清理
- store 订阅回调和 `createMarker` / `createGoalMarker` 增加 `displayList` 判空兜底
- `handleExitTest` 里 `exitTestMode()` 加了 try/catch，任何监听器抛错都不会再打断场景切换

回归脚本：`node scripts/qa-editor-testmode.mjs`（默认两轮，`QA_ROUNDS=4` 可加压），
并断言 `shutdown called` 次数覆盖轮数，防止订阅清理再次丢失。

## 已优化 · 迷宫的代码编辑面板

学生反馈原来的指令面板太小、不好写代码，这一轮调整：

- 默认面板从 300px 宽 / 216px 高放大到 380px 宽 / 300px 高，字号从 12px 提到 13px
- 新增「放大编辑」：铺开成 820px 宽、最高 720px 的大面板，
  字号 15px，Esc 或右上角按钮收起
- 指令不再是只能看的提示，点一下就插到光标处（`move()` / `turn_left()` / `turn_right()` / `for i in range(3):`）
- 放大面板里的「运行并回到迷宫」会先收起面板再执行，方便看探险家走

回归脚本：`scripts/qa-maze3d.mjs` 新增了默认高度、放大高度、快捷插入、Esc 收起四项断言。
