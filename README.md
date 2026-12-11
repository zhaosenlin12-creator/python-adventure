# 🎮 编程冒险岛 · Code Adventure Island

> 一款面向青少年与儿童的**编程 + 学科 + 打字**综合学习游戏，把 Python、章节闯关、平台跳跃、宠物养成、实时对战、创意工坊、代码研究整合在一个可一键启动的 Next.js + FastAPI 全栈项目里。

| 项目 | 信息 |
| --- | --- |
| 当前版本 | **v2.3.0** (`game-google` · 2026-09-10 typing / world / auth 综合包) |
| 上游 GitHub | https://github.com/zhaosenlin12-creator/python-adventure |
| 部署域名 | `https://game.codebn.cn` |
| 前端端口 | 3003 (PM2 `game`) |
| 后端端口 | 8000 (PM2 `game-backend`) |
| 技术栈 | Next.js 16 · React 19 · TypeScript · Phaser 3 · FastAPI · SQLAlchemy · WebSocket |

---

## ✨ 项目特色

### 🎯 9 大可玩模式

| 模式 | 说明 |
| --- | --- |
| 🗺️ **开放世界** | Phaser 2D 大地图，自由探索猇亭，与 NPC / 站点互动，支持多玩家同屏 |
| 🏚️ **古墓剧本杀** | 3D 沉浸推理：6 人身份局（好人 / 伪人），关键词盘问分辨真伪，线索锁在 Python 机关里，限时从石门逃生 |
| 📚 **章节闯关** | 8 大章节、40+ 关卡，从零开始学 Python，含解释器、循环、函数等知识点 |
| ⚔️ **战役模式** | 10 大战役（宜昌猇亭文化主题），平台跳跃 + 重力翻转 + Boss 战 + 风力系统 |
| 🏆 **PvP 大乱斗** | 20 人实时混战，断线 AI 接管、房间生命周期、复活与同步补偿 |
| 🥊 **1v1 PvP** | 实时 1v1 编程对战，心跳 15s、60s 内最多 3 个房间 |
| 🐾 **宠物系统** | 宠物养成、孵化、装饰、小屋交互、宠物聊天（DeepSeek 兜底） |
| ⌨️ **打字训练** | 9 款独立打字游戏，课程进度落库，支持语音 TTS / 速度排行 |
| 🏔️ **3D 打字闯关** | 网页版（three.js，浏览器直接玩）：深海研究站「回声站」里一间房一份档案，探索找线索 → 打字解码 → 按时间戳拼接 → 解密开门，每天 24 关，中文可按拼音打 |
| 🧭 **3D 编程迷宫** | 网页版（three.js，第一人称）：写 `move()` / `turn_left()` 让探险家自己走迷宫，撞到陷阱门就答一道 Python 语法题，捡金币评三星，成绩回写站内 XP 与金币 |
| 🧠 **代码研究** | AI 驱动的代码研究入口，配套战役化引导 |

### 🛠️ 创意工坊

- 关卡拖拽编辑器（元素上限 500 / 50 个云端关卡）
- 自定义题库管理（选择 + 填空）
- 🤖 **AI 出题（DeepSeek）**：10 个科目 × 3 个年级分组 × 5 个快捷模板
- 预览 → 编辑 → 选择性导入工作流

### 👶 分龄段学习

- 小学低年级（1–3）/ 小学高年级（4–6）/ 初中（7–9）
- 自适应题库：数学、语文、英语、物理、化学、Python、Scratch、趣味推理、历史、科学常识

### 🔒 安全 / 性能

- JWT Token 黑名单（登出即失效）
- WebSocket / HTTP 接口统一鉴权
- bcrypt 密码哈希（兼容旧密码自动升级）
- XSS 消毒（创意工坊、关卡名）
- 数据库排行榜缓存（60s · 支持 Redis/内存双模式）
- 视口裁剪 + 状态同步 20fps 插值

---

## 🚀 快速开始

### 环境要求

- Node.js **v20+**（生产环境固定 `/www/server/nodejs/v20.19.6/bin`）
- Python **3.10+**（生产环境固定 `/www/server/python_manager/versions/3.10.0/bin/python3.10`）
- npm + PowerShell 5+（Windows 部署用）

### 一键启动（开发机 / Windows）

```powershell
# 完整启动：宠物系统数据修复 + 后端 + 前端
.\start-all.bat
```

启动后访问：

- 游戏首页：http://localhost:3000
- FastAPI 文档：http://localhost:8000/docs（非生产环境，**本地离线版**，断网也能看）
- 健康检查：http://localhost:8000/health

测试账号：`demo` / `123456`（本地新建；`senlin8dog` 是线上库的账号，本地不存在）

> `/docs` 用的是仓库自带的离线文档页（`backend/app/static/api-docs.html`），不加载任何 CDN 资源，
> 所以这台机器完全断网也能正常翻接口。它会读取 `/openapi.json` 自动列出全部接口与参数，
> 点右上角「授权」可以用 `demo` / `123456` 登录，之后每个接口都能直接「发送请求」试跑。
> 也可以直接双击 `backend/app/static/api-docs.html` 用 file:// 打开——页面会自动改连
> `http://localhost:8000`，顶部会出现提示条；后端的 CORS 已放行 `null` 来源，所以这样也能读接口、试接口。
> 需要登录的接口在卡片上会标「需登录」；没授权时点「发送请求」不会真的发请求，
> 而是提示先点「去授权」，避免控制台里出现一条没意义的 401。

### 初始化内容数据

仓库里有 20 多个 `init_*.py` 种子脚本，其中几个会**全量清空**地图对象表，
单独按任意顺序跑的话结果取决于「谁最后跑」，很多地图区域最后是空的。
统一入口：

```powershell
cd backend
.venv\Scripts\python.exe seed_all.py          # 重置内容表并灌入全部种子数据
.venv\Scripts\python.exe seed_all.py --keep   # 保留现有内容，增量补种
.venv\Scripts\python.exe seed_all.py --list   # 列出所有步骤
```

脚本会自己管理清理顺序、把旧区域名归一化到规范区域名，最后打印每个区域的对象数。
**不会碰** users / user_progress / pets / inventory 等用户数据。

### 打包桌面版 exe

打成一个不依赖 Node / Python 的 Windows 程序，双击即玩：

```powershell
python scripts\build_exe.py
```

产物：

- `dist\PythonAdventureIsland\PythonAdventureIsland.exe`（约 258 MB）
- `dist\PythonAdventureIsland-win-x64.zip`（分发用）

技术路线：Next.js 静态导出（`output: export`）+ FastAPI 直接托管前端，
再用 PyInstaller 打成一个目录版 exe（onedir，秒级启动；onefile 要解压
8000 多个资源文件，太慢）。

**运行机制**：

- 数据（数据库、密钥、日志）写在 exe 同级的 `data/`；该目录不可写时自动改用 `%APPDATA%\PythonAdventureIsland\data`。
- 首次启动会释放一份已经灌好内容的数据库，并创建测试账号 `demo` / `123456`（满级，可逛全部地图区域）。
- 端口优先用 8000，被占用时依次换 8001 / 8002 / 8123 / 8765。
- 启动后自动打开浏览器，**关掉那个命令行窗口即退出游戏**。
- `data\config.json` 里可以改 MiniMax / DeepSeek 的 key（打包时会把 `backend\.env` 里的值带过来）。

想重新打包时：

```powershell
python scripts\build_exe.py --skip-frontend   # 前端没改时，只重打后端
python scripts\build_exe.py --skip-seed       # 内容没改时，复用数据库模板
```

### 可选：外部 AI 能力

在 `backend/.env` 里配置，不配的话相关功能自动降级（启动日志会列出来）：

| 环境变量 | 用途 |
| --- | --- |
| `DEEPSEEK_API_KEY` | AI 出题、宠物聊天 |
| `MINIMAX_API_KEY` + `MINIMAX_TTS_ENDPOINT` | 打字训练语音朗读 |

> MiniMax 国内版接口是 `https://api.minimaxi.com/v1/t2a_v2`，国际版是 `https://api.minimax.io/v1/t2a_v2`，
> 两边的 key **不通用**，用错会返回 `invalid api key`。

### 手动启动

**终端 1 · 后端**
```bash
cd backend
python -m venv .venv
# Windows
.venv\Scripts\activate
# Linux / macOS
source .venv/bin/activate
pip install -r requirements.txt
python init_db_quick.py   # 首次运行初始化数据库表
python seed_all.py       # 首次运行灌入地图/任务/题库等内容
python -m uvicorn app.main:app --reload --port 8000
```

**终端 2 · 前端**
```bash
npm install
npm run dev
```

### 🏔️ 3D 打字闯关

在浏览器里直接玩的 3D 打字闯关。故事设定在失联的深海研究站「回声站」，
玩家是派来的档案员：**一间房 = 一份待解档案**，玩法是
探索房间找线索碑 → 打字解码残句 → 残句归档到中央档案柱 → 去解密台按时间戳
把残句拼起来 → 解密成功、剧情推进、出口门开启 → 进入下一间房。

一共 **6 章 × 4 关 = 24 关**，一章一个区域（外环回廊 / 孢子苗圃 / 潮汐机房 /
观星穹顶 / 封存档案库 / 回声核心），每间房的房间名、家具、配色都不一样。

* **网页版**：Next.js + three.js，浏览器直接玩，成绩存在本地

#### 网页版

```powershell
npm install
npm run dev
```

启动后把下面这**一整行**复制到浏览器（只复制这一行，别把中文标点也带进去）：

```text
http://localhost:3000/typing-3d
```

| 操作 | 电脑 | 手机 |
| --- | --- | --- |
| 选出生点 | 点地面光环 / `1`~`4` 键 | 点底部列表 |
| 移动 | `W` `A` `S` `D` / 方向键 | 左下角虚拟摇杆 |
| 转视角 | 按住鼠标拖动 | 拖动屏幕 |
| 解码线索 | 走到线索碑按 `E` | 点「开始解码」 |
| 提交 / 取消 | `Enter` / `Esc` | 点按钮 |
| 切换第一 / 第三人称 | `V` | 点左上角人物图标 |
| 疾跑 | `Shift` | — |

* **一间房一份任务**：线索碑数量从第 1 关的 1 块递增到后期的 4 块，
  房间也越往后越大——后期「找线索」本身就成了任务
* **线索要拼，不能只答**：每块线索碑上是一段带时间戳的残句，敲出来会归档到
  房间中央的档案柱（柱子上每归档一条亮一盏灯）；线索齐了中央解密台亮起，
  台面上是**打乱顺序**的残句，得按时间戳从早到晚敲才对
* **有剧情**：解密成功弹一段档案记录，24 关连成一条「回声站失联」的故事线
* **任务指引标**：当前目标上方有穿墙可见的信标，走近了自动缩小，
  不用满屋乱找线索碑
* **画面有纵深**：房间带天花板、灯带和柔和光柱；主角是穿靛蓝潜水服的档案员，
  头盔上有工作灯会照亮前方，背上是气瓶和工具板
* **第三人称镜头压低拉近**：镜头贴着人物背后一点点，
  视线接近平视（不是俯视地图），贴墙时自动抬高避让，不会糊在墙里
* **房间越往后越满**：后期房间会往屋里加矮家具，房间中间不再是空地
* **训练碑**：房间里还有一块可选的练习碑，做每日题库的打字训练，
  做对给分给星，不做也能通关
* **线索板**：右上角可展开已归档的残句，随时回看
* **题库来自站点自己的课程缓存**（3000+ 份离线课程），中文句段自带拼音，
  电脑没装中文输入法也能按拼音打；左上角可随时切换「打拼音 / 打汉字」
* **拼音怎么打都行**：带声调的 `wèi nán cháo`、不带声调的 `wei nan chao`、
  用 `v` 代替 `ü`（`lǜ` 写成 `lv` 也算对）、全大写、多打空格 —— 都能判对
* **每关都有知识点**：代码题会认出里面的 Python 关键字（`def` / `for` / `if` …），
  中文英文符号题给的是打字技能提示；知识点会印在 3D 面板和打字窗口上
* **连击加分**：连对 3 关涨一档倍率（最高 3 倍），答对时屏幕上方闪一下连击提示
* **每关评星级**：一次没错且 20 秒内敲完 = 三星，结算页看总星数
* **错题本**：打错的题自动进错题本，结算页可以一键「重练错题」
* **知识点掌握度**：每个知识点的练习次数、正确率、连续答对次数都记在浏览器本地，
  跨局跨天都在。结算页按「最该补的排最前」列出掌握度，
  一键「练薄弱点 N」只挑薄弱知识点的题定向重练
* **开场总览**：一进游戏就能看到练过几个知识点、各档（生疏 / 入门 / 熟练 / 精通）各多少
* **手机上软键盘弹起来也不慌**：打字面板跟着 `visualViewport` 自动上移，
  输入框和「提交」按钮不会被键盘挡住
* **成绩会存下来**：成绩写进浏览器的 `lexiang.typing.history`（打字训练中心的游戏卡片
  会显示最好成绩），同时提交到服务端 `mode=3d-typing`（换台设备也看得见）；
  开场卡片会列出排行榜前三（每分钟字符数 + 正确率）
* 每天按系统日期 `YYYYMMDD` 作种子抽 **24 关**，当天固定、跨天自动换新、当天不重复
* 顶栏常驻显示「第 N / 24 关」、房间名、用时、分数；全部走完后出结算
* 首页顶栏、打字训练中心的游戏列表都能进
* 开局先选出生点：房间四边摆 4 个带名字的地面光环（南墙西段 / 南墙东段 / 西墙南段 / 东墙南段），
  点光环或按 `1`~`4` 键选中，再点「确认出发」才进入第 1 关；出生点不同，走向面板的路线也不同

题库是从课程缓存里现挖的，课程更新后重新生成即可：

```powershell
python scripts\build_typing3d_bank.py   # 生成 public/typing/data/typing3d-bank.json
```

#### 网页版 · 需求 → 代码对照

| 需求 | 网页版对应代码 |
| --- | --- |
| 主界面「3D 打字闯关」按钮 | `app/page.tsx::handleOpen3DTyping()` → `router.push("/typing-3d")` |
| 每天的题目（当天固定、跨天换新） | `lib/typing3d/bank.ts::selectDailyQuestions()`，种子是 `dateKeyFor()` 的 `YYYYMMDD` |
| 章节 / 房间名 / 线索残句 / 剧情 | `lib/typing3d/story.ts`（6 章 × 4 关，`cluesForLevel()` / `beatForLevel()`） |
| 任务模型（探索 → 归档 → 解密 → 开门） | `lib/typing3d/mission.ts`（纯函数：`createMission` / `archiveClue` / `checkDecryptStep` / `missionObjective`） |
| 3D 房间 / 墙 / 门 / 柱子 / 答题面板 | `lib/typing3d/level.ts::buildLevel()`（纯数据，不碰 three.js） |
| 家具、档案柱、解密台、门后走廊 | `engine.ts` 的 `buildProps()` / `buildArchive()` / `buildPanel()` / `buildCorridor()` |
| 大房间往屋里补散置杂物 | `lib/typing3d/level.ts::buildLevel()` 里的杂物循环（房间越大越多） |
| 天花板、灯槽、柔光柱、暗角 | `engine.ts::buildCeiling()` + `Typing3DGame.tsx` 里的径向渐变遮罩 |
| 任务指引标（穿墙可见的目标信标） | `engine.ts::buildWaypoint()` / `setWaypoint()`；目标由 `Typing3DGame.tsx` 的 effect 推送 |
| 答题面板（发光材质、带「打字」字样、微微上下浮动） | `components/typing3d/engine.ts::buildPanel()`；面板上的「打字」角标画在 `paintPanelTexture()` 里，上下浮动在 `updateAnimations()` 里改 `panelFloat.position.y` |
| 雾效 + 暖色灯光 + 远处可见的光柱 | `engine.ts::loadLevel()` 里的 `THREE.Fog`；火盆暖光在 `buildBraziers()`，面板上方的光柱在 `buildPanel()` 的 `beacon` |
| 四个出生点（名字 + 地面光环） | `lib/typing3d/level.ts::buildSpawnPlans()`；光环 / 光柱 / 名字牌在 `components/typing3d/engine.ts::showSpawnMarkers()` |
| 选出生点 + 「确认出发」 | `components/typing3d/Typing3DGame.tsx` 里 `phase === "spawn"` 的选择界面 + `confirmSpawn()` |
| WASD 移动 / 碰撞 / 第一与第三人称 | `components/typing3d/engine.ts::updateMovement()`、`updateCamera()`（`V` 键切换视角） |
| 走近面板按 `E`，或直接点面板 | `engine.ts::updateNearPanel()` 与 `pickAt()` → `Typing3DGame.tsx::openTyping()` |
| 打字窗口（大题目 + 输入框 + 回车提交） | `Typing3DGame.tsx` 里 `phase === "typing"`；回车在输入框的 `onKeyDown` 里判断 |
| 手机上软键盘不挡住「提交」按钮 | `Typing3DGame.tsx` 里的 `keyboardInset`（跟 `window.visualViewport` 同步）+ 打字弹层的 `paddingBottom` |
| 打对 → 面板变绿、门缓缓升起 | `engine.ts::solvePanel()`；开门动画在 `updateAnimations()` 里插值 `doorSlab.position.y` |
| 打错 → 标红 + 「再试一次」 | `Typing3DGame.tsx::handleSubmit()` 的 else 分支 |
| 走进打开的门 → 下一关 | `engine.ts::checkDoor()` → `onReachDoor` → 换关 |
| 闯关完成结算页 | `Typing3DGame.tsx::finishRun()`（正确数 / 总用时 / 正确率 / 返回大厅） |
| 知识点提示（代码题认出 Python 关键字） | `lib/typing3d/knowledge.ts::knowledgeFor()` |
| 知识点掌握度（跨局跨天存档） | `lib/typing3d/mastery.ts::recordAttempt()` / `masteryRows()` / `buildWeakReview()` |
| 结算页「练薄弱点」定向复习 | `Typing3DGame.tsx` 里的 `weakReview`，按钮 `data-testid="typing-3d-review-weak"` |

### 🧭 3D 编程迷宫

在浏览器里直接玩的第一人称 3D 迷宫。玩家写 Python 让探险家自己走：
`move()` 走一步、`turn_left()` / `turn_right()` 转弯，代码跑起来探险家就照着走。
所有门长得一模一样，走错的那扇是陷阱门，会弹一道 Python 语法题，**答对才放你回来**；
找到真正发光的出口门通关，捡齐金币评三星。

* **网页版**：Next.js + three.js，浏览器直接玩
* **学习闭环**：每次答题都记进知识点掌握度，答错或改对的知识点进「待复习」，
  下次结算页直接点名；通关奖励回写站内 XP 与金币
* **渐进式 UI**：材质条 / 小地图 / 小跟班默认收起，要看才点开；进关有三步引导，随时可跳过

```text
http://localhost:3000/maze3d
```

验收脚本：`node scripts/qa-maze3d.mjs`（进入 → 引导 → HUD 展开收起 → 撞陷阱门答题 →
通关 → 结算 → 回大厅 → 首页入口），截图落在 `.qa-maze3d/`。

### 🦖 恐龙大世界

浏览器里直接玩的第三人称恐龙狩猎生存游戏（three.js + 原生 DOM HUD）：

* **网页版**：纯前端单页 `public/dino/index.html`，不依赖后端就能跑
* **第三人称 / 第一人称**：`V` 键随时切换，第一人称能看到手持麻醉枪和准星
* **核心玩法**：用麻醉镖放倒偷猎者、收集恐龙蛋、翻爷爷留下的野外笔记
* **学习结合**：地图里有一台「爷爷的野外终端」，按 `F` 打开

#### 研究终端（按 `F`）

终端是一个 CRT 风格的覆盖层，打开时游戏自动暂停，四个页签：

| 页签 | 内容 |
| --- | --- |
| 速查表 | 32 张 Python 速查卡片，按语言特性 / 数据结构 / 函数 / 进阶分类 |
| 图鉴研究 | 每发现一个物种就解锁一道专属题，答对才算「已研究」 |
| 练习场 | 45 道三选一练习题，答对 +30 麻醉镖 |
| 成就 | 9 个成就的解锁状态 |

#### 成长与反馈

* **弹药经济**：初始 45 发，上限 90 发。麻醉镖消耗 1 发，
  击倒偷猎者 +10、捡蛋 +5、翻笔记 +5、答对题 +30、答错也 +8（不会卡死）
* **答题增益（学习直接影响手感）**：在终端答对练习题，9 秒内射速提升一倍；
  图鉴研究成功，12 秒内移动速度提升 35%。增益期间准星变绿，
  HUD 冒一个倒计时胶囊。平时不显示，不占画面
* **连击**：连续击倒偷猎者会累计连击，每一档额外加分；受伤会断连击
* **9 个成就**：首次狩猎、猎手、连击大师、无伤、蛋收集者、笔记收集者、
  图鉴研究者、实验室好手、疾速猎手
* **图鉴**：按 `E` 打开，每个物种显示「已研究 / 待研究」，
  研究完成才会解锁对应速查卡
* **渐进式 UI**：HUD 常驻只留状态胶囊，任务和操作面板默认收起，
  点开才展开，画面不堆文字

#### 相关文件

| 需求 | 对应代码 |
| --- | --- |
| 游戏本体 | `public/dino/index.html` |
| Python 题库 / 速查卡 / 图鉴题 | `public/dino/py-lessons.mjs` |
| 主界面入口 | `app/page.tsx` 的 `DINO_GAME_URL`（iframe 嵌入，带 `?v=` 版本号） |
| 浏览器自动化验证 | `scripts/qa-dino-terminal.mjs`、`scripts/qa-dino-iframe.mjs` |

### 校验

```bash
# 前端单元测试（Jest）
npm test

# 前端代码风格（ESLint）
npm run lint

# 后端测试（pytest）
python -m pytest backend/tests -q
```

---

## 📁 项目结构

```text
game-google/
├── app/                         # Next.js 16 App Router
│   ├── page.tsx                # 首页（微工作室入口）
│   ├── campaign/               # 战役模式入口
│   ├── code-research/          # AI 代码研究
│   ├── editor/                 # 创意工坊关卡编辑器
│   ├── tomb/                   # 古墓剧本杀入口（3D 沉浸推理）
│   ├── world/                  # 开放世界入口
│   └── api/typing/[...path]/   # 打字 SPA 数据/分数代理
│
├── components/                 # React 组件
│   ├── auth/                   # 鉴权弹窗（确定性渲染、无 Math.random）
│   ├── campaign/               # 战役门、Boss、平台视觉
│   ├── chat/                   # 聊天 / 私聊
│   ├── code-research/          # 代码研究抽屉
│   ├── common/                 # 通用 UI（错误回退、加载态）
│   ├── editor/                 # 拖拽编辑器
│   ├── game/                   # 章节、关卡、PvP、大乱斗
│   ├── layout/                 # 顶栏、移动端折叠菜单
│   ├── pet/                    # 宠物小屋、孵化、商店
│   ├── providers/              # 全局 Context
│   ├── tomb/                   # 古墓剧本杀场景 / 对话 / 推理板
│   ├── ui/                     # 原子 UI
│   ├── world/                  # 开放世界场景 / 实体 / 技能
│   └── typing3d/               # 3D 打字闯关（three.js 引擎 + React 界面）
│
├── public/typing/              # 打字 SPA（独立 HTML/JS/CSS/资源）+ 3D 闯关离线题库
├── public/dino/                # 恐龙大世界（独立 HTML + three.js）+ Python 学习内容
│
├── backend/                    # FastAPI 服务
│   ├── app/api/v1/             # 27 个路由：auth/pvp/pets/typing/...
│   ├── app/core/               # 配置、数据库、缓存
│   ├── app/models/             # SQLAlchemy ORM
│   ├── app/services/           # 业务服务
│   ├── migrations/             # 数据库迁移
│   └── tests/                  # pytest 覆盖
│
├── lib/                        # 战役配置、题库、输入管理、3D 闯关纯逻辑
│   └── tomb/                   # 古墓剧本杀规则 / 对话库 / 线索编程关卡
├── store/                      # Zustand 状态（game/auth/pvp）
├── server/                     # Node 侧 WS / 实时网关
├── scripts/                    # 同步 / 资产刷新 / QA 脚本
├── deploy/                     # 生产部署脚本 + nginx + 文档
├── release/                    # 部署包 + SHA256SUMS + 发布说明
└── __tests__/                  # Jest 单元测试（21 套件 / 100 用例）
```

---

## 🔧 技术栈

| 层级 | 技术 |
| --- | --- |
| 前端框架 | Next.js 16 + React 19 + TypeScript 5 |
| 样式 | Tailwind CSS 4 |
| 游戏引擎 | Phaser 3.90 |
| 3D 引擎 | three.js 0.187（网页版 3D 打字闯关）+ Ursina 7.0 / Panda3D 1.10（桌面版） |
| 状态管理 | Zustand 5 |
| 后端框架 | FastAPI + SQLAlchemy + Pydantic |
| 数据库 | SQLite（生产固定 `/www/data/game-backend/code_adventure.db`） |
| 实时通信 | WebSocket（PvP / 大乱斗 / 开放世界） |
| AI 集成 | DeepSeek Chat Completions（创意工坊出题 + 宠物聊天兜底） |
| 浏览器内 Python | Pyodide 0.29 |
| 部署 | PM2 + Nginx + 自定义 post-upload 脚本 |

---

## 📦 生产部署

详细流程见 [`deploy/DEPLOY_SERVER_EXACT.md`](./deploy/DEPLOY_SERVER_EXACT.md)。

核心流程：**本地打 zip → 上传到服务器 → root 解压 → `su - game` 跑 post-upload 脚本**。**服务器上不做 `git pull`**。

```powershell
# 本地打两个包
powershell -ExecutionPolicy Bypass -File .\deploy\build-backend.ps1
powershell -ExecutionPolicy Bypass -File .\deploy\build.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\verify-deploy-packages.ps1
```

包哈希写入 `release/SHA256SUMS.txt`。

服务器端（`game.codebn.cn`）：

- 前端代码目录：`/www/wwwroot/game`（PM2 `game`）
- 后端代码目录：`/www/wwwroot/game-backend`（PM2 `game-backend`）
- 数据库：永远在 `/www/data/game-backend/code_adventure.db`，**绝不放在代码目录**
- 6 小时 DB 备份 cron：`0 */6 * * * .../backup-database.sh`

### 关键环境变量

后端（`backend/.env` 或生产 `/www/wwwroot/game-backend/.env`）：

```env
ENVIRONMENT=production
DEBUG=false
SECRET_KEY=<至少 32 位强随机串>
DEEPSEEK_API_KEY=your-api-key
# 可选覆盖：
# DEEPSEEK_API_URL=https://api.deepseek.com/v1/chat/completions
# DEEPSEEK_MODEL=deepseek-chat
```

> `backend/.env.example` 只是模板，不会被程序读取。

前端（`.env.local`）：仅在需要自定义 API 域名时填写。

---

## 📝 更新日志

### 2026-09-10 · typing / world / auth 综合包

- 打字 SPA：新增 `/user/speed-test-rank` 与 `/lesson/speed-test`，重写 8 个 game-res 资源与 `daziya.com/lexq` 字体包
- 鉴权弹窗：确定性渲染（去掉 `Math.random`），平台装饰数组，可恢复错误回退
- 开放世界：微调 `MainScene`、新增 `worldSync` 覆盖（pong + HTTP 轮询兜底）
- 部署：nginx 静态资源 `1y` 缓存 + API / WS 速率限制放宽
- 后端：新增 speed-test 路由、规范化模式持久化

### 2026-08 · 战役 · 大乱斗 · 宠物 稳定版

- 大乱斗 20 人同步 / 断线接管 / 主机回收
- 战役平台视觉升级 + 移动端折叠菜单
- 宠物小屋、孵化、商店一致性打磨

### 2024-12 · v2.3.0 · AI 出题 + 安全加固

- 🤖 **AI 智能出题（DeepSeek）**：10 科目 × 3 年龄段 × 5 模板
- 🔒 **JWT 黑名单 / WS 鉴权 / bcrypt 升级 / XSS 消毒**
- 🎮 **PVP 断线 AI 接管 / 60s 心跳 / 房间生命周期**
- 🎨 **创意工坊编辑器 + 题库管理**
- ⚡ **排行榜缓存 / 视口裁剪 / 20fps 插值**

### 2024-12 · v2.1.x · 新年主题 / 年龄分段 / 移动端

- 移动端虚拟控制器（D-Pad + A/B/E/冲刺）
- 小学 / 初中分段题库
- 新年主题 UI

---

## 🧪 验证状态

最近一次推送前的本地校验（2026-09-17）：

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 单元测试 | `npx jest --silent` | ✅ 15 suites / 64 tests passed |
| ESLint | `npx eslint . --max-warnings 0` | ✅ exit 0 |
| 部署包校验 | `scripts/verify-deploy-packages.ps1` | ✅ PASS（`game-deploy.zip` / `backend-deploy.zip`） |
| 部署包 SHA256 | `release/SHA256SUMS.txt` | ✅ 已生成 |

---

## 📄 License

MIT License

---

<p align="center">Made with ❤️ for young coders · v2.3.0 · 2026-09-10</p>

#### 网页版 · 验收脚本

两个脚本都要先起开发服务器（`.\start-dev.ps1` 或 `npm run dev`）：

```powershell
node scripts\qa-typing3d.mjs          # 主验收：画面、面板、答题、开门、换关、窄视口
node scripts\qa-typing3d-fullrun.mjs  # 整轮通关：24 关从头打到尾，再查成绩与排行榜
```

`qa-typing3d-fullrun.mjs` 会逐关检查「穿门后正好进到下一关」，
专门盯一次性穿门跳两关这种回归。
