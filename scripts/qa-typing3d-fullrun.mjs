/**
 * 3D 打字闯关（网页版）整轮通关验收：24 关从头打到尾。
 *
 * 跑之前先起开发服务器：
 *
 *     npm run dev
 *     node scripts/qa-typing3d-fullrun.mjs
 *
 * 每一关都：走到答题面板 -> 用**纯 ASCII 拼音**敲题 -> 门开 -> 穿门进下一关。
 * 全部走完后检查结算页、本地历史记录、服务端成绩记录。
 *
 * 比主 QA 慢不少（要打满 24 关），所以单独一个脚本，不进 npm test。
 */

import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "..", ".qa-typing3d");
const URL = process.env.QA_TYPING3D_URL || "http://localhost:3000/typing-3d";
const TOTAL = Number(process.env.QA_TYPING3D_TOTAL || 24);

const failures = [];

/** Playwright 自带的浏览器版本可能没装，这里退回到本机已装的 Chromium。 */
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

/**
 * Next 开发模式的报错浮层（<nextjs-portal>）会盖在页面上拦截点击：
 * 别的会话改代码时的一次性编译错误，就能把整个验收脚本顶死。
 * 那是环境噪音，不是被测代码的问题，所以这里把它藏起来；
 * 真正的运行时错误仍然由 pageerror 捕获，不会被掩盖。
 */
async function disableDevOverlay(page) {
    await page
        .addStyleTag({ content: "nextjs-portal { display: none !important; }" })
        .catch(() => undefined);
    await page
        .evaluate(() => {
            const style = document.createElement("style");
            style.textContent = "nextjs-portal { display: none !important; }";
            document.head.appendChild(style);
            // 浮层是后插进来的，顺手记一笔，验收结束时报告环境有没有在抖
            const observer = new MutationObserver(() => {
                if (document.querySelector("nextjs-portal")) {
                    window.__qaOverlaySeen = true;
                }
            });
            observer.observe(document.documentElement, { childList: true, subtree: true });
        })
        .catch(() => undefined);
}

function check(name, ok, detail = "") {
    console.log(`${ok ? "  OK  " : "  FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
}

async function passSpawnScreen(page) {
    const option = page.locator('[data-testid="typing-3d-spawn-option-0"]');
    if (await option.count()) {
        await option.click();
        await page.click('[data-testid="typing-3d-spawn-confirm"]');
    }
}

/** 敲一段文字进输入框并回车。 */
async function typeAnswer(page, text) {
    const input = page.locator('[data-testid="typing-3d-input"]');
    await input.waitFor({ state: "visible", timeout: 15_000 });
    await input.fill("");
    await page.keyboard.type(text, { delay: 6 });
    await page.keyboard.press("Enter");
}

/** 等游戏进入某个阶段（比固定 sleep 稳，慢机器上也不会踩空）。 */
async function waitPhase(page, expected, timeout = 15_000) {
    await page.waitForFunction(
        (value) => window.__typing3dUi?.phase?.() === value,
        expected,
        { timeout },
    );
}

/** 打开某块面板并等打字框就位。 */
async function openPanel(page, panel) {
    // 上一条线索的收尾动画还没跑完的时候不能开新面板
    await waitPhase(page, "playing");
    await page.evaluate((id) => window.__typing3d?.openPanel?.(id), panel.id);
    await page
        .locator('[data-testid="typing-3d-input"]')
        .waitFor({ state: "visible", timeout: 15_000 });
    // 开对了没有？开错面板的话后面全白搭
    const task = await page.evaluate(() => window.__typing3dUi?.task?.() ?? null);
    if (task?.panelId !== panel.id) {
        throw new Error(`面板开错了：想开 ${panel.id}（${panel.kind}），实际 ${JSON.stringify(task)}`);
    }
}

/**
 * 清空一间房：所有线索碑敲完，再去解密台按时间顺序拼一遍。
 *
 * 新版流程是「探索 → 归档线索 → 解密 → 开门」，不是答对一题就开门。
 */
async function clearRoom(page) {
    const pinyinMode = await page.evaluate(
        () => window.__typing3dUi?.inputMode?.() === "pinyin",
    );
    const clues = await page.evaluate(() => window.__typing3dUi?.clues?.() ?? []);
    const cluePanels = await page.evaluate(() => window.__typing3d?.cluePanels?.() ?? []);
    for (let index = 0; index < cluePanels.length; index += 1) {
        await openPanel(page, cluePanels[index]);
        const clue = clues[index];
        if (!clue) return { ok: false, reason: `第 ${index + 1} 条线索读不到` };
        await typeAnswer(page, pinyinMode ? clue.pinyin : clue.text);
        // 答对了这条线索才会归档，打字框随后自己关掉。
        // 等阶段回到 playing 再走，比睡固定时间稳。
        try {
            await waitPhase(page, "playing", 10_000);
        } catch {
            const archived = await page.evaluate(
                () => window.__typing3dUi?.mission?.()?.archived?.length ?? 0,
            );
            return { ok: false, reason: `第 ${index + 1} 条线索没敲对（已归档 ${archived} 条）` };
        }
    }
    const decrypt = await page.evaluate(() => window.__typing3d?.decryptPanel?.() ?? null);
    if (!decrypt) return { ok: false, reason: "读不到解密台" };
    await openPanel(page, decrypt);
    for (const clue of clues) {
        const before = await page.evaluate(
            () => window.__typing3dUi?.mission?.()?.decryptDone ?? 0,
        );
        await typeAnswer(page, pinyinMode ? clue.pinyin : clue.text);
        // 解密台要按时间正序接，接对一条进度才会 +1
        try {
            await page.waitForFunction(
                (n) => (window.__typing3dUi?.mission?.()?.decryptDone ?? 0) > n,
                before,
                { timeout: 10_000 },
            );
        } catch {
            return { ok: false, reason: `解密台接错了「${clue.text}」` };
        }
    }
    // 解密完会弹剧情卡片，不关掉就没法走
    await page
        .waitForSelector('[data-testid="typing-3d-story-continue"]', { timeout: 15_000 })
        .catch(() => undefined);
    if (await page.locator('[data-testid="typing-3d-story-continue"]').count()) {
        await page.click('[data-testid="typing-3d-story-continue"]');
        await page.waitForTimeout(400);
    }
    // 解密完成后打字框会自己收起来，阶段回到 playing 才能穿门
    await waitPhase(page, "playing", 10_000);
    return { ok: true };
}

/** 穿过门进入下一关（直接挪到门口外侧，触发换关判定）。 */
async function passDoor(page) {
    const door = await page.evaluate(() => window.__typing3d?.door?.() ?? null);
    if (!door) return { ok: false, reason: "读不到门的位置" };
    const before = (await page.locator('[data-testid="typing-3d-level"]').textContent()) ?? "";
    // 打字弹层还开着的时候阶段不是 playing，引擎会忽略穿门，先等它关掉
    await waitPhase(page, "playing", 10_000).catch(() => undefined);
    await page.evaluate(
        ([x, z]) => window.__typing3d?.teleport?.(x, z + 1.2),
        [door.x, door.z],
    );
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
        const current =
            (await page.locator('[data-testid="typing-3d-level"]').textContent()) ?? "";
        // 最后一关穿门就是结算，关卡号不会再变
        if (await page.locator('[data-testid="typing-3d-finished"]').count()) {
            return { ok: true, finished: true, level: before };
        }
        if (current !== before) return { ok: true, finished: false, level: current };
        await page.waitForTimeout(200);
    }
    const diag = await page.evaluate(() => ({
        player: window.__typing3d?.player?.(),
        door: window.__typing3d?.door?.(),
        doorOpen: window.__typing3d?.doorOpen?.(),
    }));
    return { ok: false, reason: `门没触发换关 ${JSON.stringify(diag)}` };
}

async function main() {
    mkdirSync(OUT, { recursive: true });

    const browser = await chromium.launch({
        executablePath: resolveChromium(),
        args: [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
        ],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message.slice(0, 160)));

    await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await disableDevOverlay(page);
    await page.waitForSelector('[data-testid="typing-3d-start"]:not([disabled])', { timeout: 60_000 });
    await page.click('[data-testid="typing-3d-start"]');
    await passSpawnScreen(page);
    await page.waitForTimeout(2500);

    const started = Date.now();
    let cleared = 0;

    for (let level = 1; level <= TOTAL; level += 1) {
        let room;
        try {
            room = await clearRoom(page);
        } catch (error) {
            room = { ok: false, reason: error instanceof Error ? error.message : String(error) };
        }
        if (!room.ok) {
            check(`第 ${level} 关：清房间`, false, room.reason ?? "");
            break;
        }
        const doorOpen = await page.evaluate(() => window.__typing3d?.doorOpen?.() ?? false);
        if (!doorOpen) {
            check(`第 ${level} 关：解密后门打开`, false);
            break;
        }
        const passed = await passDoor(page);
        if (!passed.ok) {
            check(`第 ${level} 关：穿过门进入下一关`, false, passed.reason ?? "");
            break;
        }
        // 换关不能跳关：第 N 关穿门后应该正好变成第 N+1 关
        const got = Number((passed.level ?? "").match(/第\s*(\d+)/)?.[1] ?? -1);
        if (!passed.finished && got !== level + 1) {
            check(`第 ${level} 关：换关没跳关`, false, `期望第 ${level + 1} 关，实际「${passed.level}」`);
            break;
        }
        cleared += 1;
        process.stdout.write(`\r  已通关 ${cleared}/${TOTAL} 关   `);
    }
    process.stdout.write("\n");

    check(`连过 ${TOTAL} 关`, cleared === TOTAL, `实际 ${cleared} 关`);

    await page
        .waitForSelector('[data-testid="typing-3d-finished"]', { timeout: 15_000 })
        .catch(() => undefined);
    const finished = await page.locator('[data-testid="typing-3d-finished"]').count();
    check("出现结算页", finished > 0);
    await page.screenshot({ path: path.join(OUT, "16-fullrun-result.png") });

    // 本地历史：打字训练中心的游戏卡片靠它显示最好成绩
    const history = await page.evaluate(() => {
        try {
            const raw = window.localStorage.getItem("lexiang.typing.history");
            const list = raw ? JSON.parse(raw) : [];
            return Array.isArray(list) ? list : [];
        } catch {
            return [];
        }
    });
    const mine = history.filter((item) => item && item.source === "typing-3d");
    check("本地历史写入 3D 成绩", mine.length > 0, mine.length ? `CPM ${mine[mine.length - 1].speed}` : "没有记录");

    // 服务端记录：换台设备也看得见
    const rankings = await page.evaluate(async () => {
        const response = await fetch("/api/typing/rankings?mode=3d-typing&limit=10");
        return response.ok ? response.json() : null;
    });
    const rows = Array.isArray(rankings?.rankings) ? rankings.rankings : [];
    check("服务端记录了 3D 成绩", rows.length > 0, rows.length ? `榜首 ${rows[0].username} ${rows[0].speed} CPM` : "没有记录");

    check("全程没有页面报错", errors.length === 0, errors.slice(0, 2).join(" | "));

    const overlaySeen = await page
        .evaluate(() => Boolean(window.__qaOverlaySeen))
        .catch(() => false);
    if (overlaySeen) {
        console.log("  注意：期间 Next 开发浮层出现过（环境里有临时编译错误），已忽略，不影响判定");
    }

    await browser.close();

    const minutes = ((Date.now() - started) / 60000).toFixed(1);
    console.log(`\n用时 ${minutes} 分钟，截图目录：${OUT}`);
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
