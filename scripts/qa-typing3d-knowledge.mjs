/**
 * 3D 打字 · 学习卡 / 连击 / 错题本 的自动化验收。
 *
 * 检查：
 * - 打字窗口里出现知识点提示
 * - 答对后有连击提示、分数累加
 * - 打错的题进错题本
 * - 结算页出现「今天练到的知识点」和「错题本」
 */

import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "..", ".qa-typing3d-knowledge");
const URL = process.env.QA_TYPING3D_URL || "http://localhost:3000/typing-3d";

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
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const consoleErrors = [];
    page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${error.message}`));

    await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page
        .addStyleTag({ content: "nextjs-portal { display: none !important; }" })
        .catch(() => undefined);
    await page.waitForSelector('[data-testid="typing-3d-start"]:not([disabled])', { timeout: 60_000 });
    await page.click('[data-testid="typing-3d-start"]');
    const spawnOption = page.locator('[data-testid="typing-3d-spawn-option-0"]');
    if (await spawnOption.count()) {
        await spawnOption.click();
        await page.click('[data-testid="typing-3d-spawn-confirm"]');
    }
    await page.waitForSelector("canvas", { timeout: 30_000 });
    await page.waitForTimeout(2200);

    // 学习卡在「训练碑」上，不是第一块面板（第一块是线索碑）
    const panel = await page.evaluate(() => window.__typing3d?.trainPanel?.() ?? null);
    check("拿到训练碑坐标", Boolean(panel));
    await page.evaluate(
        ([x, z]) => window.__typing3d?.teleport?.(x, z - 2.2),
        [panel.x, panel.z],
    );
    await page.waitForSelector('[data-testid="typing-3d-panel-button"]', { timeout: 15_000 });
    await page.click('[data-testid="typing-3d-panel-button"]');
    await page.waitForSelector('[data-testid="typing-3d-question"]', { timeout: 15_000 });

    const knowledge = await page
        .locator('[data-testid="typing-3d-knowledge"]')
        .textContent()
        .catch(() => null);
    check("打字窗口显示知识点", Boolean(knowledge && knowledge.trim()), (knowledge || "").slice(0, 40));
    await page.screenshot({ path: path.join(OUT, "01-knowledge.png") });

    await page.keyboard.type("zzz-not-the-answer", { delay: 8 });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    const wrongState = await page.evaluate(() => window.__typing3dUi?.stats?.()?.wrong ?? 0);
    check("打错计入错题", wrongState >= 1, `wrong=${wrongState}`);

    const raw = await page
        .locator('[data-testid="typing-3d-pinyin"]')
        .textContent()
        .catch(() => null);
    const question = await page.locator('[data-testid="typing-3d-question"]').textContent();
    const answer = ((raw && raw.trim()) || (question || "").trim())
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
    await page.locator('[data-testid="typing-3d-input"]').fill("");
    await page.keyboard.type(answer, { delay: 10 });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);

    const comboFlash = await page.locator('[data-testid="typing-3d-combo-flash"]').count();
    check("答对后出现连击提示", comboFlash > 0);
    await page.screenshot({ path: path.join(OUT, "02-combo.png") });

    const score = await page.evaluate(() => window.__typing3dUi?.stats?.()?.score ?? 0);
    check("连击后分数累加", score > 0, `score=${score}`);

    const stars = await page.locator('[data-testid="typing-3d-level-stars"]').count();
    check("过关后显示星级", stars > 0);

    await page.evaluate(() => window.__typing3dUi?.finish?.());
    await page.waitForSelector('[data-testid="typing-3d-finished"]', { timeout: 15_000 });
    await page.waitForTimeout(500);
    const finishedText = await page
        .locator('[data-testid="typing-3d-finished"]')
        .locator("..")
        .innerText();
    check("结算页出现「今天练到的知识点」", finishedText.includes("今天练到的知识点"));
    check("结算页出现「错题本」", finishedText.includes("错题本"));
    check("结算页显示速度", /字\/分/.test(finishedText));
    check("结算页显示星级", /星级/.test(finishedText));
    check("结算页出现「知识点掌握度」", finishedText.includes("知识点掌握度"));
    const tierBadges = await page.locator('[data-testid="typing-3d-mastery-tier"]').count();
    check("掌握度列出档位", tierBadges > 0, `${tierBadges} 个`);
    const savedMastery = await page.evaluate(() =>
        window.localStorage.getItem("lexiang.typing.mastery"),
    );
    check("掌握度写进了本地存档", Boolean(savedMastery && savedMastery.includes("attempts")));
    await page.screenshot({ path: path.join(OUT, "03-finished.png") });

    const reviewButton = page.locator('[data-testid="typing-3d-review-missed"]');
    check("有「重练错题」按钮", (await reviewButton.count()) > 0);
    if (await reviewButton.count()) {
        await reviewButton.click();
        await page.waitForTimeout(1000);
        const levelText = await page.locator('[data-testid="typing-3d-level"]').textContent();
        check("重练只保留错题", /第 1 \/ 1 关/.test(levelText || ""), (levelText || "").trim());
        await page.screenshot({ path: path.join(OUT, "04-review.png") });
    }

    // 回到结算页，测「练薄弱点」定向复习。
    await page.evaluate(() => window.__typing3dUi?.finish?.());
    await page.waitForSelector('[data-testid="typing-3d-finished"]', { timeout: 15_000 });
    await page.waitForTimeout(400);
    const weakButton = page.locator('[data-testid="typing-3d-review-weak"]');
    check("有「练薄弱点」按钮", (await weakButton.count()) > 0);
    if (await weakButton.count()) {
        await weakButton.click();
        await page.waitForTimeout(1200);
        const levelText = await page.locator('[data-testid="typing-3d-level"]').textContent();
        const matched = /第 1 \/ (\d+) 关/.exec(levelText || "");
        check(
            "定向复习挑出薄弱知识点",
            Boolean(matched) && Number(matched[1]) > 0,
            (levelText || "").trim(),
        );
        await page.screenshot({ path: path.join(OUT, "05-weak-review.png") });
    }

    // 刷新之后，开场卡片应该能看到掌握度总览。
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="typing-3d-start"]', { timeout: 60_000 });
    await page.waitForTimeout(800);
    const overview = await page.locator('[data-testid="typing-3d-mastery-overview"]').count();
    check("开场显示掌握度总览", overview > 0);

    console.log("");
    console.log(`控制台错误：${consoleErrors.length}`);
    for (const error of consoleErrors.slice(0, 8)) console.log("  - " + error);
    await browser.close();
    console.log(failures.length || consoleErrors.length ? "存在失败项 ❌" : "全部通过 ✅");
    process.exit(failures.length || consoleErrors.length ? 1 : 0);
}

await main();
