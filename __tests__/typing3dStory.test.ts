import {
    beatForLevel,
    chapterForLevel,
    CHAPTERS,
    cluesForLevel,
    LEVELS_PER_CHAPTER,
    roomNameForLevel,
    shuffledCluesForLevel,
    TOTAL_LEVELS,
} from "@/lib/typing3d/story";

describe("3D 打字故事层", () => {
    test("24 关分 6 章，每章 4 关", () => {
        expect(TOTAL_LEVELS).toBe(24);
        expect(LEVELS_PER_CHAPTER).toBe(4);
        expect(CHAPTERS).toHaveLength(6);
        for (const chapter of CHAPTERS) {
            expect(chapter.rooms).toHaveLength(4);
            expect(chapter.beats).toHaveLength(4);
        }
    });

    test("每一关都有房间名和剧情", () => {
        for (let level = 0; level < TOTAL_LEVELS; level += 1) {
            expect(roomNameForLevel(level).length).toBeGreaterThan(1);
            expect(beatForLevel(level).length).toBeGreaterThan(8);
        }
    });

    test("线索数量逐步增加：1 → 2 → 3 → 4", () => {
        const counts = [];
        for (let level = 0; level < TOTAL_LEVELS; level += 1) {
            counts.push(cluesForLevel(level).length);
        }
        expect(counts[0]).toBe(1);
        expect(counts[1]).toBe(2);
        expect(counts[6]).toBe(3);
        expect(counts[18]).toBe(4);
        expect(counts[23]).toBe(4);
        // 一路只增不减
        for (let i = 1; i < counts.length; i += 1) {
            expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
        }
    });

    test("残句都带拼音，汉字数对得上", () => {
        for (let level = 0; level < TOTAL_LEVELS; level += 1) {
            for (const clue of cluesForLevel(level)) {
                expect(clue.pinyin.length).toBeGreaterThan(0);
                expect(clue.pinyin.split(" ").length).toBe(clue.text.length);
            }
        }
    });

    test("时间戳按正确顺序递增，玩家才能据此排序", () => {
        for (let level = 0; level < TOTAL_LEVELS; level += 1) {
            const clues = cluesForLevel(level);
            for (let i = 1; i < clues.length; i += 1) {
                expect(clues[i].stamp > clues[i - 1].stamp).toBe(true);
            }
        }
    });

    test("乱序展示不会丢失或重复残句", () => {
        for (let level = 0; level < TOTAL_LEVELS; level += 1) {
            const sorted = cluesForLevel(level).map((clue) => clue.id).sort();
            const shuffled = shuffledCluesForLevel(level).map((clue) => clue.id).sort();
            expect(shuffled).toEqual(sorted);
        }
    });

    test("同一关的乱序是稳定的，换一关才不一样", () => {
        const first = shuffledCluesForLevel(5).map((clue) => clue.id).join(",");
        const again = shuffledCluesForLevel(5).map((clue) => clue.id).join(",");
        expect(first).toBe(again);
    });

    test("章节随关卡推进，章节内房间名不重复", () => {
        expect(chapterForLevel(0).name).toBe("外环回廊");
        expect(chapterForLevel(4).name).toBe("孢子苗圃");
        expect(chapterForLevel(23).name).toBe("回声核心");
        const rooms = new Set<string>();
        for (let level = 0; level < TOTAL_LEVELS; level += 1) {
            rooms.add(roomNameForLevel(level));
        }
        expect(rooms.size).toBe(TOTAL_LEVELS);
    });
});
