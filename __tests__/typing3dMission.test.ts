import {
    allArchived,
    archiveClue,
    checkDecryptStep,
    clueCountFor,
    clueTarget,
    createMission,
    decryptComplete,
    isArchived,
    missionObjective,
    missionPhase,
    nextDecryptTarget,
    shuffledOf,
} from "@/lib/typing3d/mission";

describe("3D 打字 · 档案室任务", () => {
    test("线索数量从 1 递增到 4", () => {
        expect(clueCountFor(0)).toBe(1);
        expect(clueCountFor(1)).toBe(2);
        expect(clueCountFor(6)).toBe(3);
        expect(clueCountFor(18)).toBe(4);
        expect(clueCountFor(23)).toBe(4);
    });

    test("线索数量整体单调不减（只增不减难度）", () => {
        let previous = 0;
        for (let level = 0; level < 24; level += 1) {
            const count = clueCountFor(level);
            expect(count).toBeGreaterThanOrEqual(previous);
            previous = count;
        }
    });

    test("归档线索会记进任务状态", () => {
        let mission = createMission(2);
        expect(isArchived(mission, 0)).toBe(false);
        mission = archiveClue(mission, 0);
        expect(isArchived(mission, 0)).toBe(true);
        expect(mission.archived).toEqual([0]);
        // 重复归档不会重复计数
        mission = archiveClue(mission, 0);
        expect(mission.archived).toEqual([0]);
    });

    test("线索没齐的时候阶段是探索", () => {
        const mission = createMission(3);
        expect(missionPhase(mission)).toBe("explore");
        expect(allArchived(mission)).toBe(false);
    });

    test("线索齐了阶段变成解密", () => {
        let mission = createMission(1);
        mission = archiveClue(mission, 0);
        mission = archiveClue(mission, 1);
        expect(allArchived(mission)).toBe(true);
        expect(missionPhase(mission)).toBe("decrypt");
    });

    test("解密必须按时间正序来", () => {
        const mission = createMission(1);
        const clues = shuffledOf(1);
        // 乱序里的第一条不一定是时间上第一条
        const first = nextDecryptTarget(mission);
        expect(first).toBeTruthy();
        const wrongIndex = clues.findIndex((clue) => clue.id !== first!.id);
        if (wrongIndex >= 0) {
            const wrong = clues[wrongIndex];
            const result = checkDecryptStep(mission, wrong.text, "hanzi");
            expect(result.ok).toBe(false);
            expect(result.state.decryptDone).toBe(0);
        }
    });

    test("按正序敲就能一条条拼好", () => {
        let mission = createMission(18);
        for (let index = 0; index < 4; index += 1) {
            const target = nextDecryptTarget(mission);
            expect(target).toBeTruthy();
            const result = checkDecryptStep(mission, target!.text, "hanzi");
            expect(result.ok).toBe(true);
            mission = result.state;
        }
        expect(decryptComplete(mission)).toBe(true);
        expect(missionPhase(mission)).toBe("story");
    });

    test("拼音模式下也能拼完", () => {
        let mission = createMission(1);
        for (let index = 0; index < 2; index += 1) {
            const target = nextDecryptTarget(mission);
            const result = checkDecryptStep(mission, target!.pinyin, "pinyin");
            expect(result.ok).toBe(true);
            mission = result.state;
        }
        expect(decryptComplete(mission)).toBe(true);
    });

    test("线索残句带拼音，中文模式给汉字", () => {
        const target = clueTarget(0, 0, "pinyin");
        expect(target.text.length).toBeGreaterThan(0);
        expect(target.pinyin).toBeTruthy();
        const hanzi = clueTarget(0, 0, "hanzi");
        expect(hanzi.text).toBe(target.text);
    });

    test("任务目标会跟着进度变", () => {
        const mission = createMission(1);
        expect(missionObjective(mission).text).toContain("线索碑");
        const done = archiveClue(archiveClue(mission, 0), 1);
        expect(missionObjective(done).text).toContain("解密台");
    });

    test("解密台显示的顺序和真实顺序不一样", () => {
        const shuffled = shuffledOf(18);
        expect(shuffled).toHaveLength(4);
        const stamps = shuffled.map((clue) => clue.stamp);
        const sorted = [...stamps].sort();
        expect(stamps).not.toEqual(sorted);
    });
});
