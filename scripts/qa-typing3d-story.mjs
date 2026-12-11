/**
 * 3D 打字 · 「档案室」探索玩法的自动化验收。
 *
 * 检查：
 * - 房间里有线索碑，靠近能打开打字框
 * - 敲对残句后线索归档，档案柱进度前进
 * - 线索齐了以后解密台解锁，能按时间顺序拼接
 * - 拼完以后出剧情卡片，门打开
 * - HUD 有目标提示，线索板能展开收起
 */

import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "..", ".qa-typing3d-story");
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

/** 打字：把答案敲进输入框然后回车。 */
async function typeAnswer(page, answer) {
    await page.locator('[data-testid="typing-3d-input"]').fill("");
    await page.keyboard.type(answer, { delay: 6 });
    await page.keyboard.press("Enter");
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
    await page.waitForTimeout(2500);

    // ---------------------------------------------------------------- 房间结构
    const panels = await page.evaluate(() => window.__typing3d?.panels?.() ?? []);
    const cluePanels = panels.filter((panel) => panel.kind === "clue");
    const decryptPanel = panels.find((panel) => panel.kind === "decrypt");
    const trainPanel = panels.find((panel) => panel.kind === "train");
    check("房间里有线索碑", cluePanels.length >= 1, `${cluePanels.length} 块`);
    check("房间里有解密台", Boolean(decryptPanel));
    check("房间里有训练碑", Boolean(trainPanel));

    const props = await page.evaluate(() => window.__typing3d?.layout?.()?.props?.length ?? 0);
    check("房间里摆了家具（不再是空场景）", props >= 4, `${props} 件`);
    await page.screenshot({ path: path.join(OUT, "01-room.png") });

    // 指引标：开局长在第一块线索碑上
    const waypointAtStart = await page.evaluate(() => window.__typing3d?.waypoint?.() ?? null);
    check(
        "指引标指向第一块线索碑",
        Boolean(waypointAtStart?.visible) &&
            Math.hypot(
                waypointAtStart.x - cluePanels[0].x,
                waypointAtStart.z - cluePanels[0].z,
            ) < 0.01,
        JSON.stringify(waypointAtStart),
    );

    // ---------------------------------------------------------------- HUD
    const objective = await page.locator('[data-testid="typing-3d-objective"]').textContent();
    check("HUD 显示当前目标", Boolean(objective && objective.trim()), (objective || "").trim());
    check("目标提示提到找线索", /线索碑/.test(objective || ""), (objective || "").trim());

    // ---------------------------------------------------------------- 解码线索
    const clues = await page.evaluate(() => window.__typing3dUi?.clues?.() ?? []);
    // 输入模式从调试钩子读，HUD 上现在只留一个字形角标，不能靠文案判断了
    const pinyinMode = await page.evaluate(
        () => window.__typing3dUi?.inputMode?.() === "pinyin",
    );

    // 先走到第一块线索碑
    const first = cluePanels[0];
    await page.evaluate(
        ([x, z]) => window.__typing3d?.teleport?.(x, z - 2.4),
        [first.x, first.z],
    );
    await page.waitForSelector('[data-testid="typing-3d-panel-button"]', { timeout: 15_000 });
    await page.click('[data-testid="typing-3d-panel-button"]');
    await page.waitForSelector('[data-testid="typing-3d-question"]', { timeout: 15_000 });

    const shown = await page.locator('[data-testid="typing-3d-question"]').textContent();
    check("线索碑显示残句", Boolean(shown && shown.trim()), (shown || "").trim());

    // 敲错一次，确认不归档
    await typeAnswer(page, "zzz-not-it");
    await page.waitForTimeout(400);
    const afterWrong = await page.evaluate(() => window.__typing3dUi?.mission?.()?.archived?.length ?? 0);
    check("敲错不会归档", afterWrong === 0, `archived=${afterWrong}`);

    // 敲对
    const answer = pinyinMode ? clues[0].pinyin : clues[0].text;
    await typeAnswer(page, answer);
    await page.waitForTimeout(1000);
    const afterRight = await page.evaluate(() => window.__typing3dUi?.mission?.()?.archived?.length ?? 0);
    check("敲对后线索归档", afterRight === 1, `archived=${afterRight}`);

    const solved = await page.evaluate(() => window.__typing3d?.solvedPanels?.() ?? []);
    check("线索碑在场景里变绿", solved.length === 1, `solved=${solved.join(",")}`);
    await page.screenshot({ path: path.join(OUT, "02-clue-archived.png") });

    // ---------------------------------------------------------------- 线索板
    const boardToggle = page.locator('[data-testid="typing-3d-clue-board-toggle"]');
    check("出现线索板入口", (await boardToggle.count()) > 0);
    if (await boardToggle.count()) {
        await boardToggle.click();
        await page.waitForTimeout(300);
        const board = await page.locator('[data-testid="typing-3d-clue-board"]').textContent();
        check("线索板里能看到残句", Boolean(board && board.includes(clues[0].text)), (board || "").trim());
        await page.screenshot({ path: path.join(OUT, "03-clue-board.png") });
        await boardToggle.click();
        await page.waitForTimeout(200);
        check("线索板能收起", (await page.locator('[data-testid="typing-3d-clue-board"]').count()) === 0);
    }

    // ---------------------------------------------------------------- 剩下的线索
    for (let index = 1; index < cluePanels.length; index += 1) {
        const panel = cluePanels[index];
        await page.evaluate(
            ([x, z]) => window.__typing3d?.teleport?.(x, z - 2.4),
            [panel.x, panel.z],
        );
        await page.waitForTimeout(400);
        await page.waitForSelector('[data-testid="typing-3d-panel-button"]', { timeout: 15_000 });
        await page.click('[data-testid="typing-3d-panel-button"]');
        await page.waitForSelector('[data-testid="typing-3d-question"]', { timeout: 15_000 });
        const text = pinyinMode ? clues[index].pinyin : clues[index].text;
        await typeAnswer(page, text);
        await page.waitForTimeout(900);
    }
    const allArchived = await page.evaluate(
        () => window.__typing3dUi?.mission?.()?.archived?.length ?? 0,
    );
    check("所有线索都归档了", allArchived === cluePanels.length, `${allArchived}/${cluePanels.length}`);

    // 指引标：线索齐了以后该指向解密台
    const waypointAtDecrypt = await page.evaluate(() => window.__typing3d?.waypoint?.() ?? null);
    check(
        "线索齐了指引标指向解密台",
        Boolean(waypointAtDecrypt?.visible) &&
            Math.hypot(
                waypointAtDecrypt.x - decryptPanel.x,
                waypointAtDecrypt.z - decryptPanel.z,
            ) < 0.01,
        JSON.stringify(waypointAtDecrypt),
    );

    // ---------------------------------------------------------------- 解密台
    await page.evaluate(
        ([x, z]) => window.__typing3d?.teleport?.(x, z - 2.4),
        [decryptPanel.x, decryptPanel.z],
    );
    await page.waitForTimeout(400);
    await page.waitForSelector('[data-testid="typing-3d-panel-button"]', { timeout: 15_000 });
    await page.click('[data-testid="typing-3d-panel-button"]');
    await page.waitForTimeout(500);
    const decryptOpen = await page.locator('[data-testid="typing-3d-input"]').count();
    check("线索齐了以后解密台能打开", decryptOpen > 0);
    await page.screenshot({ path: path.join(OUT, "04-decrypt.png") });

    // 按时间正序把残句接起来
    for (let index = 0; index < clues.length; index += 1) {
        const text = pinyinMode ? clues[index].pinyin : clues[index].text;
        await typeAnswer(page, text);
        await page.waitForTimeout(700);
    }
    const decryptDone = await page.evaluate(
        () => window.__typing3dUi?.mission?.()?.decryptDone ?? 0,
    );
    check("解密台按顺序拼完了", decryptDone === clues.length, `${decryptDone}/${clues.length}`);

    // ---------------------------------------------------------------- 剧情 + 开门
    await page.waitForSelector('[data-testid="typing-3d-story-beat"]', { timeout: 15_000 });
    const beat = await page.locator('[data-testid="typing-3d-story-beat"]').textContent();
    check("解密后出现剧情卡片", Boolean(beat && beat.trim().length > 12));
    await page.screenshot({ path: path.join(OUT, "05-story.png") });

    const doorOpen = await page.evaluate(() => window.__typing3d?.doorOpen?.() ?? false);
    check("解密后出口门打开", doorOpen === true);

    const waypointAtDoor = await page.evaluate(() => window.__typing3d?.waypoint?.() ?? null);
    const doorSpec = await page.evaluate(() => window.__typing3d?.door?.() ?? null);
    check(
        "解密后指引标指向出口门",
        Boolean(waypointAtDoor?.visible) &&
            Math.hypot(
                waypointAtDoor.x - (doorSpec?.x ?? 0),
                waypointAtDoor.z - (doorSpec?.z ?? 0),
            ) < 0.01,
        JSON.stringify(waypointAtDoor),
    );

    await page.click('[data-testid="typing-3d-story-continue"]');
    await page.waitForTimeout(400);

    // ---------------------------------------------------------------- 门外的走廊
    const door = await page.evaluate(() => window.__typing3d?.door?.() ?? null);
    if (door) {
        // 站在门槛内侧往门外看：跨过 z = depth/2 + 0.4 就会直接换关，
        // 想拍到走廊只能停在门口往前看。
        await page.evaluate(
            ([x, z]) => {
                window.__typing3d?.teleport?.(x, z - 2.6);
                window.__typing3d?.faceTowards?.(x, z + 6);
            },
            [door.x, door.z],
        );
        await page.waitForTimeout(900);
        await page.screenshot({ path: path.join(OUT, "06-corridor.png") });
        const stillInRoom = await page.evaluate(
            () => window.__typing3dUi?.mission?.()?.level ?? -1,
        );
        check("门口能看到走廊（没直接跳关）", stillInRoom >= 0, `level=${stillInRoom}`);
    }

    console.log("");
    console.log(`控制台错误：${consoleErrors.length}`);
    for (const error of consoleErrors.slice(0, 8)) console.log("  - " + error);
    await browser.close();
    console.log(failures.length || consoleErrors.length ? "存在失败项 ❌" : "全部通过 ✅");
    process.exit(failures.length || consoleErrors.length ? 1 : 0);
}

await main();
