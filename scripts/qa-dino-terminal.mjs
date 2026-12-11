/**
 * 恐龙大世界 · 研究终端冒烟测试
 *
 * 打开 /dino/index.html，检查：
 * - 页面没有控制台报错
 * - 研究终端能打开，三个页签都能渲染
 * - 图鉴研究能答题并给出奖励
 * - 练习场能补麻醉镖
 */

import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const EXECUTABLE =
    process.env.PLAYWRIGHT_CHROMIUM ||
    "C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1254/chrome-win64/chrome.exe";
const BASE = process.env.DINO_URL || "http://localhost:3000/dino/index.html";
const OUT = "scripts/.qa-dino";

mkdirSync(OUT, { recursive: true });

const errors = [];
const browser = await chromium.launch({
    executablePath: EXECUTABLE,
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 840 } });
page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(String(error)));

await page.goto(BASE, { waitUntil: "load", timeout: 60000 });
await page.waitForFunction(() => window.__THREE !== undefined, null, { timeout: 60000 });
await page.waitForTimeout(1500);

// 进入游戏
await page.evaluate(() => {
    const button = document.getElementById("btnStart");
    if (button) button.click();
});
await page.waitForTimeout(1200);

// 关掉序章剧情
await page.evaluate(() => {
    const ok = document.getElementById("storyOk");
    if (ok && !document.getElementById("storyPanel").hidden) ok.click();
});
await page.waitForTimeout(400);

const checks = [];
const record = (name, ok, extra = "") => {
    checks.push({ name, ok, extra });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? " :: " + extra : ""}`);
};

// 终端能打开
await page.keyboard.press("KeyF");
await page.waitForTimeout(400);
const terminalVisible = await page.isVisible("#terminalScreen");
record("按 F 打开研究终端", terminalVisible);

// 速查表
await page.click('.term-tab[data-term-tab="cheat"]');
await page.waitForTimeout(250);
const cheatItems = await page.locator("#termSide .term-item").count();
const cheatCode = await page.locator("#termDetail .code-block").first().innerText();
record("速查表列出知识点", cheatItems > 20, `${cheatItems} 条`);
record("速查表展示代码", cheatCode.length > 5, cheatCode.split("\n")[0]);
await page.screenshot({ path: `${OUT}/term-cheat.png` });

// 图鉴研究：先发现一种恐龙
await page.evaluate(() => {
    window.__player.book = 1;
});
await page.click('.term-tab[data-term-tab="dex"]');
await page.waitForTimeout(250);
const dexItems = await page.locator("#termSide .term-item").count();
record("图鉴研究列出 12 种", dexItems === 12, `${dexItems} 种`);
await page.screenshot({ path: `${OUT}/term-dex.png` });

// 练习场
await page.click('.term-tab[data-term-tab="train"]');
await page.waitForTimeout(250);
const trainOpts = await page.locator("#termDetail .q-opt").count();
record("练习场出题 3 个选项", trainOpts === 3, `${trainOpts} 个`);
await page.screenshot({ path: `${OUT}/term-train.png` });

// 成就
await page.click('.term-tab[data-term-tab="achieve"]');
await page.waitForTimeout(250);
const achItems = await page.locator("#termDetail .ach").count();
record("成就页列出 9 个成就", achItems === 9, `${achItems} 个`);
await page.screenshot({ path: `${OUT}/term-achieve.png` });

// 解锁一个成就（击倒一名偷猎者）
await page.evaluate(() => {
    const poacher = window.__poachers?.find((p) => p.alive);
    if (poacher) window.__hitPoacher(poacher, 999);
});
await page.waitForTimeout(400);
const unlockedCount = await page.evaluate(() => Object.keys(window.__unlocked || {}).length);
record("击倒偷猎者解锁成就", unlockedCount >= 1, `${unlockedCount} 个`);

// 答对一题 -> 麻醉镖增加
await page.click('.term-tab[data-term-tab="train"]');
await page.waitForTimeout(250);
const ammoBefore = await page.evaluate(() => window.__player.ammo);
await page.evaluate(() => {
    const detail = document.getElementById("termDetail");
    detail.querySelectorAll(".q-opt")[0].click();
});
await page.waitForTimeout(400);
const answered = await page.locator("#termDetail .q-explain").count();
record("答题后给出解析", answered > 0);
const ammoAfter = await page.evaluate(() => window.__player.ammo);
record("答题后麻醉镖增加", ammoAfter > ammoBefore, `${ammoBefore} -> ${ammoAfter}`);

// 答题增益：答对练习题 -> 射速提升；研究成功物种 -> 移速提升
await page.click("#termNextQ").catch(() => undefined);
await page.waitForTimeout(300);
await page.evaluate(() => window.__answerQuiz(window.__quizAnswer()));
await page.waitForTimeout(400);
const buffAfter = await page.evaluate(() => window.__buff());
const buffToast = await page.locator(".toast-item").last().innerText().catch(() => "");
record(
    "答对后获得射速增益",
    buffAfter.fire && buffToast.includes("射速提升"),
    `剩 ${buffAfter.fireLeft}s · ${buffToast.trim()}`,
);
record("HUD 显示答题增益", await page.isVisible("#chipBuff"));

// 图鉴研究成功 -> 移速提升
await page.evaluate(() => {
    const sp = window.__species?.[0];
    if (sp) window.__discovered[sp.key] = true;
});
await page.click('.term-tab[data-term-tab="dex"]');
await page.waitForTimeout(300);
await page.evaluate(() => {
    const item = document.querySelector("#termSide .term-item");
    if (item) item.click();
});
await page.waitForTimeout(300);
const dexAnswer = await page.evaluate(() => window.__quizAnswer());
record("图鉴题可以作答", dexAnswer >= 0);
await page.evaluate(() => window.__answerQuiz(window.__quizAnswer()));
await page.waitForTimeout(400);
const buffSpeed = await page.evaluate(() => window.__buff());
record("研究成功获得移速增益", buffSpeed.speed, `剩 ${buffSpeed.speedLeft}s`);

// 关掉终端
await page.keyboard.press("KeyF");
await page.waitForTimeout(300);
record("再按 F 关闭终端", !(await page.isVisible("#terminalScreen")));

// 弹药 HUD
const ammoText = await page.locator("#hudAmmo").innerText();
record("HUD 显示麻醉镖数量", /^\d+$/.test(ammoText.trim()), ammoText);

// 世界里的终端：走到跟前应该能看到提示
await page.evaluate(() => {
    const pos = window.__termPos;
    // 站在出生点这一侧，正对着终端屏幕
    window.__player.x = pos.x - 2.6;
    window.__player.z = pos.z + 3.2;
    // 游戏的正前方是 (-sin yaw, -cos yaw)
    window.__player.yaw = Math.atan2(-(pos.x - window.__player.x), -(pos.z - window.__player.z));
});
await page.waitForTimeout(700);
const promptOn = await page.evaluate(() => document.getElementById("termPrompt").classList.contains("on"));
record("走近终端出现 F 提示", promptOn);
await page.screenshot({ path: `${OUT}/world-terminal.png` });

// 开一枪，弹药应该减少
const ammoPreShot = await page.evaluate(() => window.__player.ammo);
await page.evaluate(() => {
    window.__player.fireAt = 0;
    window.__fire();
});
await page.waitForTimeout(300);
const ammoPostShot = await page.evaluate(() => window.__player.ammo);
record("射击消耗麻醉镖", ammoPostShot === ammoPreShot - 1, `${ammoPreShot} -> ${ammoPostShot}`);

// 打空弹药后应该自动打开终端
await page.evaluate(() => { window.__player.ammo = 0; window.__player.fireAt = 0; });
await page.evaluate(() => window.__fire());
await page.waitForTimeout(400);
const autoTerminal = await page.isVisible("#terminalScreen");
record("弹药打空自动打开终端", autoTerminal);
await page.screenshot({ path: `${OUT}/auto-terminal.png` });

// 爷爷的笔记页里应该带 Python 卡片
await page.evaluate(() => {
    if (document.getElementById("terminalScreen")) {
        document.getElementById("terminalScreen").hidden = true;
    }
    window.__story(
        "追捕笔记 · 第 1 页",
        ["【追捕笔记·第 1 页】「第 3 天。黑爪有六个人、两艘铁壳船。」"],
        "amber",
        {
            title: "第 1 页 · 观察清单",
            code: 'seen = []\nseen.append("赤吼")\nprint(len(seen))',
            note: "爷爷把每天看到的恐龙记在一个列表里。",
        },
    );
});
await page.waitForTimeout(600);
const storyPy = await page.locator(".story-py pre").count();
record("笔记页带 Python 卡片", storyPy > 0);
await page.screenshot({ path: `${OUT}/notebook.png` });

await page.screenshot({ path: `${OUT}/terminal.png` });

await browser.close();

console.log("");
console.log(`控制台错误：${errors.length}`);
for (const error of errors.slice(0, 10)) console.log("  - " + error);
const failed = checks.filter((check) => !check.ok);
console.log(`检查项：${checks.length - failed.length} / ${checks.length} 通过`);
process.exit(failed.length || errors.length ? 1 : 0);
