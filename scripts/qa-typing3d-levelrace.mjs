/**
 * 3D 打字的「换关竞态」验收。
 *
 * 之前有个真 bug：穿门换关的那一瞬间，任务状态（哪几条线索已经归档）
 * 比关卡慢半拍。新关卡的线索碑会被上一关的归档记录当成「已经归档」，
 * 结果门永远打不开——表现是玩家刚进新房间，线索碑就点不开了。
 *
 * 这个脚本专门盯这个时序：每一关都把线索归档满，再穿门换关，
 * 换关后**同一帧**就去开线索碑，看是不是每一次都开得开。
 *
 * 跑之前先起开发服务器：
 *
 *     npm run dev
 *     node scripts/qa-typing3d-levelrace.mjs
 */

import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "..", ".qa-typing3d-levelrace");
const URL = process.env.QA_TYPING3D_URL || "http://localhost:3000/typing-3d";
const ROUNDS = Number(process.env.QA_TYPING3D_ROUNDS || 6);

const failures = [];

function check(name, ok, detail = "") {
    console.log(`${ok ? "  OK  " : "  FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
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

/** 等游戏进入某个阶段。 */
async function waitPhase(page, expected, timeout = 20_000) {
    await page.waitForFunction(
        (value) => window.__typing3dUi?.phase?.() === value,
        expected,
        { timeout },
    );
}

async function main() {
    mkdirSync(OUT, { recursive: true });

    const browser = await chromium.launch({
        executablePath: resolveChromium(),
        args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message.slice(0, 160)));

    await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page
        .addStyleTag({ content: "nextjs-portal { display: none !important; }" })
        .catch(() => undefined);
    await page.waitForSelector('[data-testid="typing-3d-start"]:not([disabled])', { timeout: 60_000 });
    await page.click('[data-testid="typing-3d-start"]');
    const option = page.locator('[data-testid="typing-3d-spawn-option-0"]');
    if (await option.count()) {
        await option.click();
        await page.click('[data-testid="typing-3d-spawn-confirm"]');
    }
    await page.waitForTimeout(2500);

    const pinyinMode = await page.evaluate(
        () => window.__typing3dUi?.inputMode?.() === "pinyin",
    );

    for (let round = 1; round <= ROUNDS; round += 1) {
        const levelText = (await page.locator('[data-testid="typing-3d-level"]').textContent()) ?? "";

        // 先把这一关的线索都归档：让任务状态里留下 archived 记录。
        // 不归档的话，「状态没同步」这个 bug 就被掩盖了。
        const clues = await page.evaluate(() => window.__typing3dUi?.clues?.() ?? []);
        const cluePanels = await page.evaluate(() => window.__typing3d?.cluePanels?.() ?? []);
        for (let index = 0; index < cluePanels.length; index += 1) {
            await waitPhase(page, "playing");
            await page.evaluate((id) => window.__typing3d?.openPanel?.(id), cluePanels[index].id);
            await page.locator('[data-testid="typing-3d-input"]').waitFor({
                state: "visible",
                timeout: 15_000,
            });
            const input = page.locator('[data-testid="typing-3d-input"]');
            await input.fill("");
            const clue = clues[index];
            await page.keyboard.type(pinyinMode ? clue.pinyin : clue.text, { delay: 4 });
            await page.keyboard.press("Enter");
            await page.waitForTimeout(900);
        }
        const archived = await page.evaluate(
            () => window.__typing3dUi?.mission?.()?.archived?.length ?? 0,
        );
        check(
            `第 ${round} 关：线索都归档了`,
            archived === cluePanels.length,
            `${archived}/${cluePanels.length}`,
        );

        // 开门、穿门换关
        await page.evaluate(() => window.__typing3d?.openDoor?.());
        await page.waitForTimeout(200);
        const door = await page.evaluate(() => window.__typing3d?.door?.() ?? null);
        await page.evaluate(
            ([x, z]) => window.__typing3d?.teleport?.(x, z + 1.2),
            [door.x, door.z],
        );
        await page.waitForFunction(
            (text) =>
                (document.querySelector('[data-testid="typing-3d-level"]')?.textContent ?? "") !== text,
            levelText,
            { timeout: 20_000 },
        );

        // 关键：换关后同一帧就去开线索碑。
        // 任务状态要是没跟着换，这里就会弹出「这条线索已经归档了」。
        const opened = await page.evaluate(async () => {
            const panel = (window.__typing3d?.cluePanels?.() ?? [])[0];
            window.__typing3d?.openPanel?.(panel.id);
            await new Promise((resolve) => setTimeout(resolve, 400));
            return {
                panelId: panel.id,
                task: window.__typing3dUi?.task?.() ?? null,
                mission: window.__typing3dUi?.mission?.() ?? null,
                phase: window.__typing3dUi?.phase?.(),
                hint: document.querySelector('[data-testid="typing-3d-hint"]')?.textContent ?? "",
                input: Boolean(document.querySelector('[data-testid="typing-3d-input"]')),
            };
        });
        const missionLevel = opened.mission?.level ?? -1;
        check(
            `第 ${round} 关：换关后任务状态跟着换了`,
            opened.mission?.archived?.length === 0 && missionLevel === round,
            JSON.stringify(opened.mission),
        );
        check(
            `第 ${round} 关：换关后立刻能开线索碑`,
            opened.input && opened.task?.panelId === opened.panelId,
            `task=${JSON.stringify(opened.task)} hint="${opened.hint}"`,
        );

        // 关掉打字框，等回到 playing 再进下一轮
        await page.keyboard.press("Escape");
        await waitPhase(page, "playing");
    }

    check("全程没有页面报错", errors.length === 0, errors.slice(0, 2).join(" | "));

    await browser.close();

    if (failures.length) {
        console.log(`\n${failures.length} 项未通过：`);
        failures.forEach((line) => console.log(`  ${line}`));
        process.exit(1);
    }
    console.log("\n全部通过 ✅");
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
