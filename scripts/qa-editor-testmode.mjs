/**
 * 创意工坊「测试 → 通关 → 退出测试」回归。
 *
 * 报告的 bug：第一轮正常，第二轮点完通关退出会卡在测试画面，
 * 必须再点一次「退出测试」或者刷新页面才能回到编辑器。
 *
 * 这个脚本连续跑两轮，每轮只点一次退出按钮，
 * 看能不能在超时里回到编辑场景。
 *
 *     node scripts/qa-editor-testmode.mjs
 */

import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "..", ".qa-editor");
const BASE = process.env.QA_BASE || "http://localhost:3000";
const API = process.env.QA_API_URL || "http://localhost:8000/api/v1";
const ROUNDS = Number(process.env.QA_ROUNDS || 2);

const failures = [];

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

async function loginAsQaUser() {
    const username = `qa_editor_${Date.now().toString().slice(-8)}`;
    const password = "qa-editor-123456";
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

function check(name, ok, detail = "") {
    if (ok) {
        console.log(`  OK  ${name}${detail ? ` — ${detail}` : ""}`);
    } else {
        failures.push(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
        console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
    }
}

async function waitForState(page, predicate, timeout = 15_000) {
    try {
        await page.waitForFunction(predicate, null, { timeout, polling: 100 });
        return true;
    } catch {
        return false;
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
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const session = await loginAsQaUser();
    await page.addInitScript((payload) => {
        window.localStorage.setItem("auth-storage", JSON.stringify({ state: payload, version: 0 }));
        if (payload.user?.id) {
            window.localStorage.setItem(`newUserGuideCompleted:${payload.user.id}`, "true");
        }
    }, session);

    const consoleErrors = [];
    const pageTrace = [];
    page.on("console", (message) => {
        const text = message.text();
        pageTrace.push(`[${message.type()}] ${text}`);
        if (message.type() === "error") consoleErrors.push(text);
    });
    page.on("pageerror", (error) => {
        consoleErrors.push(`pageerror: ${error.message}\n${error.stack ?? ""}`);
    });

    await page.goto(`${BASE}/editor`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.evaluate(() => {
        const style = document.createElement("style");
        style.textContent = "nextjs-portal { display: none !important; }";
        document.head.appendChild(style);
    }).catch(() => undefined);

    // 用「简单跳跃」模板：自带起点和终点，直接可以测试
    await page.getByRole("button", { name: "模板选择" }).click();
    await page.getByText("简单跳跃", { exact: true }).first().click();

    const editing = await waitForState(
        page,
        () => window.__editorDebug?.isEditing?.() === true,
        30_000,
    );
    check("进入编辑模式", editing);
    check(
        "编辑器画布已创建",
        await waitForState(page, () => (window.__editorDebug?.canvasCount?.() ?? 0) > 0, 30_000),
    );
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, "01-editor.png") });

    // 新账号第一次编辑会弹新手教程，先跳过，免得挡住工具栏
    const skipTutorial = page.getByTitle("跳过教程");
    if (await skipTutorial.count()) {
        await skipTutorial.first().click().catch(() => undefined);
        await page.waitForTimeout(400);
    }

    // 加载关卡弹窗要能打开，并且用的是统一的面板状态组件
    await page.getByRole("button", { name: "加载", exact: true }).first().click();
    const panelState = await page
        .waitForSelector(
            '[data-testid="game-panel-loading"], [data-testid="game-panel-empty"], [data-testid="game-panel-error"]',
            { timeout: 15_000 },
        )
        .then(() => true)
        .catch(() => false);
    check("加载关卡弹窗使用统一状态组件", panelState);
    await page.screenshot({ path: path.join(OUT, "00-load-modal.png") });
    await page.click('[data-testid="level-select-close"]').catch(() => undefined);
    await page.waitForTimeout(300);

    for (let round = 1; round <= ROUNDS; round += 1) {
        console.log(`\n--- 第 ${round} 轮 ---`);

        await page.getByRole("button", { name: "测试", exact: true }).click();
        const entered = await waitForState(
            page,
            () => window.__editorDebug?.isTestMode?.() === true,
            20_000,
        );
        check(`第 ${round} 轮进入测试模式`, entered);

        const sceneReady = await waitForState(
            page,
            () => (window.__editorDebug?.activeScenes?.() ?? []).includes("PlatformGameScene"),
            20_000,
        );
        check(`第 ${round} 轮测试场景已启动`, sceneReady);
        await page.waitForTimeout(600);
        await page.screenshot({ path: path.join(OUT, `0${round + 1}-test-${round}.png`) });

        // 模拟通关：和 PlatformGameScene 发的事件完全一致
        await page.evaluate(() => window.__editorDebug?.completeTest?.());
        const completeShown = await page
            .getByText("测试通关！")
            .first()
            .isVisible({ timeout: 10_000 })
            .catch(() => false);
        check(`第 ${round} 轮出现通关弹窗`, completeShown);

        // 只点一次「退出测试，继续编辑」
        const exitButton = page.getByRole("button", { name: "退出测试，继续编辑" });
        if (await exitButton.count()) {
            await exitButton.first().click();
        } else {
            await page.getByRole("button", { name: "退出测试", exact: true }).first().click();
        }

        const exited = await waitForState(
            page,
            () => window.__editorDebug?.isTestMode?.() === false,
            12_000,
        );
        check(`第 ${round} 轮点一次退出就回到编辑器`, exited);

        if (exited) {
            const backToEditor = await waitForState(
                page,
                () => (window.__editorDebug?.activeScenes?.() ?? []).includes("LevelEditorScene"),
                20_000,
            );
            check(`第 ${round} 轮编辑场景已恢复`, backToEditor);
            check(
                `第 ${round} 轮容器里只有一块画布`,
                (await page.evaluate(() => window.__editorDebug?.canvasCount?.() ?? 0)) === 1,
                `canvas=${await page.evaluate(() => window.__editorDebug?.canvasCount?.() ?? 0)}`,
            );
        }

        await page.waitForTimeout(1000);
        await page.screenshot({ path: path.join(OUT, `0${round + 5}-after-exit-${round}.png`) });
    }

    const realErrors = consoleErrors.filter(
        (text) => !/favicon|React DevTools|WebGL|SwiftShader|GroupMarkerNotSet/i.test(text),
    );
    check("没有运行时错误", realErrors.length === 0, realErrors.slice(0, 3).join(" | "));

    // 回归护栏：场景停止时 store 订阅必须真的退掉。
    // 之前 Phaser 不会自动调用 Scene.shutdown()，订阅一直挂着，
    // 第二轮退出时僵尸回调操作已销毁的 displayList 才炸的。
    const shutdownCount = pageTrace.filter((line) =>
        line.includes("[LevelEditorScene] shutdown called"),
    ).length;
    check(
        "场景切换时会释放 store 订阅",
        shutdownCount >= ROUNDS,
        `shutdown called ${shutdownCount} 次 / ${ROUNDS} 轮`,
    );

    await browser.close();

    console.log("");
    if (failures.length > 0) {
        console.log(`创意工坊测试模式回归失败 ${failures.length} 项：`);
        failures.forEach((line) => console.log(line));
        console.log("\n--- 页面日志 ---");
        console.log(
            pageTrace
                .filter((line) => /EditorPage|EditorStore|LevelEditorScene|Phaser|error/i.test(line))
                .join("\n"),
        );
        process.exit(1);
    }
    console.log("创意工坊测试模式回归全部通过 ✅");
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
