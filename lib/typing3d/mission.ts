/**
 * 「档案室」任务模型：把探索、线索归档、线索拼接这三件事写成纯函数。
 *
 * 一间房 = 一个任务：
 *   1. 探索房间，找到散布的线索碑（数量随关卡递增：1 → 2 → 3 → 4）；
 *   2. 每块线索碑上有一段残句，敲出来就归档到中央档案柱；
 *   3. 线索齐了，中央解密台亮起，按时间戳顺序把残句拼起来；
 *   4. 解密成功，剧情推进，出口门开启。
 *
 * 训练碑（每日题库的练习题）是可选支线，做了给分给星，不影响通关。
 *
 * 这里的逻辑不碰 React、不碰 three.js，方便单测。
 */

import { normalizePinyin, normalizeTyped } from "./bank";
import { cluesForLevel, shuffledCluesForLevel, type ClueFragment } from "./story";
import type { Typing3DInputMode } from "./types";

/** 任务当前阶段。 */
export type MissionPhase = "explore" | "decrypt" | "story" | "cleared";

/** 一间房的任务状态。 */
export interface MissionState {
    /** 当前关卡序号。 */
    level: number;
    /** 已经归档的线索编号（clueIndex，升序）。 */
    archived: number[];
    /** 解密台已经按正确顺序排好的线索条数。 */
    decryptDone: number;
    /** 训练碑有没有练过。 */
    trained: boolean;
    /** 剧情提示有没有放完。 */
    storySeen: boolean;
}

export function createMission(level: number): MissionState {
    return { level, archived: [], decryptDone: 0, trained: false, storySeen: false };
}

/** 这一关有几条线索。 */
export function clueCountFor(level: number): number {
    return cluesForLevel(level).length;
}

/** 按时间正序的线索。 */
export function cluesOf(level: number): ClueFragment[] {
    return cluesForLevel(level);
}

/** 打乱了顺序的线索（解密台面板上显示的就是它）。 */
export function shuffledOf(level: number): ClueFragment[] {
    return shuffledCluesForLevel(level);
}

/** 某条线索该敲什么：中文模式敲汉字，拼音模式敲拼音。 */
export function clueTarget(
    level: number,
    clueIndex: number,
    mode: Typing3DInputMode,
): { text: string; pinyin?: string } {
    const clue = cluesForLevel(level)[clueIndex];
    if (!clue) return { text: "" };
    return { text: clue.text, pinyin: clue.pinyin };
}

/** 这条线索是不是已经归档了。 */
export function isArchived(state: MissionState, clueIndex: number): boolean {
    return state.archived.includes(clueIndex);
}

/** 归档一条线索。 */
export function archiveClue(state: MissionState, clueIndex: number): MissionState {
    if (isArchived(state, clueIndex)) return state;
    return { ...state, archived: [...state.archived, clueIndex].sort((a, b) => a - b) };
}

/** 线索是不是都齐了。 */
export function allArchived(state: MissionState): boolean {
    return state.archived.length >= clueCountFor(state.level);
}

/**
 * 解密台的下一条该敲哪句：按时间正序。
 */
export function nextDecryptTarget(state: MissionState): ClueFragment | null {
    const clues = cluesForLevel(state.level);
    return clues[state.decryptDone] ?? null;
}

/**
 * 提交一次解密输入。
 *
 * 只有敲中「时间正序里的下一条」才算过；敲错会提示时间戳对不上，
 * 但不没收进度 —— 让玩家自己想起来，而不是罚他重头再来。
 */
export function checkDecryptStep(
    state: MissionState,
    typed: string,
    mode: Typing3DInputMode,
): { ok: boolean; state: MissionState; message: string } {
    const target = nextDecryptTarget(state);
    if (!target) {
        return { ok: false, state, message: "没有待拼接的线索了" };
    }
    const expected = mode === "pinyin" ? target.pinyin : target.text;
    const normalize = mode === "pinyin" ? normalizePinyin : normalizeTyped;
    if (normalize(typed) !== normalize(expected)) {
        return {
            ok: false,
            state,
            message: "顺序不对：这条的时间戳不是当前该接的那一条",
        };
    }
    return {
        ok: true,
        state: { ...state, decryptDone: state.decryptDone + 1 },
        message: "接上了",
    };
}

/** 线索是不是都拼完了。 */
export function decryptComplete(state: MissionState): boolean {
    return state.decryptDone >= clueCountFor(state.level);
}

/** 任务阶段。 */
export function missionPhase(state: MissionState): MissionPhase {
    if (decryptComplete(state)) return state.storySeen ? "cleared" : "story";
    if (allArchived(state)) return "decrypt";
    return "explore";
}

/** 任务目标：给 HUD 的一行提示 + 一个进度。 */
export function missionObjective(state: MissionState): {
    text: string;
    hint: string;
    done: number;
    total: number;
} {
    const total = clueCountFor(state.level);
    if (decryptComplete(state)) {
        return {
            text: state.storySeen ? "门开了，去下一间房" : "档案解密完成",
            hint: state.storySeen ? "沿走廊往前" : "读取档案记录",
            done: total,
            total,
        };
    }
    if (allArchived(state)) {
        return {
            text: "去中央解密台拼接线索",
            hint: "按时间戳从早到晚敲",
            done: state.decryptDone,
            total,
        };
    }
    return {
        text: "在房间里找到线索碑",
        hint: "走到碑前敲出残句",
        done: state.archived.length,
        total,
    };
}
