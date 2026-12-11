/**
 * 3D 打字的「知识点掌握度」。
 *
 * 游戏本身只会告诉你「这一关答对了没有」，但学习真正需要的是：
 * 同一个知识点反复练了多久、正确率多少、哪些知识点一直卡着。
 *
 * 这里把这些记录存在浏览器本地（localStorage），
 * 跨天、跨局都在，结算页据此给出「薄弱知识点」并允许定向重练。
 */

import type { KnowledgePoint } from "./knowledge";
import { knowledgeFor } from "./knowledge";
import type { Typing3DItem, Typing3DQuestion } from "./types";

/** 掌握度档位。 */
export type MasteryTier = "new" | "weak" | "fair" | "solid" | "mastered";

/** 一个知识点的练习记录。 */
export interface MasteryRecord {
    /** 知识点 id，和 KnowledgePoint.id 一致。 */
    id: string;
    /** 练过几次。 */
    attempts: number;
    /** 对了几次。 */
    correct: number;
    /** 当前连续答对次数。 */
    streak: number;
    /** 最近一次练习的时间戳。 */
    updatedAt: number;
}

/** 全部知识点的记录表，key 是知识点 id。 */
export type MasteryStore = Record<string, MasteryRecord>;

/** localStorage 里的键名。 */
export const MASTERY_KEY = "lexiang.typing.mastery";

/** 档位的中文名。 */
export const MASTERY_TIER_LABEL: Record<MasteryTier, string> = {
    new: "未练",
    weak: "生疏",
    fair: "入门",
    solid: "熟练",
    mastered: "精通",
};

/** 档位的排序权重，越小越需要优先练。 */
export const MASTERY_TIER_RANK: Record<MasteryTier, number> = {
    weak: 0,
    fair: 1,
    new: 2,
    solid: 3,
    mastered: 4,
};

export function emptyMasteryStore(): MasteryStore {
    return {};
}

/** 记录一次作答，返回新的记录表（不修改入参）。 */
export function recordAttempt(
    store: MasteryStore,
    id: string,
    correct: boolean,
    now: number = Date.now(),
): MasteryStore {
    const previous = store[id];
    const base: MasteryRecord = previous
        ? { ...previous }
        : { id, attempts: 0, correct: 0, streak: 0, updatedAt: now };
    base.attempts += 1;
    if (correct) {
        base.correct += 1;
        base.streak += 1;
    } else {
        base.streak = 0;
    }
    base.updatedAt = now;
    return { ...store, [id]: base };
}

/** 正确率，0~1。没练过算 0。 */
export function masteryAccuracy(record: MasteryRecord | undefined): number {
    if (!record || record.attempts <= 0) return 0;
    return record.correct / record.attempts;
}

/** 根据正确率和连击给出档位。 */
export function masteryTier(record: MasteryRecord | undefined): MasteryTier {
    if (!record || record.attempts <= 0) return "new";
    const rate = record.correct / record.attempts;
    if (rate < 0.5) return "weak";
    if (rate < 0.75) return "fair";
    if (rate >= 0.95 && record.streak >= 3) return "mastered";
    return "solid";
}

/** 一行展示：知识点信息 + 练习记录。 */
export interface MasteryRow extends KnowledgePoint {
    record: MasteryRecord;
    tier: MasteryTier;
    accuracy: number;
}

/**
 * 把记录表和知识点列表合成展示用的行。
 *
 * 顺序：最需要练的排前面（生疏 → 入门 → 未练 → 熟练 → 精通），
 * 同档位里正确率低的排前面，这样「最该补的那块」永远在最上面。
 */
export function masteryRows(
    store: MasteryStore,
    points: KnowledgePoint[],
): MasteryRow[] {
    return points
        .map((point) => {
            const record = store[point.id] ?? {
                id: point.id,
                attempts: 0,
                correct: 0,
                streak: 0,
                updatedAt: 0,
            };
            return {
                ...point,
                record,
                tier: masteryTier(record),
                accuracy: masteryAccuracy(record),
            };
        })
        .sort((left, right) => {
            const rank = MASTERY_TIER_RANK[left.tier] - MASTERY_TIER_RANK[right.tier];
            if (rank !== 0) return rank;
            if (left.accuracy !== right.accuracy) return left.accuracy - right.accuracy;
            return right.record.attempts - left.record.attempts;
        });
}

/** 需要定向复习的知识点 id：生疏和入门两档。 */
export function weakKnowledgeIds(store: MasteryStore): string[] {
    return Object.values(store)
        .filter((record) => {
            const tier = masteryTier(record);
            return tier === "weak" || tier === "fair";
        })
        .sort((left, right) => masteryAccuracy(left) - masteryAccuracy(right))
        .map((record) => record.id);
}

/**
 * 从题库里挑出薄弱知识点的题目，做成一次定向练习。
 *
 * 优先给正确率最低的知识点，每个知识点最多 3 题，
 * 保证一轮下来不会一直重复同一种感觉。
 */
export function buildWeakReview(
    items: Typing3DItem[],
    store: MasteryStore,
    maxQuestions: number = 12,
): Typing3DQuestion[] {
    const weakIds = weakKnowledgeIds(store);
    if (!weakIds.length) return [];

    /** 同一知识点最多出几题。 */
    const perPoint = 3;
    const used = new Map<string, number>();
    const picked: Typing3DItem[] = [];

    for (const id of weakIds) {
        if (picked.length >= maxQuestions) break;
        let taken = 0;
        for (const item of items) {
            if (picked.length >= maxQuestions) break;
            if (knowledgeFor(item).id !== id) continue;
            if ((used.get(id) ?? 0) >= perPoint) break;
            used.set(id, (used.get(id) ?? 0) + 1);
            picked.push(item);
            taken += 1;
        }
        void taken;
    }

    return picked.map((item, index) => ({ index, item }));
}

/** 从浏览器里读记录；读不到就返回空表。 */
export function loadMastery(storage?: Storage): MasteryStore {
    const target = storage ?? safeStorage();
    if (!target) return emptyMasteryStore();
    try {
        const raw = target.getItem(MASTERY_KEY);
        if (!raw) return emptyMasteryStore();
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== "object") return emptyMasteryStore();
        const store: MasteryStore = {};
        for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
            const record = value as Partial<MasteryRecord> | null;
            if (!record || typeof record !== "object") continue;
            const attempts = Number(record.attempts);
            if (!Number.isFinite(attempts) || attempts <= 0) continue;
            const correct = Math.min(
                attempts,
                Math.max(0, Number(record.correct) || 0),
            );
            store[id] = {
                id,
                attempts,
                correct,
                streak: Math.max(0, Number(record.streak) || 0),
                updatedAt: Number(record.updatedAt) || 0,
            };
        }
        return store;
    } catch {
        return emptyMasteryStore();
    }
}

/** 写回浏览器；存不下就算了，不该因为存档失败影响游戏。 */
export function saveMastery(store: MasteryStore, storage?: Storage): void {
    const target = storage ?? safeStorage();
    if (!target) return;
    try {
        target.setItem(MASTERY_KEY, JSON.stringify(store));
    } catch {
        /* 隐私模式或者配额满了，忽略 */
    }
}

/** 没有浏览器（比如 SSR）时返回 null。 */
function safeStorage(): Storage | null {
    if (typeof window === "undefined") return null;
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}
