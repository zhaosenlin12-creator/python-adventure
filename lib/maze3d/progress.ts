/**
 * 3D 迷宫的「学习档案」。
 *
 * 迷宫不只是闯关：撞一次陷阱门就要答一道 Python 题。
 * 这里把成绩和答题记录存在浏览器本地，跨局保留，
 * 让结算页能说出「这一趟练到了什么、还有哪些知识点没过关」。
 *
 * 和 3D 打字的 mastery 是同一套思路，但题库不同，所以单独一份。
 */

import type { Difficulty } from './level';

export const MAZE_PROGRESS_KEY = 'lexiang.maze.progress';

/** 一个知识点的练习记录。 */
export interface MazeMasteryRecord {
    /** 知识点 id（同时也是题 id） */
    id: string;
    attempts: number;
    correct: number;
    /** 当前连续答对次数 */
    streak: number;
    updatedAt: number;
}

/** 某个难度的最佳成绩。 */
export interface MazeBestRecord {
    stars: number;
    steps: number;
    seconds: number;
    coins: number;
}

/** 一次通关记录。 */
export interface MazeRunRecord {
    difficulty: Difficulty;
    stars: number;
    coins: number;
    steps: number;
    seconds: number;
    quizAsked: number;
    quizCorrect: number;
    at: number;
    /** 经典图还是每日一图 */
    mode?: 'classic' | 'daily';
    /** 每日一图用到的日期键（YYYY-MM-DD） */
    dailyKey?: string;
}

export interface MazeProgress {
    best: Partial<Record<Difficulty, MazeBestRecord>>;
    mastery: Record<string, MazeMasteryRecord>;
    /** 待复习的知识点 id */
    review: string[];
    runs: number;
    totalStars: number;
    /** 最近几局的摘要，用于结算页回顾 */
    history: MazeRunRecord[];
    /** 每日一图通关记录：日期键 → 当天通关次数 */
    dailyClear: Record<string, number>;
}

/** 掌握度档位。 */
export type MazeMasteryTier = 'new' | 'weak' | 'fair' | 'solid' | 'mastered';

export const MAZE_TIER_LABEL: Record<MazeMasteryTier, string> = {
    new: '未练',
    weak: '生疏',
    fair: '入门',
    solid: '熟练',
    mastered: '精通',
};

export const MAZE_TIER_RANK: Record<MazeMasteryTier, number> = {
    weak: 0,
    fair: 1,
    new: 2,
    solid: 3,
    mastered: 4,
};

function resolveStorage(storage?: Storage | null): Storage | null {
    if (storage !== undefined) return storage;
    try {
        return typeof window === 'undefined' ? null : window.localStorage;
    } catch {
        return null;
    }
}

export function emptyMazeProgress(): MazeProgress {
    return {
        best: {},
        mastery: {},
        review: [],
        runs: 0,
        totalStars: 0,
        history: [],
        dailyClear: {},
    };
}

/** 读取学习档案；存档损坏时退回空档案，不影响游戏。 */
export function loadMazeProgress(storage?: Storage | null): MazeProgress {
    const raw = resolveStorage(storage)?.getItem(MAZE_PROGRESS_KEY);
    if (!raw) return emptyMazeProgress();
    try {
        const parsed = JSON.parse(raw) as Partial<MazeProgress>;
        return {
            ...emptyMazeProgress(),
            ...parsed,
            best: parsed.best ?? {},
            mastery: parsed.mastery ?? {},
            review: Array.isArray(parsed.review) ? parsed.review : [],
            history: Array.isArray(parsed.history) ? parsed.history : [],
            dailyClear: parsed.dailyClear ?? {},
        };
    } catch {
        return emptyMazeProgress();
    }
}

export function saveMazeProgress(progress: MazeProgress, storage?: Storage | null): void {
    try {
        resolveStorage(storage)?.setItem(MAZE_PROGRESS_KEY, JSON.stringify(progress));
    } catch {
        // 忽略存储失败（隐私模式 / 配额满）
    }
}

/** 记录一次作答；答错就进复习清单，答对就从复习清单里移除。 */
export function recordMazeAnswer(
    progress: MazeProgress,
    questionId: string,
    correct: boolean,
    now: number = Date.now(),
): MazeProgress {
    const previous = progress.mastery[questionId];
    const record: MazeMasteryRecord = {
        id: questionId,
        attempts: (previous?.attempts ?? 0) + 1,
        correct: (previous?.correct ?? 0) + (correct ? 1 : 0),
        streak: correct ? (previous?.streak ?? 0) + 1 : 0,
        updatedAt: now,
    };
    const review = new Set(progress.review);
    if (correct) review.delete(questionId);
    else review.add(questionId);
    return { ...progress, mastery: { ...progress.mastery, [questionId]: record }, review: [...review] };
}

/**
 * 标记为「需要复习」。
 *
 * 答错会进复习清单；答对但中途犹豫错过（先选错再改对）同样值得复习，
 * 这类知识点往往才是真正卡住的地方。
 */
export function markMazeReview(progress: MazeProgress, questionId: string): MazeProgress {
    if (progress.review.includes(questionId)) return progress;
    return { ...progress, review: [...progress.review, questionId] };
}

/** 记录一次通关，并把成绩并进最佳记录。 */
export function recordMazeRun(progress: MazeProgress, run: MazeRunRecord): MazeProgress {
    const previous = progress.best[run.difficulty];
    const better =
        !previous ||
        run.stars > previous.stars ||
        (run.stars === previous.stars && run.steps < previous.steps);
    const best = better
        ? {
              ...progress.best,
              [run.difficulty]: {
                  stars: run.stars,
                  steps: run.steps,
                  seconds: run.seconds,
                  coins: run.coins,
              },
          }
        : progress.best;
    return {
        ...progress,
        best,
        runs: progress.runs + 1,
        totalStars: progress.totalStars + run.stars,
        history: [run, ...progress.history].slice(0, 10),
        dailyClear:
            run.mode === 'daily' && run.dailyKey
                ? { ...progress.dailyClear, [run.dailyKey]: (progress.dailyClear[run.dailyKey] ?? 0) + 1 }
                : progress.dailyClear,
    };
}

/** 掌握度档位：练得少或正确率低的算薄弱。 */
export function mazeMasteryTier(record: MazeMasteryRecord | undefined): MazeMasteryTier {
    if (!record || record.attempts === 0) return 'new';
    const rate = record.correct / record.attempts;
    if (record.attempts >= 4 && rate >= 0.9 && record.streak >= 3) return 'mastered';
    if (record.attempts >= 3 && rate >= 0.75) return 'solid';
    if (record.attempts >= 2 && rate >= 0.5) return 'fair';
    return 'weak';
}

/** 结算页要展示的知识点行。 */
export interface MazeMasteryRow {
    id: string;
    title: string;
    tier: MazeMasteryTier;
    attempts: number;
    correct: number;
}

export function mazeMasteryRows(
    progress: MazeProgress,
    titleOf: (id: string) => string,
): MazeMasteryRow[] {
    return Object.values(progress.mastery)
        .map((record) => ({
            id: record.id,
            title: titleOf(record.id),
            tier: mazeMasteryTier(record),
            attempts: record.attempts,
            correct: record.correct,
        }))
        .sort((a, b) => MAZE_TIER_RANK[a.tier] - MAZE_TIER_RANK[b.tier] || b.attempts - a.attempts);
}

/** 通关奖励：星级 + 金币 + 答题正确率，一起折算成站内 XP 和金币。 */
export function mazeRewards(run: Omit<MazeRunRecord, 'at'>): { xp: number; coins: number } {
    const accuracy = run.quizAsked > 0 ? run.quizCorrect / run.quizAsked : 1;
    const xp = Math.round(run.stars * 20 + run.coins * 5 + run.quizCorrect * 10 + accuracy * 15);
    const coins = Math.round(run.stars * 10 + run.coins * 3 + run.quizCorrect * 2);
    return { xp: Math.max(5, xp), coins: Math.max(3, coins) };
}
