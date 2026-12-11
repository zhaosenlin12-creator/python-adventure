import { hashString } from "@/lib/typing3d/bank";
import { buildLevel, isSpawnClear, LEVEL_THEMES } from "@/lib/typing3d/level";
import type { BoxSpec } from "@/lib/typing3d/types";

function overlaps(x: number, z: number, box: BoxSpec, padding = 0): boolean {
    return (
        Math.abs(x - box.x) <= box.width / 2 + padding && Math.abs(z - box.z) <= box.depth / 2 + padding
    );
}

describe("关卡生成", () => {
    const seed = hashString("typing3d:20261109");

    it("同一关同一种子结果一致", () => {
        const left = buildLevel(3, seed);
        const right = buildLevel(3, seed);
        expect(left).toEqual(right);
    });

    it("出生点是空的", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            expect(isSpawnClear(layout)).toBe(true);
        }
    });

    it("答题面板不会卡在墙里", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            const panel = layout.panels[0];
            for (const box of layout.boxes) {
                expect(overlaps(panel.x, panel.z, box, 0.6)).toBe(false);
            }
        }
    });

    it("门洞前面是空的，玩家走得过去", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            const door = layout.door;
            // 门洞正前方留出通道
            expect(overlaps(door.x, door.z - 2, { x: 0, z: 0, width: 0.1, depth: 0.1, height: 1, kind: "wall" })).toBe(false);
            const blocked = layout.boxes.some(
                (box) =>
                    box.kind !== "wall" &&
                    Math.abs(box.x - door.x) < door.width / 2 + 1.2 &&
                    Math.abs(box.z - (door.z - 2)) < 2.5,
            );
            expect(blocked).toBe(false);
        }
    });

    it("房间随着关卡变大，柱子越来越多", () => {
        const first = buildLevel(0, seed);
        const later = buildLevel(12, seed);
        expect(later.width).toBeGreaterThan(first.width);
        const pillars = (layout: ReturnType<typeof buildLevel>) =>
            layout.boxes.filter((box) => box.kind === "pillar").length;
        expect(pillars(later)).toBeGreaterThan(pillars(first));
    });

    it("配色按章节走：一章一色，章内不变", () => {
        expect(buildLevel(0, seed).theme).toEqual(LEVEL_THEMES[0]);
        // 第 1~4 关同属第一章
        expect(buildLevel(1, seed).theme).toEqual(buildLevel(3, seed).theme);
        // 换章换色
        expect(buildLevel(4, seed).theme).not.toEqual(buildLevel(0, seed).theme);
        expect(buildLevel(20, seed).theme).not.toEqual(buildLevel(16, seed).theme);
    });

    it("玩家和每块线索碑之间的距离都够走一段路", () => {

        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            const clues = layout.panels.filter((panel) => panel.kind === "clue");
            expect(clues.length).toBeGreaterThanOrEqual(1);
            for (const panel of clues) {
                const distance = Math.hypot(panel.x - layout.spawn.x, panel.z - layout.spawn.z);
                expect(distance).toBeGreaterThan(8);
            }
        }
    });

    it("提供可选出生点，且每个都站得住人", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            expect(layout.spawns.length).toBeGreaterThanOrEqual(3);
            layout.spawns.forEach((option, order) => {
                expect(option.id).toBe(order);
                expect(option.name).toBeTruthy();
                expect(Math.abs(option.x)).toBeLessThan(layout.width / 2);
                expect(Math.abs(option.z)).toBeLessThan(layout.depth / 2);
                const blocked = layout.boxes.some((box) => overlaps(option.x, option.z, box, 1));
                expect(blocked).toBe(false);
            });
        }
    });
    it("每关都有一座跑酷塔、三个彩蛋和一块弹跳板", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            expect(layout.platforms.length).toBeGreaterThanOrEqual(5);
            expect(layout.eggs.length).toBeGreaterThanOrEqual(3);
            expect(layout.eggs.filter((egg) => egg.kind === "altar")).toHaveLength(1);
            expect(layout.boxes.filter((box) => box.kind === "bounce")).toHaveLength(1);
        }
    });

    it("每关都有线索碑、训练碑和解密台", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            const clues = layout.panels.filter((panel) => panel.kind === "clue");
            const trains = layout.panels.filter((panel) => panel.kind === "train");
            const decrypts = layout.panels.filter((panel) => panel.kind === "decrypt");
            expect(trains).toHaveLength(1);
            expect(decrypts).toHaveLength(1);
            expect(clues.length).toBeGreaterThanOrEqual(1);
            // 编号不能重复，线索的序号要连续
            const ids = layout.panels.map((panel) => panel.id);
            expect(new Set(ids).size).toBe(ids.length);
            expect(clues.map((panel) => panel.clueIndex)).toEqual(
                clues.map((_, order) => order),
            );
        }
    });

    it("线索碑互相离得够开，不会全挤在一起", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            const clues = layout.panels.filter((panel) => panel.kind === "clue");
            for (let a = 0; a < clues.length; a += 1) {
                for (let b = a + 1; b < clues.length; b += 1) {
                    const gap = Math.hypot(clues[a].x - clues[b].x, clues[a].z - clues[b].z);
                    expect(gap).toBeGreaterThan(6);
                }
            }
        }
    });

    it("房间有家具，而且不挡着门口和出生点", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            expect(layout.props.length).toBeGreaterThan(4);
            for (const prop of layout.props) {
                expect(Math.abs(prop.x)).toBeLessThan(layout.width / 2 + 1);
                expect(Math.abs(prop.z)).toBeLessThan(layout.depth / 2 + 1);
                expect(
                    Math.hypot(prop.x - layout.door.x, prop.z - layout.door.z),
                ).toBeGreaterThan(4);
            }
        }
    });

    it("档案柱在房间中间附近，解密台挨着它", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            const decrypt = layout.panels.find((panel) => panel.kind === "decrypt");
            expect(decrypt).toBeTruthy();
            const gap = Math.hypot(
                (decrypt as { x: number }).x - layout.archive.x,
                (decrypt as { z: number }).z - layout.archive.z,
            );
            expect(gap).toBeLessThan(6);
            expect(Math.abs(layout.archive.x)).toBeLessThan(layout.width / 2);
            expect(Math.abs(layout.archive.z)).toBeLessThan(layout.depth / 2);
        }
    });

    it("房间名跟着故事走", () => {
        expect(buildLevel(0, seed).roomName).toBe("潮汐闸口");
        expect(buildLevel(23, seed).roomName).toBe("核心");
    });

    it("跑酷塔是一级一级升上去的，每级都跳得上去", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            const heights = layout.platforms
                .map((box) => box.baseY ?? 0)
                .sort((left, right) => left - right);
            for (let step = 1; step < heights.length; step += 1) {
                // 一次跳跃最高 2.1 米，台阶之间不能差太多
                expect(heights[step] - heights[step - 1]).toBeLessThanOrEqual(2);
            }
            expect(heights[heights.length - 1]).toBeGreaterThan(5);
        }
    });

    it("跑酷塔不会压住出生点", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            layout.spawns.forEach((option) => {
                for (const platform of layout.platforms) {
                    expect(overlaps(option.x, option.z, platform, 1)).toBe(false);
                }
            });
        }
    });

    it("彩蛋都在房间里，也不和墙柱子叠在一起", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            for (const egg of layout.eggs) {
                expect(Math.abs(egg.x)).toBeLessThan(layout.width / 2);
                expect(Math.abs(egg.z)).toBeLessThan(layout.depth / 2);
                expect(egg.y).toBeGreaterThan(1);
                for (const box of layout.boxes) {
                    expect(overlaps(egg.x, egg.z, box, 0.4)).toBe(false);
                }
            }
        }
    });

    it("祭坛彩蛋就在塔顶上", () => {
        for (let index = 0; index < 24; index += 1) {
            const layout = buildLevel(index, seed);
            const altar = layout.eggs.find((egg) => egg.kind === "altar");
            expect(altar).toBeTruthy();
            const top = layout.platforms
                .map((box) => (box.baseY ?? 0) + box.height)
                .sort((left, right) => right - left)[0];
            expect(altar?.y).toBeGreaterThan(top);
            expect(altar?.y).toBeLessThan(top + 2);
        }
    });
});
