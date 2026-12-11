/**
 * 3D 编程迷宫自动化验收。
 *
 * 跑之前先起开发服务器：
 *
 *     npm run dev
 *     node scripts/qa-maze3d.mjs
 *
 * 脚本会：选难度 -> 进迷宫 -> 检查画面渲染 -> 走完新手引导 ->
 * 展开/收起各个 HUD -> 用自动解法写代码跑通关 -> 撞陷阱门答题 ->
 * 检查结算面板与学习档案 -> 返回大厅。截图落在 `.qa-maze3d/`。
 */

import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "..", ".qa-maze3d");
const URL = process.env.QA_MAZE3D_URL || "http://localhost:3000/maze3d";
const API = process.env.QA_API_URL || "http://localhost:8000/api/v1";

const failures = [];

/** 首页要登录才有顶栏，这里先跟后端要一个临时账号。 */
async function loginAsQaUser() {
    const username = `qa_maze_${Date.now().toString().slice(-8)}`;
    const password = "qa-maze-123456";
    const registered = await fetch(`${API}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email: `${username}@example.com`, password }),
    }).catch(() => null);
    if (!registered || !registered.ok) {
        throw new Error("注册临时账号失败，后端没起来？");
    }
    const login = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
    });
    if (!login.ok) throw new Error("临时账号登录失败");
    const data = await login.json();
    return { token: data.access_token, user: data.user, isAuthenticated: true };
}

function resolveChromium() {
    if (process.env.QA_CHROMIUM_PATH) return process.env.QA_CHROMIUM_PATH;
    const root = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
    if (!existsSync(root)) return undefined;
    const revisions = readdirSync(root)
        .filter((name) => name.startsWith("chromium-"))
        .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const revision of revisions) {
        for (const folder of ["chrome-win64", "chrome-win"]) {
            const exe = path.join(root, revision, folder, "chrome.exe");
            if (existsSync(exe)) return exe;
        }
    }
    return undefined;
}

/** 隐藏 Next 开发模式的报错浮层，避免一次性编译错误顶死脚本。 */
async function disableDevOverlay(page) {
    await page
        .evaluate(() => {
            const style = document.createElement("style");
            style.textContent = "nextjs-portal { display: none !important; }";
            document.head.appendChild(style);
        })
        .catch(() => undefined);
}

function check(name, ok, detail = "") {
    if (ok) {
        console.log(`  OK  ${name}${detail ? ` — ${detail}` : ""}`);
    } else {
        failures.push(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
        console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
    }
}

async function main() {
    mkdirSync(OUT, { recursive: true });

    const browser = await chromium.launch({
        executablePath: resolveChromium(),
        args: [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--disable-lcd-text",
        ],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

    // 首页要登录才渲染顶栏和入口
    const session = await loginAsQaUser();
    await page.addInitScript((payload) => {
        window.localStorage.setItem("auth-storage", JSON.stringify({ state: payload, version: 0 }));
        if (payload.user?.id) {
            window.localStorage.setItem(`newUserGuideCompleted:${payload.user.id}`, "true");
        }
    }, session);

    const consoleErrors = [];
    page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${error.message}`));

    await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await disableDevOverlay(page);

    // 1. 难度选择界面
    await page.waitForSelector('[data-testid="maze-difficulty-easy"]', { timeout: 60_000 });
    check("难度选择界面出现", true);
    check("题库分级标签出现", (await page.locator('[data-testid="maze-tier-easy"]').count()) === 1);
    const tierText = await page.locator('[data-testid="maze-tier-easy"]').textContent();
    check("简单难度对应入门题", (tierText || "").includes("入门"), tierText || "");
    check("经典 / 每日一图切换出现", (await page.locator('[data-testid="maze-mode-switch"]').count()) === 1);
    await page.screenshot({ path: path.join(OUT, "01-difficulty.png") });

    // 2. 进关
    await page.click('[data-testid="maze-difficulty-easy"]');
    await page.waitForSelector("canvas", { timeout: 30_000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(OUT, "02-playing.png") });

    const phase = await page.evaluate(() => window.__maze3d?.phase?.() ?? null);
    check("进入关卡", phase === "playing", `phase=${phase}`);

    // 3. 画面真的渲染出来了
    const sample = await page.evaluate(() => window.__maze3d?.sample?.() ?? []);
    const distinct = new Set(sample.filter((_, index) => index % 3 !== 2)).size;
    check("画面已渲染（中心像素有层次）", distinct > 1, `不同通道值 ${distinct} 个 / 共 ${sample.length}`);

    // 4. 新手引导：出现、三步走完、之后不再出现
    const guideVisible = await page.locator('[data-testid="maze-guide-next"]').count();
    check("新手引导出现", guideVisible > 0);
    for (let step = 0; step < 3; step += 1) {
        const next = page.locator('[data-testid="maze-guide-next"]');
        if ((await next.count()) === 0) break;
        await next.click();
        await page.waitForTimeout(200);
    }
    check(
        "引导走完后收起",
        (await page.locator('[data-testid="maze-guide-next"]').count()) === 0,
    );

    // 5. 渐进式 HUD：材质 / 地图 / 小跟班都能展开与收起
    await page.click('[data-testid="maze-theme-toggle"]');
    await page.waitForTimeout(250);
    const themeNames = await page.locator("text=墓园石墙").count();
    check("材质面板可展开", themeNames > 0, `命中 ${themeNames} 处`);
    await page.screenshot({ path: path.join(OUT, "03-theme.png") });

    await page.click('[data-testid="maze-map-toggle"]');
    await page.waitForTimeout(400);
    const mapCanvas = await page.locator("canvas").count();
    check("小地图可展开", mapCanvas >= 1, `画布数量 ${mapCanvas}`);
    await page.screenshot({ path: path.join(OUT, "04-map.png") });

    // 收起小地图和材质，画面恢复干净
    await page.click('[data-testid="maze-map-toggle"]');
    await page.waitForTimeout(200);

    const gizmo = page.locator('[data-testid="maze-gizmo-toggle"]');
    check("小跟班开关存在", (await gizmo.count()) === 1);

    // 5.5 代码面板尺寸与放大编辑
    const panelBox = await page.locator("textarea").first().boundingBox();
    check(
        "代码编辑区高度足够学生操作",
        Boolean(panelBox && panelBox.height >= 280),
        panelBox ? `height=${Math.round(panelBox.height)}` : "没找到输入框",
    );

    await page.click('[data-testid="maze-editor-expand"]');
    const overlayShown = await page
        .waitForSelector('[data-testid="maze-editor-overlay"]', { timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
    check("放大编辑能打开", overlayShown);

    if (overlayShown) {
        await page.waitForTimeout(300);
        const overlayEditor = page.locator('[data-testid="maze-editor-overlay"] textarea').first();
        const bigBox = await overlayEditor.boundingBox();
        check(
            "放大编辑区域明显变大",
            Boolean(bigBox && bigBox.height >= 400),
            bigBox ? `height=${Math.round(bigBox.height)}` : "",
        );

        const before = await overlayEditor.inputValue();
        await page.click('[data-testid="maze-editor-overlay"] [data-testid="code-snippet-move"]');
        await page.waitForTimeout(150);
        const after = await overlayEditor.inputValue();
        check("点指令可以一键插入代码", after.length > before.length, `${before.length} -> ${after.length}`);

        await page.screenshot({ path: path.join(OUT, "05-editor-expanded.png") });
        await page.keyboard.press("Escape");
        const collapsed = await page
            .waitForSelector('[data-testid="maze-editor-overlay"]', { state: "detached", timeout: 5_000 })
            .then(() => true)
            .catch(() => false);
        check("Esc 能收起放大编辑", collapsed);
    }

    // 6. 写代码跑起来：塞一段代码，看有没有真的走
    await page.evaluate(() => window.__maze3d?.run?.("move()\nmove()\nmove()\n"));
    await page.waitForTimeout(2500);
    const steps = await page.evaluate(() => window.__maze3d?.state?.()?.steps ?? 0);
    check("代码执行后有移动", steps > 0, `steps=${steps}`);

    // 7. 撞陷阱门：会弹一道 Python 题，答对才放人回来
    const trapPlan = await page.evaluate(() => window.__maze3d?.trapPlan?.() ?? "");
    check("拿到撞陷阱门的路线", trapPlan.includes("move()"), `${trapPlan.split("\n").length} 行指令`);
    await page.evaluate((code) => window.__maze3d?.run?.(code), trapPlan);

    const quizAppeared = await page
        .waitForSelector('[data-testid="maze-quiz"]', { timeout: 60_000 })
        .then(() => true)
        .catch(() => false);
    check("陷阱门弹出 Python 题", quizAppeared);

    if (quizAppeared) {
        await page.screenshot({ path: path.join(OUT, "05-quiz.png") });
        const quizTier = await page.locator('[data-testid="maze-quiz-tier"]').textContent().catch(() => "");
        check("题目显示所属档位", (quizTier || "").includes("入门"), quizTier || "");
        // 找正确答案：从题库里读 answer 下标
        const answerIndex = await page.evaluate(() => window.__maze3d?.quiz?.()?.question?.answer ?? null);
        if (answerIndex !== null && answerIndex !== undefined) {
            await page.click(`[data-testid="maze-quiz-option-${answerIndex}"]`);
        } else {
            // 拿不到就逐个点，直到答对（每题最多 4 个选项）
            for (let option = 0; option < 4; option += 1) {
                const stillThere = await page.locator('[data-testid="maze-quiz"]').count();
                if (!stillThere) break;
                await page.click(`[data-testid="maze-quiz-option-${option}"]`).catch(() => {});
                await page.waitForTimeout(350);
            }
        }
        await page.waitForTimeout(500);
    }

    // 8. 用自动解法跑完整局
    const solution = await page.evaluate(() => window.__maze3d?.solution?.() ?? "");
    check("拿到通关解法", solution.includes("move()"), `${solution.split("\n").length} 行指令`);
    await page.evaluate((code) => window.__maze3d?.run?.(code), solution);

    // 9. 结算面板
    const winReached = await page
        .waitForSelector('[data-testid="maze-result"]', { timeout: 150_000 })
        .then(() => true)
        .catch(() => false);
    check("通关并弹出结算面板", winReached);
    if (winReached) {
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(OUT, "06-result.png") });
        const resultText = await page.locator('[data-testid="maze-result"]').textContent();
        check("结算面板显示学习信息", /本局答题/.test(resultText || ""), (resultText || "").slice(0, 40));
    }

    // 9. 学习档案落盘
    const archive = await page.evaluate(() => window.__maze3d?.progress?.() ?? null);
    check("学习档案已记录", Boolean(archive && archive.runs > 0), archive ? `runs=${archive.runs}` : "");

    // 10. 返回大厅：结算面板上的按钮优先，关掉结算后再点 HUD 上的
    const resultBack = page.locator('[data-testid="maze-result-back"]');
    if (await resultBack.count()) {
        await resultBack.click();
    } else {
        await page.click('[data-testid="maze-back-to-lobby"]').catch(() => {});
    }
    await page.waitForTimeout(2500);
    const backHome = await page.evaluate(() => window.location.pathname);
    check("返回大厅", backHome === "/", `pathname=${backHome}`);
    await page.screenshot({ path: path.join(OUT, "07-lobby.png") });

    // 11. 首页有迷宫入口
    await page.waitForSelector('[data-testid="maze3d-entry-button"]', { timeout: 20_000 }).catch(() => {});
    const entry = await page.locator('[data-testid="maze3d-entry-button"]').count();
    check("首页有迷宫入口", entry > 0, `命中 ${entry} 处`);

    // 12. 从首页入口能再进一次迷宫
    if (entry > 0) {
        await page.click('[data-testid="maze3d-entry-button"]');
        const reopened = await page
            .waitForSelector('[data-testid="maze-difficulty-easy"]', { timeout: 30_000 })
            .then(() => true)
            .catch(() => false);
        check("首页入口能重新进入迷宫", reopened);
    }

    // 13. 每日一图：切过去以后进入关卡，HUD 上要能看出这一局是每日图
    if (await page.locator('[data-testid="maze-mode-daily"]').count()) {
        await page.click('[data-testid="maze-mode-daily"]');
        await page.waitForTimeout(200);
        const dailyActive = await page
            .locator('[data-testid="maze-mode-daily"]')
            .evaluate((el) => el.className.includes("amber"));
        check("每日一图模式可切换", dailyActive);

        const dailyLabel = await page.locator('[data-testid="maze-mode-daily"]').textContent();
        check("每日一图显示当天日期", /\d{2}-\d{2}/.test(dailyLabel || ""), dailyLabel || "");

        await page.click('[data-testid="maze-difficulty-easy"]');
        const dailyHud = await page
            .waitForSelector('[data-testid="maze-hud-daily"]', { timeout: 30_000 })
            .then(() => true)
            .catch(() => false);
        check("每日一图进关后 HUD 有标记", dailyHud);
        await page.screenshot({ path: path.join(OUT, "08-daily.png") });

        const dailyProgress = await page.evaluate(() => window.__maze3d?.progress?.() ?? null);
        check(
            "每日一图状态可读取",
            Boolean(dailyProgress && typeof dailyProgress.dailyClear === "object"),
        );

        await page.click('[data-testid="maze-back-to-lobby"]').catch(() => {});
        await page.waitForTimeout(1200);
    }

    const realErrors = consoleErrors.filter(
        (text) => !/favicon|Download the React DevTools|WebGL|SwiftShader|GroupMarkerNotSet/i.test(text),
    );
    check("没有运行时错误", realErrors.length === 0, realErrors.slice(0, 3).join(" | "));

    await browser.close();

    console.log("");
    if (failures.length > 0) {
        console.log(`3D 迷宫验收失败 ${failures.length} 项：`);
        failures.forEach((line) => console.log(line));
        process.exit(1);
    }
    console.log("3D 迷宫验收全部通过 ✅");
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
