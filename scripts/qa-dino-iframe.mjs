/**
 * 首页弹窗里的「恐龙大世界」冒烟测试。
 *
 * 走真实用户路径：首页 → 点「恐龙大世界」→ 弹窗里的 iframe 加载游戏 →
 * 开始游戏 → 按 F 打开研究终端 → 检查页签能渲染。
 */

import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "..", ".qa-dino-iframe");
const URL = process.env.QA_HOME_URL || "http://localhost:3000/";
const API = process.env.QA_API_URL || "http://localhost:8000/api/v1";

/** 首页要登录才有顶栏，先跟后端要一个临时账号。 */
async function loginAsQaUser() {
    const username = `qa_dino_${Date.now().toString().slice(-8)}`;
    const password = "qa-dino-123456";
    const registered = await fetch(`${API}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, email: `${username}@example.com`, password }),
    }).catch(() => null);
    if (!registered || !registered.ok) throw new Error("注册临时账号失败，后端没起来？");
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
    const revision = readdirSync(root)
        .filter((name) => name.startsWith("chromium-"))
        .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))[0];
    if (!revision) return undefined;
    for (const folder of ["chrome-win64", "chrome-win"]) {
        const exe = path.join(root, revision, folder, "chrome.exe");
        if (existsSync(exe)) return exe;
    }
    return undefined;
}

const failures = [];
/** 提上来是为了出错时也能把浏览器关掉。 */
let launchedBrowser = null;
function check(name, ok, detail = "") {
    console.log(`${ok ? "  OK " : "  FAIL"} ${name}${detail ? " — " + detail : ""}`);
    if (!ok) failures.push(name);
}

async function main() {
    mkdirSync(OUT, { recursive: true });
    const browser = await chromium.launch({
        executablePath: resolveChromium(),
        args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    launchedBrowser = browser;
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const consoleErrors = [];
    page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${error.message}`));

    const session = await loginAsQaUser();
    await page.addInitScript((payload) => {
        window.localStorage.setItem("auth-storage", JSON.stringify({ state: payload, version: 0 }));
        if (payload.user?.id) {
            window.localStorage.setItem(`newUserGuideCompleted:${payload.user.id}`, "true");
        }
    }, session);

    await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page
        .addStyleTag({ content: "nextjs-portal { display: none !important; }" })
        .catch(() => undefined);

    const entry = page.locator('[data-testid="dino-game-entry-button"]').first();
    await entry.waitFor({ timeout: 30_000 });
    await entry.scrollIntoViewIfNeeded();
    await entry.click();

    const frame = page.frameLocator('iframe[title*="恐龙"]');
    await frame.locator("#btnStart").waitFor({ timeout: 60_000 });
    // 加载层会盖住开始按钮，得等它退场再点，否则点到的是空气。
    await frame
        .locator("#loading")
        .waitFor({ state: "hidden", timeout: 60_000 })
        .catch(() => undefined);
    check("iframe 里游戏加载完成", true);

    const src = await page.locator('iframe[title*="恐龙"]').getAttribute("src");
    check("iframe 用了新的缓存版本号", (src || "").includes("v=15"), src || "");

    await frame.locator("#btnStart").click();
    await page.waitForTimeout(1500);
    await frame.locator("#storyOk").click().catch(() => undefined);
    await page.waitForTimeout(500);

    await frame.locator("#game").click({ position: { x: 700, y: 400 } }).catch(() => undefined);
    await page.keyboard.press("KeyF");
    await page.waitForTimeout(700);
    const terminalVisible = await frame.locator("#terminalScreen").isVisible();
    check("iframe 里能打开研究终端", terminalVisible);
    const cheatItems = await frame.locator("#termSide .term-item").count();
    check("终端速查表有内容", cheatItems > 20, `${cheatItems} 条`);
    await page.screenshot({ path: path.join(OUT, "01-iframe-terminal.png") });

    const ammo = await frame.locator("#hudAmmo").innerText();
    check("HUD 显示麻醉镖", /^\d+$/.test(ammo.trim()), ammo);

    console.log("");
    console.log(`控制台错误：${consoleErrors.length}`);
    for (const error of consoleErrors.slice(0, 8)) console.log("  - " + error);
    await browser.close();
    console.log(failures.length || consoleErrors.length ? "存在失败项 ❌" : "全部通过 ✅");
    process.exit(failures.length || consoleErrors.length ? 1 : 0);
}

try {
    await main();
} catch (error) {
    // 出错也要把浏览器关掉，不然会留一堆进程占内存，后面几次跑就容易崩。
    console.error("QA 失败：", error);
    await launchedBrowser?.close().catch(() => undefined);
    process.exit(1);
}
