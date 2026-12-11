"use client";

/**
 * 3D 打字闯关（网页版）。
 *
 * 玩法：走到发光的答题面板前 → 按 E 打开打字框 → 敲对这一关的题 → 门打开 →
 * 穿过门进入下一关。每天的题目固定，闯完当天所有关卡出结算。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
    ArrowLeft,
    BookOpen,
    Check,
    ChevronUp,
    Egg,
    GraduationCap,
    Keyboard,
    Loader2,
    Pause,
    RotateCcw,
    Sparkles,
    Target,
    TriangleAlert,
    User,
    Users,
} from "lucide-react";

import {
    TYPING3D_BANK_URL,
    dateKeyFor,
    hashString,
    isAnswerCorrect,
    normalizePinyin,
    normalizeTyped,
    parseBank,
    selectDailyQuestions,
    targetFor,
} from "@/lib/typing3d/bank";
import { buildLevel } from "@/lib/typing3d/level";
import { eggHint, pickEggText } from "@/lib/typing3d/eggs";
import { knowledgeFor, summarizeKnowledge } from "@/lib/typing3d/knowledge";
import {
    allArchived,
    archiveClue,
    checkDecryptStep,
    clueCountFor,
    clueTarget,
    cluesOf,
    createMission,
    decryptComplete,
    isArchived,
    missionObjective,
    nextDecryptTarget,
    shuffledOf,
    type MissionState,
} from "@/lib/typing3d/mission";
import {
    beatForLevel,
    chapterForLevel,
    roomNameForLevel,
    TOTAL_LEVELS,
} from "@/lib/typing3d/story";
import {
    buildWeakReview,
    emptyMasteryStore,
    loadMastery,
    MASTERY_TIER_LABEL,
    masteryRows,
    masteryTier,
    recordAttempt,
    saveMastery,
    type MasteryStore,
    type MasteryTier,
} from "@/lib/typing3d/mastery";
import type {
    EasterEggSpec,
    PanelContent,
    PanelSpec,
    Typing3DInputMode,
    Typing3DItem,
    Typing3DQuestion,
} from "@/lib/typing3d/types";
import { useAuthStore } from "@/store/authStore";
import { Typing3DEngine, WebGLUnavailableError, type EngineView } from "./engine";

type Phase = "intro" | "spawn" | "playing" | "typing" | "transition" | "paused" | "finished";
type AnswerState = "idle" | "correct" | "wrong";

/** 当前打开的是哪一类面板。 */
type TaskKind = "clue" | "decrypt" | "train";

interface ActiveTask {
    kind: TaskKind;
    /** 面板编号，回传给引擎用来变绿。 */
    panelId: number;
    /** clue 任务：这是第几条线索。 */
    clueIndex?: number;
}

interface RunStats {
    solved: number;
    wrong: number;
    chars: number;
    startedAt: number;
    bestCombo: number;
    combo: number;
    /** 本局得分（连击会加成）。 */
    score: number;
    /** 打错的题，收进错题本。 */
    missed: MissedEntry[];
}

/** 错题本里的一条。 */
interface MissedEntry {
    /** 题面。 */
    text: string;
    /** 正确答案。 */
    answer: string;
    /** 题型。 */
    kind: string;
    /** 对应的知识点标题。 */
    point: string;
}

/** 连击多少关涨一档倍率。 */
const COMBO_STEP = 3;
/** 倍率上限。 */
const COMBO_MAX_MULTIPLIER = 3;

/** 连击倍率：每 COMBO_STEP 连击涨 0.5 倍，封顶 3 倍。 */
function comboMultiplier(combo: number): number {
    return Math.min(
        COMBO_MAX_MULTIPLIER,
        1 + Math.floor(Math.max(0, combo) / COMBO_STEP) * 0.5,
    );
}

const BEST_KEY = "python-island:typing3d:best";

/** 掌握度档位对应的标签配色。 */
const MASTERY_TIER_CLASS: Record<MasteryTier, string> = {
    new: "bg-white/10 text-slate-300",
    weak: "bg-rose-400/20 text-rose-200",
    fair: "bg-amber-400/20 text-amber-200",
    solid: "bg-teal-400/20 text-teal-200",
    mastered: "bg-emerald-400/20 text-emerald-200",
};

const KIND_TEXT: Record<string, string> = {
    zh: "中文",
    en: "英文",
    code: "代码",
    sym: "符号",
};

function emptyStats(): RunStats {
    return {
        solved: 0,
        wrong: 0,
        chars: 0,
        startedAt: Date.now(),
        bestCombo: 0,
        combo: 0,
        score: 0,
        missed: [],
    };
}

function formatTime(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${`${seconds}`.padStart(2, "0")}`;
}

export default function Typing3DGame() {
    const router = useRouter();
    // 从开放世界的「3D 打字闯关」站点进来时，返回键要回岛里，而不是回落地页。
    const [fromIsland, setFromIsland] = useState(false);
    useEffect(() => {
        if (typeof window === "undefined") return;
        setFromIsland(new URLSearchParams(window.location.search).get("from") === "world");
    }, []);
    const backToLobby = useCallback(() => {
        router.push(fromIsland ? "/world" : "/");
    }, [router, fromIsland]);
    const backLabel = fromIsland ? "返回开放世界" : "返回大厅";
    const containerRef = useRef<HTMLDivElement | null>(null);
    const engineRef = useRef<Typing3DEngine | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const keysRef = useRef<Set<string>>(new Set());
    const levelIndexRef = useRef(0);
    const inputModeRef = useRef<Typing3DInputMode>("pinyin");
    const questionsRef = useRef<Typing3DQuestion[]>([]);
    const phaseRef = useRef<Phase>("intro");
    const joystickRef = useRef({ x: 0, y: 0 });
    const knobRef = useRef<HTMLDivElement | null>(null);
    const statsRef = useRef<RunStats>(emptyStats());
    /** 错题对应的原题，重练时直接拿来再打一遍。 */
    const missedQuestionsRef = useRef<Typing3DQuestion[]>([]);
    /** 这一关打错过几次（决定星级）。 */
    const levelWrongRef = useRef(0);
    /** 这一关开始的时间（算「秒过」）。 */
    const levelStartRef = useRef(Date.now());
    const openTypingRef = useRef<() => void>(() => {});
    /** 引擎回调里要打开指定面板，用 ref 转一手。 */
    const openPanelRef = useRef<(panelId: number) => void>(() => {});
    /** 当前打开的任务（键盘和引擎回调都要用）。 */
    const activeTaskRef = useRef<ActiveTask | null>(null);
    /**
     * 提交答案后挂的延时器（关掉打字框用）。
     *
     * 这个定时器必须能撤回：它在主线程忙的时候会迟到，
     * 一旦迟到就会把「后来打开的那个任务」一起关掉——
     * 表现是刚点开解密台，打字框就自己消失了。
     */
    const taskTimerRef = useRef<number | null>(null);
    /** 本关累计打字时长（算星级用）。 */
    const typingStartRef = useRef(Date.now());
    /** 掌握度记录的最新值（写盘和取弱项都要用）。 */
    const masteryRef = useRef<MasteryStore>(emptyMasteryStore());
    /** 这一局里已经记过一次失败的题（同一题反复按回车只记一次）。 */
    const wrongRecordedRef = useRef<Set<string>>(new Set());
    /** 任务状态最新的值（引擎回调里要用）。 */
    const missionRef = useRef<MissionState>(createMission(0));

    const [phase, setPhase] = useState<Phase>("intro");
    const [loadError, setLoadError] = useState<string | null>(null);
    const [questions, setQuestions] = useState<Typing3DQuestion[]>([]);
    const [engineReady, setEngineReady] = useState(false);
    const [levelIndex, setLevelIndex] = useState(0);
    /**
     * 本局一共有多少关。
     *
     * 正常闯关是 24 间房；「重练错题 / 练薄弱点」会把题库换成一小撮，
     * 这时候关数也跟着变短。
     */
    const [levelTotal, setLevelTotal] = useState(TOTAL_LEVELS);
    /** 正常闯关的关数（每天固定的题库长度）。 */
    const [dailyTotal, setDailyTotal] = useState(TOTAL_LEVELS);
    /**
     * 纯练习模式。
     *
     * 「重练错题 / 练薄弱点」时开启：房间照常渲染，但不用去找线索、
     * 不用解密，直接在训练碑上打字，练完一间就开门进下一间。
     */
    const [practiceOnly, setPracticeOnly] = useState(false);
    /** levelTotal 的 ref 版本（引擎回调里要用最新值）。 */
    const levelTotalRef = useRef(levelTotal);
    useEffect(() => {
        levelTotalRef.current = levelTotal;
    }, [levelTotal]);
    /** 引擎起不来（比如浏览器没 WebGL）时的一句话提示。 */
    const [engineError, setEngineError] = useState<string | null>(null);
    const [nearPanel, setNearPanel] = useState(false);
    /** 当前走到的是哪块面板（线索碑 / 训练碑 / 解密台）。 */
    const [nearPanelSpec, setNearPanelSpec] = useState<PanelSpec | null>(null);
    /** 当前打开的任务（打字框里做的是哪件事）。 */
    const [activeTask, setActiveTask] = useState<ActiveTask | null>(null);
    /** 本关任务进度。 */
    const [mission, setMission] = useState<MissionState>(createMission(0));

    /**
     * 任务状态是「由关卡推导出来的」，关卡一换就得立刻换。
     *
     * 之前是放在 effect 里重置的，慢半拍：穿门换关的那一瞬间，
     * 新关卡的线索碑会被上一关的归档记录当成「已经归档」，
     * 结果门永远打不开。所以改成渲染阶段就对齐，
     * 保证「任务状态」和「当前关卡」永远是同一份。
     */
    if (mission.level !== levelIndex) {
        const fresh = createMission(levelIndex);
        missionRef.current = fresh;
        setMission(fresh);
    }
    /** 解密台：已经接上的线索条数。 */
    const [storyBeat, setStoryBeat] = useState<string | null>(null);
    /** 剧情卡片：显示完就点掉。 */
    const [clueLog, setClueLog] = useState<Array<{ stamp: string; text: string }>>([]);
    /** 线索板是否展开（默认收起，点开才看）。 */
    const [boardOpen, setBoardOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const [answerState, setAnswerState] = useState<AnswerState>("idle");
    const [stats, setStats] = useState<RunStats>(emptyStats);
    const [inputMode, setInputMode] = useState<Typing3DInputMode>("pinyin");
    const [view, setView] = useState<EngineView>("third");
    const [best, setBest] = useState<{ solved: number; accuracy: number } | null>(null);
    const [topScores, setTopScores] = useState<
        Array<{ username: string; speed: number; accuracy: number }>
    >([]);
    const { token, user } = useAuthStore();

    /**
     * 成绩上报。
     *
     * * 本地历史（lexiang.typing.history）：打字训练中心的游戏卡片靠它显示最好成绩
     * * 服务端记录（mode=3d-typing）：换台设备也能看到，用独立 mode 避免和
     *   其它游戏（分数单位不一样）混在一个榜单里
     */
    const submitScore = useCallback(
        async (run: { solved: number; wrong: number; chars: number; seconds: number }) => {
            const accuracy =
                run.solved + run.wrong > 0
                    ? Math.round((run.solved / (run.solved + run.wrong)) * 100)
                    : 100;
            const cpm = run.seconds > 0 ? Math.round((run.chars / run.seconds) * 60) : 0;
            const record = {
                mode: "game",
                source: "typing-3d",
                game_id: "typing-3d",
                title: "3D 打字闯关",
                speed: cpm,
                accuracy,
                chars: run.chars,
                seconds: run.seconds,
                date: new Date().toISOString(),
                username: user?.username,
                user_id: user?.id,
            };

            try {
                const key = "lexiang.typing.history";
                const raw = window.localStorage.getItem(key);
                const list = raw ? JSON.parse(raw) : [];
                const history = Array.isArray(list) ? list : [];
                history.push(record);
                window.localStorage.setItem(key, JSON.stringify(history.slice(-300)));
            } catch {
                /* 本地存不下就算了 */
            }

            try {
                await fetch("/api/typing/scores", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        ...record,
                        mode: "3d-typing",
                        token,
                        user_id: user?.id,
                        username: user?.username,
                    }),
                });
            } catch {
                /* 网络不通就只留本地记录 */
            }
        },
        [token, user],
    );

    // 排行榜（服务端记录，跨设备可见）
    useEffect(() => {
        let cancelled = false;
        fetch("/api/typing/rankings?mode=3d-typing&limit=5")
            .then((response) => (response.ok ? response.json() : null))
            .then((
                payload: {
                    rankings?: Array<{
                        username?: string;
                        speed?: number;
                        accuracy?: number;
                    }>;
                } | null,
            ) => {
                if (cancelled || !Array.isArray(payload?.rankings)) return;
                setTopScores(
                    payload.rankings.slice(0, 5).map((item) => ({
                        username: String(item.username || "学习者"),
                        speed: Number(item.speed || 0),
                        accuracy: Number(item.accuracy || 0),
                    })),
                );
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, []);
    const [elapsed, setElapsed] = useState(0);
    const [selectedSpawn, setSelectedSpawn] = useState<number | null>(null);

    // 彩蛋：空中的问号方块 / 跑酷顶端的祭坛，捡到就送一句文案 + 一个提示
    const [eggToast, setEggToast] = useState<{
        key: string;
        text: string;
        hint: string;
        kind: "cube" | "altar";
    } | null>(null);
    /** 这一局一共捡到几个彩蛋。 */
    const [eggsFound, setEggsFound] = useState(0);
    /** 当前这一关捡到几个。 */
    const [levelEggs, setLevelEggs] = useState(0);
    /** 彩蛋换来的提示，显示在打字窗口里。 */
    const [hint, setHint] = useState("");
    /** 答对时闪一下的连击提示（几秒后自动消失）。 */
    const [comboFlash, setComboFlash] = useState<{
        combo: number;
        multiplier: number;
        gained: number;
    } | null>(null);
    /** 每关的星级（0 ~ 3 星）。 */
    const [levelStars, setLevelStars] = useState<number[]>([]);
    /** 知识点掌握度（跨局、跨天存在浏览器本地）。 */
    const [mastery, setMastery] = useState<MasteryStore>(emptyMasteryStore);
    /** 掌握度读出来了吗？没读出来之前不能往回写，否则会把存档冲掉。 */
    const [masteryLoaded, setMasteryLoaded] = useState(false);
    /** 完整题库，定向复习薄弱知识点时要从里面挑题。 */
    const [bankItems, setBankItems] = useState<Typing3DItem[]>([]);

    phaseRef.current = phase;
    levelIndexRef.current = levelIndex;
    questionsRef.current = questions;
    statsRef.current = stats;
    masteryRef.current = mastery;

    const dateKey = useMemo(() => dateKeyFor(new Date()), []);
    const layout = useMemo(
        () => buildLevel(levelIndex, hashString(`typing3d:${dateKey}`), practiceOnly),
        [levelIndex, dateKey, practiceOnly],
    );
    const currentQuestion = questions[levelIndex] ?? null;
    /** 本关的线索残句（按时间正序）。 */
    const levelClues = useMemo(() => cluesOf(levelIndex), [levelIndex]);
    /** 解密台上打乱顺序的线索。 */
    const levelShuffled = useMemo(() => shuffledOf(levelIndex), [levelIndex]);
    /** 训练碑用的每日题。 */
    const trainQuestion = questions[levelIndex] ?? questions[0] ?? null;
    /** 本关章节与房间名。 */
    const chapter = useMemo(() => chapterForLevel(levelIndex), [levelIndex]);
    const roomName = useMemo(() => roomNameForLevel(levelIndex), [levelIndex]);
    /** 任务目标：给 HUD 的一行提示。 */
    const objective = useMemo(() => {
        if (practiceOnly) {
            return {
                text: "去训练碑完成练习",
                hint: "这一关只练打字",
                done: stats.solved,
                total: levelTotal,
            };
        }
        return missionObjective(mission);
    }, [mission, practiceOnly, stats.solved, levelTotal]);

    /** 当前任务要敲的目标文本（汉字 / 拼音）。 */
    const activeTarget = useMemo(() => {
        if (!activeTask) return "";
        if (activeTask.kind === "clue") {
            const target = clueTarget(levelIndex, activeTask.clueIndex ?? 0, inputMode);
            return (inputMode === "pinyin" ? target.pinyin : target.text) ?? "";
        }
        if (activeTask.kind === "decrypt") {
            const next = nextDecryptTarget(mission);
            if (!next) return "";
            return inputMode === "pinyin" ? next.pinyin : next.text;
        }
        return currentQuestion ? targetFor(currentQuestion, inputMode) : "";
    }, [activeTask, currentQuestion, inputMode, levelIndex, mission]);

    /** 输入的前缀是不是还对得上目标。 */
    const activePrefixOk = useMemo(() => {
        if (!activeTarget) return false;
        const normalize = inputMode === "pinyin" ? normalizePinyin : normalizeTyped;
        return normalize(activeTarget).startsWith(normalize(typed));
    }, [activeTarget, inputMode, typed]);

    /** 还没敲完时，显示剩余多少字。 */
    const activeRemaining = useMemo(() => {
        if (!activeTarget) return "";
        const normalize = inputMode === "pinyin" ? normalizePinyin : normalizeTyped;
        const goal = normalize(activeTarget);
        const now = normalize(typed);
        if (goal.startsWith(now)) return goal.slice(now.length);
        return activeTarget;
    }, [activeTarget, inputMode, typed]);

    /** 每块面板要显示的内容，交给引擎贴到全息屏上。 */
    const panelContents = useMemo(() => {
        const map = new Map<number, PanelContent>();
        for (const panel of layout.panels) {
            if (panel.kind === "clue") {
                const clue = levelClues[panel.clueIndex ?? 0];
                if (!clue) continue;
                map.set(panel.id, {
                    badge: `线索 ${(panel.clueIndex ?? 0) + 1}`,
                    text: clue.text,
                    pinyin: clue.pinyin,
                    subtitle: `记录时间 ${clue.stamp}`,
                    tint: "rgba(126,249,228,0.85)",
                });
            } else if (panel.kind === "decrypt") {
                map.set(panel.id, {
                    badge: "解密台",
                    text: "按记录时间重排线索",
                    rows: levelShuffled.map((clue) => ({ stamp: clue.stamp, text: clue.text })),
                    subtitle: "从最早的一条开始",
                    tint: "rgba(255,215,106,0.9)",
                });
            } else if (trainQuestion) {
                map.set(panel.id, {
                    badge: "训练",
                    text: trainQuestion.item.text,
                    pinyin: trainQuestion.item.pinyin,
                    subtitle: KIND_TEXT[trainQuestion.item.kind] ?? "练习",
                    tint: "rgba(255,179,71,0.85)",
                });
            } else {
                // 题库还没到：先占个位，题库到了再把内容换上去
                map.set(panel.id, {
                    badge: "训练",
                    text: "题库载入中…",
                    subtitle: "可选练习",
                    tint: "rgba(255,179,71,0.85)",
                });
            }
        }
        return map;
    }, [layout.panels, levelClues, levelShuffled, trainQuestion]);
    /** 当前这一关对应的知识点。 */
    const currentPoint = currentQuestion ? knowledgeFor(currentQuestion.item) : null;
    const accuracyNow =
        stats.solved + stats.wrong > 0
            ? Math.round((stats.solved / (stats.solved + stats.wrong)) * 100)
            : 100;
    /** 当天这套题覆盖到的知识点（结算页的「学习卡」）。 */
    const knowledgeSummary = useMemo(
        () => summarizeKnowledge(questions.map((question) => question.item)),
        [questions],
    );
    /** 今天练到的知识点 + 掌握度，最该补的排最前面。 */
    const masterySummary = useMemo(
        () => masteryRows(mastery, knowledgeSummary),
        [knowledgeSummary, mastery],
    );
    /** 跨天累积的薄弱知识点，用来定向复习。 */
    const weakReview = useMemo(
        () => buildWeakReview(bankItems, mastery),
        [bankItems, mastery],
    );
    /** 掌握度总览：练过几个知识点、各档各有多少。 */
    const masteryOverview = useMemo(() => {
        const counts = new Map<MasteryTier, number>();
        let total = 0;
        for (const record of Object.values(mastery)) {
            if (record.attempts <= 0) continue;
            const tier = masteryTier(record);
            counts.set(tier, (counts.get(tier) ?? 0) + 1);
            total += 1;
        }
        const tiers = (Object.keys(MASTERY_TIER_LABEL) as MasteryTier[])
            .map((tier) => ({ tier, count: counts.get(tier) ?? 0 }))
            .filter((entry) => entry.count > 0);
        return { total, tiers };
    }, [mastery]);
    /** 每分钟字符数。 */
    const cpmNow = elapsed > 0 ? Math.round((stats.chars / elapsed) * 60000) : 0;
    /** 本局拿到的总星数。 */
    const totalStars = levelStars.reduce((sum, value) => sum + (value || 0), 0);

    // ---------------------------------------------------------------- 载入题库

    useEffect(() => {
        let cancelled = false;
        fetch(TYPING3D_BANK_URL, { cache: "force-cache" })
            .then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .then((raw: unknown) => {
                if (cancelled) return;
                const items = parseBank(raw);
                if (!items.length) throw new Error("题库是空的");
                setBankItems(items);
                const daily = selectDailyQuestions(items, dateKey);
                setQuestions(daily);
                setDailyTotal(daily.length || TOTAL_LEVELS);
                setLevelTotal(daily.length || TOTAL_LEVELS);
            })
            .catch((error: unknown) => {
                if (cancelled) return;
                setLoadError(error instanceof Error ? error.message : "题库加载失败");
            });
        return () => {
            cancelled = true;
        };
    }, [dateKey]);

    // 读一次本地掌握度，之后每次变化都写回去。
    useEffect(() => {
        const loaded = loadMastery();
        masteryRef.current = loaded;
        setMastery(loaded);
        setMasteryLoaded(true);
    }, []);

    useEffect(() => {
        if (!masteryLoaded) return;
        saveMastery(mastery);
    }, [mastery, masteryLoaded]);

    // ---------------------------------------------------------------- 结算

    const finishRun = useCallback(() => {
        const final = statsRef.current;
        const finalAccuracy =
            final.solved + final.wrong > 0
                ? Math.round((final.solved / (final.solved + final.wrong)) * 100)
                : 100;
        setPhase("finished");
        setElapsed(Date.now() - final.startedAt);
        try {
            const previous = window.localStorage.getItem(BEST_KEY);
            const previousBest = previous
                ? (JSON.parse(previous) as { solved: number; accuracy: number })
                : null;
            if (!previousBest || final.solved > previousBest.solved) {
                const record = { solved: final.solved, accuracy: finalAccuracy };
                window.localStorage.setItem(BEST_KEY, JSON.stringify(record));
                setBest(record);
            }
        } catch {
            /* 存不下就算了 */
        }

        // 成绩上报：本地历史 + 服务端记录
        void submitScore({
            solved: final.solved,
            wrong: final.wrong,
            chars: final.chars,
            seconds: Math.max(1, Math.round((Date.now() - final.startedAt) / 1000)),
        });
    }, [submitScore]);

    // ---------------------------------------------------------------- 创建引擎

    // 开发期给自动化验收用的小钩子（正式构建会被去掉）
    useEffect(() => {
        if (process.env.NODE_ENV === "production") return;
        (window as unknown as { __typing3dUi?: unknown }).__typing3dUi = {
            finish: () => finishRun(),
            stats: () => statsRef.current,
            questions: () => questionsRef.current,
            /** 当前任务状态（验收脚本看线索归档了几条）。 */
            mission: () => missionRef.current,
            /** 本关线索（按时间正序）。 */
            clues: () => cluesOf(levelIndexRef.current),
            /** 本关打乱的线索。 */
            shuffled: () => shuffledOf(levelIndexRef.current),
            /** 当前打开的任务。 */
            task: () => activeTaskRef.current,
            /** 当前中文输入方式：pinyin（打拼音）/ hanzi（打汉字）。 */
            inputMode: () => inputModeRef.current,
            /** 当前阶段：intro / spawn / playing / typing / paused / transition / finished。 */
            phase: () => phaseRef.current,
            /** 跳到指定关卡（验收脚本用）。 */
            gotoLevel: (index: number) => {
                setLevelIndex(Math.max(0, Math.min(levelTotalRef.current - 1, index)));
            },
        };
    }, [finishRun]);

    useEffect(() => {
        if (!containerRef.current) return;

        let engine: Typing3DEngine;
        try {
            engine = new Typing3DEngine(containerRef.current, {
                onNearPanel: (panel) => {
                    setNearPanel(Boolean(panel));
                    setNearPanelSpec(panel);
                },
                onSpawnPick: (index) => setSelectedSpawn(index),
                onPanelClick: (panelId) => openPanelRef.current(panelId),
                onEasterEgg: (egg: EasterEggSpec, kind: "cube" | "altar") => {
                    const level = levelIndexRef.current;
                    const seed = hashString(`typing3d:${dateKeyFor(new Date())}`);
                    const text = pickEggText(seed, level, egg.id, kind);
                    const question = questionsRef.current[level];
                    const hintText = question
                        ? eggHint(targetFor(question, inputModeRef.current), kind)
                        : "";
                    const key = `${level}-${egg.id}`;
                    setEggToast({ key, text, hint: hintText, kind });
                    setHint(hintText);
                    setEggsFound((count) => count + 1);
                    setLevelEggs((count) => count + 1);
                    window.setTimeout(() => {
                        setEggToast((current) => (current?.key === key ? null : current));
                    }, 4600);
                },
                onReachDoor: () => {
                    if (phaseRef.current !== "playing") return;
                    setPhase("transition");
                    window.setTimeout(() => {
                        const next = levelIndexRef.current + 1;
                        if (next >= levelTotalRef.current) {
                            finishRun();
                        } else {
                            setLevelIndex(next);
                            setPhase("playing");
                        }
                    }, 900);
                },
            });
        } catch (error) {
            // 浏览器没 WebGL、显卡驱动有问题：给句人话，别整页白屏
            setEngineError(
                error instanceof WebGLUnavailableError
                    ? "这台设备的浏览器打不开 3D 画面（WebGL）。"
                    : "3D 场景初始化失败，刷新页面重试一下。",
            );
            return;
        }
        engineRef.current = engine;
        setEngineReady(true);

        try {
            const saved = window.localStorage.getItem(BEST_KEY);
            if (saved) setBest(JSON.parse(saved) as { solved: number; accuracy: number });
        } catch {
            /* 本地存储不可用就当没有历史成绩 */
        }

        return () => {
            engine.dispose();
            engineRef.current = null;
            setEngineReady(false);
        };
    }, []);

    // 载入关卡
    useEffect(() => {
        const engine = engineRef.current;
        if (!engine || !engineReady) return;
        engine.loadLevel(layout, trainQuestion?.item ?? currentQuestion?.item, panelContentsRef.current);
        setNearPanel(false);
        setNearPanelSpec(null);
        // 换关时清掉上一关残留的打字状态。
        // 但如果玩家已经在新关卡里开了面板（换关后马上就按了 E），
        // 那就留着——别把刚开的打字框又关掉。
        const active = activeTaskRef.current;
        const openedInThisLevel =
            active !== null && layout.panels.some((panel) => panel.id === active.panelId);
        if (!openedInThisLevel) {
            setTyped("");
            setAnswerState("idle");
            setActiveTask(null);
            activeTaskRef.current = null;
            // 万一换关的时候打字框还开着，关掉它，别把任务留在半截
            if (phaseRef.current === "typing") setPhase("playing");
        }
        setStoryBeat(null);
        setClueLog([]);
        setBoardOpen(false);
        levelWrongRef.current = 0;
        levelStartRef.current = Date.now();
        // 换关卡了：上一个任务的延时器留着也没意义，直接撤掉
        clearTaskTimer();
        setLevelEggs(0);
        setEggToast(null);
        setHint("");
        // 任务状态在渲染阶段就跟着关卡换好了，这里不用再重置一次
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [engineReady, levelIndex, layout]);

    // 任务指引标：把下一个目标标出来，玩家不用满屋找。
    useEffect(() => {
        const engine = engineRef.current;
        if (!engine || !engineReady) return;
        if (phase !== "playing" && phase !== "typing") {
            engine.hideWaypoint();
            return;
        }
        const state = missionRef.current;
        const panels = engine.panels();
        if (practiceOnly) {
            const train = panels.find((panel) => panel.kind === "train");
            if (train) engine.setWaypoint(train.x, train.z, "clue");
            return;
        }
        if (decryptComplete(state)) {
            engine.setWaypoint(layout.door.x, layout.door.z, "door");
            return;
        }
        if (allArchived(state)) {
            const decrypt = panels.find((panel) => panel.kind === "decrypt");
            if (decrypt) engine.setWaypoint(decrypt.x, decrypt.z, "decrypt");
            return;
        }
        // 还差线索：标离玩家最近的那一块
        const here = engine.playerPosition();
        const pending = panels.filter(
            (panel) => panel.kind === "clue" && !state.archived.includes(panel.clueIndex ?? -1),
        );
        let nearest = pending[0];
        let nearestGap = Infinity;
        for (const panel of pending) {
            const gap = Math.hypot(panel.x - here.x, panel.z - here.z);
            if (gap < nearestGap) {
                nearestGap = gap;
                nearest = panel;
            }
        }
        if (nearest) engine.setWaypoint(nearest.x, nearest.z, "clue");
    }, [engineReady, phase, mission, practiceOnly, layout]);

    /** 面板内容放 ref 里：题库晚到时不至于把整个关卡重载一遍。 */
    const panelContentsRef = useRef(panelContents);
    useEffect(() => {
        panelContentsRef.current = panelContents;
    }, [panelContents]);

    /**
     * 题库是异步加载的：晚到的时候要把训练碑补上。
     *
     * 只在还没开始跑的时候重载一次——已经打了一半再重载会把进度清空。
     */
    useEffect(() => {
        if (!engineReady || !trainQuestion) return;
        const engine = engineRef.current;
        if (!engine) return;
        // 只换训练碑的画面，不重建场景
        for (const panel of layout.panels) {
            if (panel.kind !== "train") continue;
            const content = panelContentsRef.current.get(panel.id);
            if (content) engine.updatePanelContent(panel.id, content);
        }
    }, [engineReady, trainQuestion, panelContents, layout]);

    // 出生点选择界面：摆出光环、把镜头拉高；离开这一阶段就把光环收掉
    useEffect(() => {
        const engine = engineRef.current;
        if (!engine || !engineReady) return;
        if (phase === "spawn") {
            engine.showSpawnMarkers(layout.spawns ?? [], selectedSpawn ?? -1);
            engine.setOverview(true);
        } else {
            engine.hideSpawnMarkers();
            engine.setOverview(false);
        }
        // selectedSpawn 变化时只更新高亮，不重建场景（下面单独一个 effect 处理）
    }, [phase, engineReady, layout]);

    // 换了出生点：只更新光环高亮 + 把玩家挪过去
    useEffect(() => {
        if (phase !== "spawn" || selectedSpawn === null) return;
        engineRef.current?.selectSpawn(selectedSpawn);
    }, [phase, selectedSpawn]);

    // 中文题切换拼音模式时，面板上的字跟着换（不用重开一关）
    useEffect(() => {
        engineRef.current?.setPinyinMode(inputMode === "pinyin");
        inputModeRef.current = inputMode;
    }, [inputMode]);

    // ---------------------------------------------------------------- 计时

    // 连击提示闪过就消失，不一直占着画面
    useEffect(() => {
        if (!comboFlash) return;
        const timer = window.setTimeout(() => setComboFlash(null), 1500);
        return () => window.clearTimeout(timer);
    }, [comboFlash]);

    useEffect(() => {
        if (phase !== "playing" && phase !== "typing") return;
        const timer = window.setInterval(() => {
            setElapsed(Date.now() - stats.startedAt);
        }, 500);
        return () => window.clearInterval(timer);
    }, [phase, stats.startedAt]);

    // ---------------------------------------------------------------- 打字

    /**
     * 撤回上一个任务留下的延时器。
     *
     * 答完题之后打字框不是立刻关的，而是过几百毫秒再关（好让玩家看到
     * 「正确」反馈）。这个延时器要是晚到，就会把后来打开的任务一起关掉，
     * 所以换任务、关面板、换关卡的时候都得先把它撤掉。
     */
    const clearTaskTimer = useCallback(() => {
        if (taskTimerRef.current === null) return;
        window.clearTimeout(taskTimerRef.current);
        taskTimerRef.current = null;
    }, []);

    /**
     * 挂一个「过一会儿再收尾」的延时器。
     *
     * 同时做两道保险：换任务时整个撤掉；
     * 万一它还是迟到了，回调里再核对一次当前任务是不是原来那个，
     * 不是就直接放弃——绝不去动别人的任务。
     */
    const scheduleTaskFinish = useCallback(
        (task: ActiveTask, delay: number, finish: () => void) => {
            clearTaskTimer();
            taskTimerRef.current = window.setTimeout(() => {
                taskTimerRef.current = null;
                if (activeTaskRef.current !== task) return;
                finish();
            }, delay);
        },
        [clearTaskTimer],
    );

    /**
     * 打开一块面板。
     *
     * 三种面板干三件事：
     *   - 线索碑：敲出残句，归档到档案柱；
     *   - 解密台：把线索按时间顺序拼起来；
     *   - 训练碑：每日题库的练习题，做了给分给星。
     */
    const openPanel = useCallback((panelId: number) => {
        if (phaseRef.current !== "playing") return;
        const panel = layout.panels.find((item) => item.id === panelId);
        if (!panel) return;

        // 换任务之前先撤回上一个任务的延时器，别让它晚到把新任务关掉
        clearTaskTimer();

        // 纯练习模式只认训练碑
        if (practiceOnly && panel.kind !== "train") {
            setHint("这一关是纯练习，去找训练碑");
            window.setTimeout(() => setHint(""), 1800);
            return;
        }

        // 已经解开的线索碑不再重复开
        if (panel.kind === "clue" && isArchived(missionRef.current, panel.clueIndex ?? 0)) {
            setHint("这条线索已经归档了");
            window.setTimeout(() => setHint(""), 1600);
            return;
        }
        // 线索没齐的时候解密台是锁着的
        if (panel.kind === "decrypt" && !allArchived(missionRef.current)) {
            const need = clueCountFor(missionRef.current.level) - missionRef.current.archived.length;
            setHint(`还差 ${need} 条线索，先去把房间里的线索碑找齐`);
            window.setTimeout(() => setHint(""), 2600);
            return;
        }
        // 训练碑要等题库
        if (panel.kind === "train" && !trainQuestion) {
            setHint("题库还在加载，稍等一下");
            window.setTimeout(() => setHint(""), 1800);
            return;
        }

        const task: ActiveTask = {
            kind: panel.kind,
            panelId: panel.id,
            clueIndex: panel.clueIndex,
        };
        activeTaskRef.current = task;
        setActiveTask(task);
        setPhase("typing");
        setTyped("");
        setAnswerState("idle");
        typingStartRef.current = Date.now();
        if (document.pointerLockElement) document.exitPointerLock();
        window.setTimeout(() => inputRef.current?.focus(), 30);
    }, [layout.panels, practiceOnly, trainQuestion, clearTaskTimer]);

    /** 走到面板前按 E：开当前最近的那块。 */
    const openTyping = useCallback(() => {
        if (phaseRef.current !== "playing") return;
        const panel = nearPanelSpec;
        if (!panel) return;
        openPanel(panel.id);
    }, [nearPanelSpec, openPanel]);

    // 引擎回调里要用到 openPanel，用 ref 转一手，避免为了它重建整个引擎
    useEffect(() => {
        openTypingRef.current = openTyping;
        openPanelRef.current = openPanel;
    }, [openTyping, openPanel]);

    const closeTyping = useCallback(() => {
        clearTaskTimer();
        setPhase("playing");
        setTyped("");
        setAnswerState("idle");
        setActiveTask(null);
        activeTaskRef.current = null;
    }, [clearTaskTimer]);

    /**
     * 记一次知识点作答。
     *
     * 不放在 setState 的回调里算：React 在开发模式下会重复调用更新函数，
     * 那样掌握度会被算两遍。改成用 ref 同步算，结果只记一次。
     */
    const applyMastery = useCallback((id: string, correct: boolean) => {
        const next = recordAttempt(masteryRef.current, id, correct);
        masteryRef.current = next;
        setMastery(next);
    }, []);

    /** 一次答对：加分、涨连击、记掌握度。 */
    const rewardCorrect = useCallback(
        (length: number, knowledgeId?: string) => {
            const nextCombo = statsRef.current.combo + 1;
            const multiplier = comboMultiplier(nextCombo);
            const gained = Math.round((10 + length) * multiplier);
            setStats((previous) => ({
                ...previous,
                solved: previous.solved + 1,
                chars: previous.chars + length,
                combo: nextCombo,
                bestCombo: Math.max(previous.bestCombo, nextCombo),
                score: previous.score + gained,
            }));
            if (knowledgeId) applyMastery(knowledgeId, true);
            setComboFlash({ combo: nextCombo, multiplier, gained });
        },
        [applyMastery],
    );

    /** 一次答错：记错题、连击清零、掌握度扣一次。 */
    const rewardWrong = useCallback(
        (answer: string, kind: string, point: string, knowledgeId?: string, text?: string) => {
            setAnswerState("wrong");
            levelWrongRef.current += 1;
            // 同一题在本局里反复失败只记一次，避免误触回车把掌握度打穿。
            if (text && !wrongRecordedRef.current.has(text)) {
                wrongRecordedRef.current.add(text);
                if (knowledgeId) applyMastery(knowledgeId, false);
            }
            setStats((previous) => ({
                ...previous,
                wrong: previous.wrong + 1,
                combo: 0,
                missed: previous.missed.some((entry) => entry.text === text)
                    ? previous.missed
                    : [
                          ...previous.missed,
                          {
                              text: text ?? answer,
                              answer,
                              kind,
                              point,
                          },
                      ],
            }));
            // 不清空输入框：打错了可以退格改，别让人从头再敲一遍
        },
        [applyMastery],
    );

    const handleSubmit = useCallback(() => {
        if (phaseRef.current !== "typing") return;
        const task = activeTaskRef.current;
        if (!task) return;
        const level = levelIndexRef.current;

        // ---------------------------------------------------------- 线索碑
        if (task.kind === "clue") {
            const clueIndex = task.clueIndex ?? 0;
            const target = clueTarget(level, clueIndex, inputMode);
            const expected = inputMode === "pinyin" ? target.pinyin : target.text;
            const normalize = inputMode === "pinyin" ? normalizePinyin : normalizeTyped;
            if (normalize(typed) !== normalize(expected ?? "")) {
                rewardWrong(expected ?? "", "zh", "线索残句", undefined, expected);
                return;
            }
            // 归档这条线索
            const nextMission = archiveClue(missionRef.current, clueIndex);
            missionRef.current = nextMission;
            setMission(nextMission);
            engineRef.current?.solvePanel(task.panelId);
            engineRef.current?.setArchiveProgress(nextMission.archived.length);
            setClueLog((previous) => {
                const clue = levelClues[clueIndex];
                if (!clue || previous.some((entry) => entry.text === clue.text)) return previous;
                return [...previous, { stamp: clue.stamp, text: clue.text }];
            });
            setAnswerState("correct");
            rewardCorrect(expected?.length ?? 0);
            // 线索齐了就把解密台点亮
            if (allArchived(nextMission)) {
                engineRef.current?.setDecryptReady(true);
            }
            scheduleTaskFinish(task, 700, () => {
                setTyped("");
                setAnswerState("idle");
                setPhase("playing");
                setActiveTask(null);
                activeTaskRef.current = null;
            });
            return;
        }

        // ---------------------------------------------------------- 解密台
        if (task.kind === "decrypt") {
            const result = checkDecryptStep(missionRef.current, typed, inputMode);
            if (!result.ok) {
                rewardWrong(typed, "zh", "线索排序", undefined, `decrypt-${result.message}`);
                setHint(result.message);
                window.setTimeout(() => setHint(""), 2200);
                return;
            }
            missionRef.current = result.state;
            setMission(result.state);
            setAnswerState("correct");
            rewardCorrect(typed.length);
            if (decryptComplete(result.state)) {
                // 全部拼好：解密台变绿、门开、放剧情
                engineRef.current?.solvePanel(task.panelId);
                engineRef.current?.setDecryptReady(false);
                engineRef.current?.openDoor();
                setStoryBeat(beatForLevel(level));
                scheduleTaskFinish(task, 700, () => {
                    setTyped("");
                    setAnswerState("idle");
                    setPhase("playing");
                    setActiveTask(null);
                    activeTaskRef.current = null;
                });
                return;
            }
            scheduleTaskFinish(task, 420, () => {
                setTyped("");
                setAnswerState("idle");
            });
            return;
        }

        // ---------------------------------------------------------- 训练碑
        if (!currentQuestion) return;
        const answer = targetFor(currentQuestion, inputMode);
        if (isAnswerCorrect(typed, currentQuestion, inputMode)) {
            engineRef.current?.solvePanel(task.panelId);
            setAnswerState("correct");
            // 星级：一次没错 + 打得快 = 三星
            const seconds = (Date.now() - typingStartRef.current) / 1000;
            const stars = levelWrongRef.current === 0 ? (seconds <= 20 ? 3 : 2) : 1;
            setLevelStars((previous) => {
                const next = [...previous];
                next[levelIndex] = Math.max(next[levelIndex] ?? 0, stars);
                return next;
            });
            rewardCorrect(answer.length, knowledgeFor(currentQuestion.item).id);
            // 纯练习模式：练完就开门，不用找线索
            if (practiceOnly) {
                engineRef.current?.openDoor();
            }
            scheduleTaskFinish(task, 750, () => {
                setTyped("");
                setAnswerState("idle");
                setPhase("playing");
                setActiveTask(null);
                activeTaskRef.current = null;
            });
        } else {
            const point = knowledgeFor(currentQuestion.item).title;
            rewardWrong(
                answer,
                currentQuestion.item.kind,
                point,
                knowledgeFor(currentQuestion.item).id,
                currentQuestion.item.text,
            );
            if (!missedQuestionsRef.current.some((entry) => entry.item.text === currentQuestion.item.text)) {
                missedQuestionsRef.current.push(currentQuestion);
            }
        }
    }, [
        currentQuestion,
        inputMode,
        levelClues,
        levelIndex,
        practiceOnly,
        rewardCorrect,
        rewardWrong,
        scheduleTaskFinish,
        typed,
    ]);

    const startRun = useCallback((options?: { practice?: boolean; total?: number }) => {
        const fresh = emptyStats();
        setStats(fresh);
        statsRef.current = fresh;
        missedQuestionsRef.current = [];
        wrongRecordedRef.current = new Set();
        setComboFlash(null);
        setLevelStars([]);
        setElapsed(0);
        setLevelIndex(0);
        setSelectedSpawn(null);
        setPracticeOnly(Boolean(options?.practice));
        if (typeof options?.total === "number" && options.total > 0) {
            setLevelTotal(options.total);
        } else {
            setLevelTotal(dailyTotal);
        }
        setPhase("spawn");
    }, [dailyTotal]);

    /** 选好出生点，确认出发。 */
    const confirmSpawn = useCallback(() => {
        const engine = engineRef.current;
        const options = layout.spawns ?? [];
        const index = selectedSpawn ?? 0;
        const option = options[index] ?? options[0];
        if (engine && option) {
            engine.selectSpawn(index);
            engine.hideSpawnMarkers();
            engine.setOverview(false);
        }
        setPhase("playing");
    }, [layout, selectedSpawn]);

    // ---------------------------------------------------------------- 键盘

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (phaseRef.current === "typing") {
                // Esc 关掉打字框（输入框里的按键要放行，别抢走）
                if (event.key === "Escape") {
                    event.preventDefault();
                    closeTyping();
                }
                return;
            }
            const key = event.key.toLowerCase();
            keysRef.current.add(key);
            if (event.code === "Space" && phaseRef.current === "playing") {
                // 空格跳跃：地面一次，空中还能再蹬一次
                event.preventDefault();
                engineRef.current?.requestJump();
            }
            if (key === "e" && phaseRef.current === "playing" && nearPanel) {
                event.preventDefault();
                openTyping();
            }
            if (key === "v" && phaseRef.current === "playing") {
                setView(engineRef.current?.toggleView() ?? "third");
            }
            if (phaseRef.current === "spawn" && /^[1-9]$/.test(key)) {
                const index = Number(key) - 1;
                if (index < (layout.spawns ?? []).length) {
                    setSelectedSpawn(index);
                    engineRef.current?.selectSpawn(index);
                }
            }
            if (event.key === "Escape" && phaseRef.current === "spawn") {
                setPhase("intro");
            }
            if (event.key === "Escape" && phaseRef.current === "playing") {
                setPhase("paused");
            }
        };
        const handleKeyUp = (event: KeyboardEvent) => {
            keysRef.current.delete(event.key.toLowerCase());
        };
        const handleBlur = () => keysRef.current.clear();

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        window.addEventListener("blur", handleBlur);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
            window.removeEventListener("blur", handleBlur);
        };
    }, [nearPanel, openTyping, layout, closeTyping]);

    // 打字面板开着的时候焦点必须留在输入框上。用户点一下画面、点一下题目文字，
    // 焦点就跑到 body 去了，之后按键全丢，表现为「打不了字」。
    // 这里在捕获阶段把点击拦下来（按钮除外），把焦点抢回输入框。
    useEffect(() => {
        if (phase !== "typing") return;
        const keepFocus = (event: PointerEvent) => {
            const target = event.target as HTMLElement | null;
            if (!target || target.closest("button")) return;
            // 点输入框本身时交给浏览器默认行为，不然手机上软键盘可能弹不出来
            if (target === inputRef.current) return;
            event.preventDefault();
            inputRef.current?.focus();
        };
        window.addEventListener("pointerdown", keepFocus, true);
        return () => window.removeEventListener("pointerdown", keepFocus, true);
    }, [phase]);

    // 把按键状态同步给引擎
    useEffect(() => {
        const timer = window.setInterval(() => {
            const keys = keysRef.current;
            const forward =
                (keys.has("w") || keys.has("arrowup") ? 1 : 0) -
                (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
            const right =
                (keys.has("d") || keys.has("arrowright") ? 1 : 0) -
                (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
            const run = keys.has("shift");
            const joystick = joystickRef.current;
            engineRef.current?.setInput({
                forward: forward + joystick.y,
                right: right + joystick.x,
                run,
            });
        }, 40);
        return () => window.clearInterval(timer);
    }, []);

    // ---------------------------------------------------------------- 界面

    // 触屏判定必须等挂载后再做，否则服务端和客户端渲染结果不一致
    const [isTouch, setIsTouch] = useState(false);
    useEffect(() => {
        const query = window.matchMedia("(pointer: coarse)");
        setIsTouch(query.matches);
        const handleChange = () => setIsTouch(query.matches);
        query.addEventListener("change", handleChange);
        return () => query.removeEventListener("change", handleChange);
    }, []);

    // 手机上软键盘会盖住屏幕下半截，而这个弹层是绝对定位、按布局视口排版的，
    // 键盘一弹起来，底部的「提交」按钮就跑到键盘后面点不到了。
    // visualViewport 报的是「真正看得见的高度」，拿它和布局视口一减就知道键盘占了多高，
    // 然后把弹层顶上来，输入框和提交按钮就都还在拇指够得到的地方。
    const [keyboardInset, setKeyboardInset] = useState(0);
    useEffect(() => {
        if (phase !== "typing") return;
        const viewport = window.visualViewport;
        if (!viewport) return;
        const update = () => {
            const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
            setKeyboardInset(inset);
        };
        update();
        viewport.addEventListener("resize", update);
        viewport.addEventListener("scroll", update);
        return () => {
            viewport.removeEventListener("resize", update);
            viewport.removeEventListener("scroll", update);
        };
    }, [phase]);

    const handleJoystick = (event: React.PointerEvent<HTMLDivElement>) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        let x = (event.clientX - centerX) / (rect.width / 2);
        let y = (event.clientY - centerY) / (rect.height / 2);
        const length = Math.hypot(x, y);
        if (length > 1) {
            x /= length;
            y /= length;
        }
        joystickRef.current = { x, y: -y };
        if (knobRef.current) {
            knobRef.current.style.transform = `translate(${x * 32}px, ${y * 32}px)`;
        }
    };

    return (
        <main className="fixed inset-0 overflow-hidden bg-[#070b1d] text-white">
            <div ref={containerRef} className="absolute inset-0" />

            {/* 暗角：把注意力收到画面中间，也让边上的噪点不那么扎眼 */}
            <div
                aria-hidden
                className="pointer-events-none absolute inset-0 z-10"
                style={{
                    background:
                        "radial-gradient(120% 90% at 50% 45%, rgba(0,0,0,0) 42%, rgba(2,5,18,0.55) 100%)",
                }}
            />

            {/* 引擎起不来时的兜底：告诉玩家怎么修，而不是留一块黑屏 */}
            {engineError && (
                <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#070b1d] p-6">
                    <div className="w-full max-w-md rounded-2xl border border-amber-300/30 bg-[#0c1228]/95 p-7 text-center shadow-2xl">
                        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-200">
                            <TriangleAlert className="h-7 w-7" />
                        </div>
                        <h2 className="mb-2 text-xl font-bold text-amber-100">3D 画面开不起来</h2>
                        <p className="mb-4 text-sm text-slate-300">{engineError}</p>
                        <p className="mb-6 text-xs leading-relaxed text-slate-400">
                            这个游戏需要浏览器的 WebGL（硬件加速）。换用新版 Chrome / Edge，
                            或者在浏览器设置里打开「使用硬件加速」，再刷新页面试试。
                        </p>
                        <button
                            type="button"
                            onClick={backToLobby}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-teal-300/50 bg-teal-500/25 px-5 py-3 text-sm font-semibold text-teal-50 transition hover:bg-teal-400/35"
                        >
                            <ArrowLeft className="h-4 w-4" />
                            {backLabel}
                        </button>
                    </div>
                </div>
            )}

            {/* ---------------------------------------------------------- 顶栏 */}
            <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3 sm:p-4">
                <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-white/10 bg-[#0a0e27]/80 px-3 py-2 backdrop-blur">
                    <button
                        type="button"
                        onClick={backToLobby}
                        className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-sm text-slate-200 transition hover:bg-white/10 hover:text-white"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        返回
                    </button>
                    <span className="hidden text-sm font-semibold text-cyan-200 sm:inline">3D 打字闯关</span>
                    <span data-testid="typing-3d-level" className="whitespace-nowrap rounded-md bg-white/10 px-2 py-0.5 text-xs text-slate-200">
                        第 {Math.min(levelIndex + 1, levelTotal)} / {levelTotal} 关
                    </span>
                    <span
                        data-testid="typing-3d-room"
                        className="hidden whitespace-nowrap text-xs text-teal-200/90 sm:inline"
                        title={`${chapter.name} · ${roomName}`}
                    >
                        {roomName}
                    </span>
                    {(levelStars[levelIndex] ?? 0) > 0 && (
                        <span
                            data-testid="typing-3d-level-stars"
                            className="whitespace-nowrap text-xs text-amber-300"
                            title="这一关的评级"
                        >
                            {"★".repeat(levelStars[levelIndex] ?? 0)}
                            <span className="text-white/20">{"★".repeat(3 - (levelStars[levelIndex] ?? 0))}</span>
                        </span>
                    )}
                </div>

                <div className="pointer-events-auto flex items-center gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-[#0a0e27]/80 px-2.5 py-2 text-[11px] text-slate-200 backdrop-blur sm:px-3 sm:text-xs">
                    <span
                        data-testid="typing-3d-eggs"
                        title={`本关已找到 ${levelEggs} 个彩蛋`}
                        className="flex items-center gap-1 text-amber-200"
                    >
                        <Egg className="h-3.5 w-3.5" />
                        {eggsFound}
                    </span>
                    <span className="text-white/20">|</span>
                    <span className="tabular-nums">{formatTime(elapsed)}</span>
                    <span className="text-white/20">|</span>
                    <span className="hidden lg:inline">正确率 {accuracyNow}%</span>
                    <span className="hidden text-white/20 lg:inline">|</span>
                    <span className="hidden lg:inline">连击 x{stats.combo}</span>
                    <span className="hidden text-white/20 lg:inline">|</span>
                    <span className="tabular-nums text-amber-200">{stats.score} 分</span>
                </div>
            </header>

            {/* ---------------------------------------------------------- 彩蛋弹窗 */}
            {/* 连击提示：答对时闪一下就消失 */}
            {comboFlash && (
                <div
                    data-testid="typing-3d-combo-flash"
                    className="pointer-events-none absolute inset-x-0 top-32 z-30 flex justify-center px-4"
                >
                    <div className="flex items-center gap-2 rounded-full border border-amber-300/50 bg-[#2a1e06]/90 px-4 py-1.5 text-sm font-semibold text-amber-100 shadow-[0_0_28px_rgba(251,191,36,0.28)] backdrop-blur">
                        <Sparkles className="h-4 w-4" />
                        连击 x{comboFlash.combo}
                        <span className="text-amber-300/80">
                            ×{comboFlash.multiplier.toFixed(1)}
                        </span>
                        <span className="text-emerald-300">+{comboFlash.gained}</span>
                    </div>
                </div>
            )}

            {eggToast && (
                <div
                    data-testid="typing-3d-egg-toast"
                    data-egg-key={eggToast.key}
                    className="pointer-events-none absolute inset-x-0 top-24 z-30 flex justify-center px-4"
                >
                    <div className="max-w-md rounded-2xl border border-amber-300/40 bg-[#241a06]/95 px-5 py-3 shadow-2xl backdrop-blur">
                        <p className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                            <Egg className="h-4 w-4" />
                            {eggToast.kind === "altar"
                                ? "跑酷顶端 · 找到隐藏祭坛"
                                : "发现彩蛋"}
                        </p>
                        <p className="mt-1 text-sm text-amber-50/90">{eggToast.text}</p>
                        {eggToast.hint && (
                            <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-400/15 px-2.5 py-1.5 text-xs text-amber-100">
                                <Sparkles className="h-3.5 w-3.5" />
                                {eggToast.hint}
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* ---------------------------------------------------------- 跳跃按钮（手机） */}
            {phase === "playing" && isTouch && (
                <button
                    type="button"
                    data-testid="typing-3d-jump-button"
                    aria-label="跳跃"
                    onPointerDown={(event) => {
                        event.preventDefault();
                        engineRef.current?.requestJump();
                    }}
                    className="pointer-events-auto absolute bottom-6 right-6 z-20 flex h-16 w-16 touch-none items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/90 backdrop-blur active:bg-white/25"
                >
                    <ChevronUp className="h-7 w-7" />
                </button>
            )}

            {/* ---------------------------------------------------------- 左侧设置 */}
            {/* 一排图标代替三行长按钮：模式用图标 + 一个字的角标说明，
                详细说明挂 title 上，鼠标停一下就能看到。 */}
            <div className="pointer-events-none absolute left-3 top-20 z-20 flex flex-col items-start gap-2 sm:left-4 sm:top-24">
                <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-white/10 bg-[#0a0e27]/80 p-1 backdrop-blur">
                    <button
                        type="button"
                        onClick={() => setInputMode((mode) => (mode === "pinyin" ? "hanzi" : "pinyin"))}
                        title={
                            inputMode === "pinyin"
                                ? "当前打拼音，点一下改成打汉字"
                                : "当前打汉字，点一下改成打拼音"
                        }
                        aria-label="切换中文输入方式"
                        className="flex items-center gap-1 rounded-md px-1.5 py-1.5 text-teal-200 transition hover:bg-white/10"
                    >
                        <Keyboard className="h-4 w-4" />
                        <span className="text-[11px] font-semibold">
                            {inputMode === "pinyin" ? "拼" : "字"}
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setView(engineRef.current?.toggleView() ?? "third")}
                        title={
                            view === "third"
                                ? "第三人称（能看到人物），点一下切成第一人称"
                                : "第一人称（看不到人物），点一下切成第三人称"
                        }
                        aria-label="切换视角"
                        className="rounded-md p-1.5 text-slate-200 transition hover:bg-white/10"
                    >
                        {view === "third" ? <Users className="h-4 w-4" /> : <User className="h-4 w-4" />}
                    </button>
                    {phase === "playing" && (
                        <button
                            type="button"
                            onClick={() => setPhase("paused")}
                            title={isTouch ? "暂停" : "暂停（Esc）"}
                            aria-label="暂停"
                            className="rounded-md p-1.5 text-slate-200 transition hover:bg-white/10"
                        >
                            <Pause className="h-4 w-4" />
                        </button>
                    )}
                </div>
            </div>

            {/* ---------------------------------------------------------- 底部提示 */}
            {phase === "playing" && (
                <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex flex-col items-center gap-3 px-4">
                    {nearPanel && (
                        <button
                            type="button"
                            data-testid="typing-3d-panel-button"
                            onClick={openTyping}
                            className="pointer-events-auto flex items-center gap-2 rounded-full border border-teal-300/50 bg-teal-500/20 px-5 py-2.5 text-sm font-semibold text-teal-50 shadow-[0_0_28px_rgba(56,232,200,0.35)] backdrop-blur transition hover:bg-teal-400/30"
                        >
                            <Target className="h-4 w-4" />
                            {nearPanelSpec?.kind === "decrypt"
                                ? isTouch
                                    ? "点这里开始拼接线索"
                                    : "按 E 拼接线索"
                                : nearPanelSpec?.kind === "train"
                                  ? isTouch
                                      ? "点这里开始训练"
                                      : "按 E 开始训练"
                                  : isTouch
                                    ? "点这里解码线索"
                                    : "按 E 解码线索"}
                        </button>
                    )}
                </div>
            )}

            {/* ---------------------------------------------------------- 任务目标 */}
            {/* 平时只显示一行目标和进度点；线索板、按键提示这些要点开才出现。 */}
            {(phase === "playing" || phase === "transition") && (
                <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex flex-col items-center gap-2 px-4 sm:top-20">
                    <div
                        data-testid="typing-3d-objective"
                        className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-white/10 bg-[#0a0e27]/75 px-4 py-2 text-xs text-slate-200 backdrop-blur"
                    >
                        <span className="flex items-center gap-1.5 font-semibold text-teal-200">
                            <Target className="h-3.5 w-3.5" />
                            {objective.text}
                        </span>
                        <span className="flex items-center gap-1">
                            {Array.from({ length: objective.total }).map((_, index) => (
                                <span
                                    key={index}
                                    className={`h-1.5 w-1.5 rounded-full ${
                                        index < objective.done ? "bg-teal-300" : "bg-white/20"
                                    }`}
                                />
                            ))}
                        </span>
                        <span className="text-white/30">{objective.hint}</span>
                    </div>

                    {/* 线索板：找到的线索收在这里，默认收起 */}
                    {clueLog.length > 0 && (
                        <div className="pointer-events-auto flex flex-col items-center">
                            <button
                                type="button"
                                data-testid="typing-3d-clue-board-toggle"
                                onClick={() => setBoardOpen((open) => !open)}
                                className="flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0a0e27]/70 px-3 py-1 text-[11px] text-slate-300 backdrop-blur transition hover:border-teal-300/40 hover:text-teal-100"
                            >
                                <BookOpen className="h-3 w-3" />
                                线索板 {clueLog.length}
                                <ChevronUp
                                    className={`h-3 w-3 transition ${boardOpen ? "rotate-180" : ""}`}
                                />
                            </button>
                            {boardOpen && (
                                <ul
                                    data-testid="typing-3d-clue-board"
                                    className="mt-1.5 w-56 overflow-hidden rounded-xl border border-white/10 bg-[#0a0e27]/90 text-xs backdrop-blur"
                                >
                                    {clueLog.map((entry) => (
                                        <li
                                            key={entry.text}
                                            className="flex items-center gap-2 border-b border-white/5 px-3 py-1.5 last:border-b-0"
                                        >
                                            <span className="tabular-nums text-amber-300/80">
                                                {entry.stamp}
                                            </span>
                                            <span className="truncate text-slate-200">{entry.text}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* ---------------------------------------------------------- 过关提示 */}
            {phase === "transition" && (
                <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex justify-center">
                    <p className="rounded-full border border-emerald-300/40 bg-emerald-500/15 px-5 py-2 text-sm font-semibold text-emerald-100 backdrop-blur">
                        档案已解密 · 前往 {roomNameForLevel(levelIndex + 1)}
                    </p>
                </div>
            )}

            {/* ---------------------------------------------------------- 剧情卡片 */}
            {/* 解密成功后弹出：这是关卡推进的剧情奖励 */}
            {storyBeat && (
                <div
                    data-testid="typing-3d-story-beat"
                    className="absolute inset-0 z-30 flex items-center justify-center bg-[#04060f]/72 p-4 backdrop-blur-sm"
                    onClick={() => setStoryBeat(null)}
                >
                    <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-teal-300/30 bg-[#0c1228]/95 p-6 shadow-2xl">
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-teal-300/80">
                            {chapter.name} · {roomName}
                        </p>
                        <p className="mb-4 text-sm leading-relaxed text-slate-200">{storyBeat}</p>
                        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-300/25 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-100">
                            <Check className="h-3.5 w-3.5 shrink-0" />
                            线索已全部归档，出口舱门开启
                        </div>
                        <button
                            type="button"
                            data-testid="typing-3d-story-continue"
                            onClick={() => setStoryBeat(null)}
                            className="w-full rounded-xl border border-teal-300/50 bg-teal-500/25 px-5 py-2.5 text-sm font-semibold text-teal-50 transition hover:bg-teal-400/35"
                        >
                            继续
                        </button>
                    </div>
                </div>
            )}

            {/* ---------------------------------------------------------- 虚拟摇杆 */}
            {phase === "playing" && isTouch && (
                <div
                    className="pointer-events-auto absolute bottom-6 left-6 z-20 h-28 w-28 touch-none rounded-full border border-white/15 bg-white/5 backdrop-blur"
                    onPointerDown={(event) => {
                        event.currentTarget.setPointerCapture(event.pointerId);
                        handleJoystick(event);
                    }}
                    onPointerMove={(event) => {
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                            handleJoystick(event);
                        }
                    }}
                    onPointerUp={() => {
                        joystickRef.current = { x: 0, y: 0 };
                        if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
                    }}
                    onPointerCancel={() => {
                        joystickRef.current = { x: 0, y: 0 };
                        if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
                    }}
                >
                    <div
                        ref={knobRef}
                        className="pointer-events-none absolute left-1/2 top-1/2 h-12 w-12 -ml-6 -mt-6 rounded-full border border-white/30 bg-white/20"
                    />
                </div>
            )}

            {/* ---------------------------------------------------------- 打字框 */}
            {phase === "typing" && activeTask && (
                <div
                    className="absolute inset-0 z-30 flex items-center justify-center bg-[#04060f]/70 p-4 backdrop-blur-sm"
                    style={{ paddingBottom: keyboardInset + 16 }}
                >
                    <div
                        className={`max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border bg-[#0c1228]/95 p-4 shadow-2xl transition sm:p-6 ${
                            answerState === "correct"
                                ? "border-emerald-400/70 shadow-emerald-500/25"
                                : answerState === "wrong"
                                  ? "border-rose-400/70 shadow-rose-500/25"
                                  : activeTask.kind === "decrypt"
                                    ? "border-amber-300/40"
                                    : "border-teal-300/30"
                        }`}
                        style={{ maxHeight: `calc(100dvh - ${keyboardInset + 32}px)` }}
                    >
                        {/* ------------------------------------------------ 头部 */}
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                            <span className="flex items-center gap-2">
                                {activeTask.kind === "clue" && (
                                    <>
                                        <Sparkles className="h-3.5 w-3.5 text-teal-300" />
                                        解码线索 {(activeTask.clueIndex ?? 0) + 1} / {levelClues.length}
                                    </>
                                )}
                                {activeTask.kind === "decrypt" && (
                                    <>
                                        <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                                        拼接线索 {mission.decryptDone} / {levelClues.length}
                                    </>
                                )}
                                {activeTask.kind === "train" && currentQuestion && (
                                    <>
                                        <Sparkles className="h-3.5 w-3.5 text-teal-300" />
                                        自由训练 · {KIND_TEXT[currentQuestion.item.kind] ?? "练习"}
                                    </>
                                )}
                            </span>
                            <span className="tabular-nums">{roomName}</span>
                        </div>

                        {/* ------------------------------------------------ 线索碑 */}
                        {activeTask.kind === "clue" && (() => {
                            const clue = levelClues[activeTask.clueIndex ?? 0];
                            if (!clue) return null;
                            return (
                                <>
                                    <p
                                        data-testid="typing-3d-question"
                                        className="mb-1 text-center text-2xl font-semibold tracking-wide text-white sm:text-3xl"
                                    >
                                        {clue.text}
                                    </p>
                                    <p className="mb-3 text-center text-xs text-amber-200/80">
                                        记录时间 {clue.stamp} · 敲出来就归档到档案柱
                                    </p>
                                    {inputMode === "pinyin" && (
                                        <p
                                            data-testid="typing-3d-pinyin"
                                            className="mb-4 text-center text-lg text-teal-200/90"
                                        >
                                            {clue.pinyin}
                                        </p>
                                    )}
                                </>
                            );
                        })()}

                        {/* ------------------------------------------------ 解密台 */}
                        {activeTask.kind === "decrypt" && (
                            <>
                                <p className="mb-1 text-center text-lg font-semibold text-amber-100">
                                    按时间从早到晚，把残句接起来
                                </p>
                                <p className="mb-3 text-center text-xs text-slate-400">
                                    现在要接的是第 {mission.decryptDone + 1} 条
                                </p>
                                {/* 打乱的线索表：玩家自己看哪条该先接 */}
                                <ul className="mb-4 space-y-1.5">
                                    {levelShuffled.map((clue, index) => {
                                        const placed = index < mission.decryptDone;
                                        return (
                                            <li
                                                key={clue.id}
                                                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                                                    placed
                                                        ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-100"
                                                        : "border-white/10 bg-white/5 text-slate-200"
                                                }`}
                                            >
                                                <span className="tabular-nums text-xs text-amber-300/80">
                                                    {clue.stamp}
                                                </span>
                                                <span className="truncate">{clue.text}</span>
                                                {placed && (
                                                    <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-emerald-300" />
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </>
                        )}

                        {/* ------------------------------------------------ 训练碑 */}
                        {activeTask.kind === "train" && currentQuestion && (
                            <>
                                <p
                                    data-testid="typing-3d-question"
                                    className="mb-1 text-center text-2xl font-semibold tracking-wide text-white sm:text-3xl"
                                >
                                    {currentQuestion.item.text}
                                </p>
                                {currentPoint && (
                                    <p
                                        data-testid="typing-3d-knowledge"
                                        className="mb-3 flex items-start gap-2 rounded-lg border border-sky-400/20 bg-sky-400/10 px-3 py-2 text-xs leading-relaxed text-sky-100"
                                    >
                                        <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
                                        <span>
                                            <b className="text-sky-200">{currentPoint.title}</b>
                                            <span className="text-sky-100/80"> · {currentPoint.tip}</span>
                                        </span>
                                    </p>
                                )}
                                {currentQuestion.item.kind === "zh" && currentQuestion.item.pinyin && (
                                    <p
                                        data-testid="typing-3d-pinyin"
                                        className="mb-4 text-center text-lg text-teal-200/90"
                                    >
                                        {inputMode === "pinyin"
                                            ? currentQuestion.item.pinyin
                                            : "（用中文输入法打出上面的字）"}
                                    </p>
                                )}
                            </>
                        )}

                        {hint && (
                            <p
                                data-testid="typing-3d-hint"
                                className="mb-3 flex items-center gap-2 rounded-lg bg-amber-400/10 px-3 py-2 text-xs text-amber-100"
                            >
                                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                                {hint}
                            </p>
                        )}

                        {/* 线索碑 / 训练碑要显示「已敲对多少」 */}
                        {activeTask.kind !== "decrypt" && (
                            <div className="mb-4" aria-hidden />
                        )}

                        <div className="relative rounded-xl border border-white/10 bg-black/30 px-4 py-3">
                            <label
                                htmlFor="typing3d-answer"
                                className="flex min-h-[2rem] cursor-text flex-wrap items-baseline gap-x-1 text-2xl font-mono"
                            >
                                {answerState === "wrong" ? (
                                    <span className="text-rose-300">{typed || "再试一次"}</span>
                                ) : (
                                    <>
                                        <span className="text-teal-300">{typed}</span>
                                        {answerState === "idle" && (
                                            <span className="inline-block h-6 w-0.5 animate-pulse bg-teal-300 align-baseline" />
                                        )}
                                        <span className="text-white/25">{activeRemaining}</span>
                                    </>
                                )}
                            </label>
                            {/* 真输入框直接铺在这个框上：点它就能聚焦，
                                中文输入法的候选框也会弹在这个位置。文字画在下面，
                                这样能同时显示「已输入 / 剩余」两种颜色。 */}
                            <input
                                id="typing3d-answer"
                                name="typing3dAnswer"
                                ref={inputRef}
                                value={typed}
                                onBlur={(event) => {
                                    // 焦点不能丢：只有点到按钮上才放行，其余情况立刻拉回来
                                    const next = event.relatedTarget as HTMLElement | null;
                                    if (next?.closest("button")) return;
                                    window.setTimeout(() => inputRef.current?.focus(), 0);
                                }}
                                onChange={(event) => {
                                    setTyped(event.target.value);
                                    // 开始改就撤掉「打错了」的标记
                                    if (answerState === "wrong") setAnswerState("idle");
                                }}
                                onKeyDown={(event) => {
                                    if (event.key !== "Enter") return;
                                    if (
                                        (event.nativeEvent as unknown as { isComposing?: boolean }).isComposing
                                    ) {
                                        return;
                                    }
                                    event.preventDefault();
                                    handleSubmit();
                                }}
                                aria-label="打字输入框"
                                data-testid="typing-3d-input"
                                className="absolute inset-0 h-full w-full cursor-text opacity-0"
                            />
                        </div>

                        <div className="mt-4 flex items-center justify-between gap-3 text-xs text-slate-400">
                            <span>
                                {answerState === "correct"
                                    ? activeTask.kind === "decrypt"
                                        ? "接上了，继续下一条"
                                        : "正确！线索已归档"
                                    : answerState === "wrong"
                                      ? "没对上，再来一次"
                                      : activePrefixOk
                                        ? "继续敲…"
                                        : "和上面的文字对一下"}
                            </span>
                            <div className="flex shrink-0 items-center gap-2">
                                <button
                                    type="button"
                                    onClick={closeTyping}
                                    className="rounded-lg border border-white/10 px-3 py-1.5 transition hover:bg-white/10"
                                >
                                    取消（Esc）
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSubmit}
                                    className="rounded-lg border border-teal-300/40 bg-teal-500/20 px-4 py-1.5 font-medium text-teal-50 transition hover:bg-teal-400/30"
                                >
                                    提交（Enter）
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ---------------------------------------------------------- 出生点选择 */}
            {phase === "spawn" && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-end justify-center bg-gradient-to-t from-[#04060f]/92 via-[#04060f]/28 to-transparent p-4 pb-6 sm:pb-8">
                    <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-teal-300/25 bg-[#0c1228]/95 p-6 text-center shadow-2xl">
                        <h2 className="mb-1 text-lg font-bold">选择出生点</h2>
                        <p className="mb-4 text-xs text-slate-400">
                            点击地面上的光环，或者按 1 ~ {Math.max(1, (layout.spawns ?? []).length)} 键
                        </p>
                        <div className="mb-5 grid grid-cols-2 gap-2">
                            {(layout.spawns ?? []).map((option, index) => (
                                <button
                                    key={option.id}
                                    type="button"
                                    data-testid={`typing-3d-spawn-option-${index}`}
                                    onClick={() => {
                                        setSelectedSpawn(index);
                                        engineRef.current?.selectSpawn(index);
                                    }}
                                    className={`rounded-xl border px-3 py-2.5 text-sm transition ${
                                        selectedSpawn === index
                                            ? "border-teal-300/70 bg-teal-500/25 text-teal-50"
                                            : "border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                                    }`}
                                >
                                    <span className="mr-1.5 text-xs text-slate-400">{index + 1}</span>
                                    {option.name}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            data-testid="typing-3d-spawn-confirm"
                            onClick={confirmSpawn}
                            className="w-full rounded-xl border border-teal-300/50 bg-teal-500/25 px-5 py-3 text-sm font-semibold text-teal-50 transition hover:bg-teal-400/35"
                        >
                            确认出发
                        </button>
                    </div>
                </div>
            )}

            {/* ---------------------------------------------------------- 开场 */}
            {phase === "intro" && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#04060f]/80 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-lg rounded-2xl border border-teal-300/25 bg-[#0c1228]/95 p-7 text-center shadow-2xl">
                        {/* 开场页遮住了顶栏，这里单独给一个返回入口 */}
                        <div className="mb-3 flex justify-end">
                            <button
                                type="button"
                                onClick={backToLobby}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 transition hover:bg-white/10 hover:text-white"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                {backLabel}
                            </button>
                        </div>
                        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-400/15 text-teal-200">
                            <Keyboard className="h-7 w-7" />
                        </div>
                        <h1 className="mb-2 text-2xl font-bold text-white">3D 打字闯关</h1>
                        <p className="mb-5 text-sm leading-relaxed text-slate-300">
                            海底研究站「回声站」失联三个月。你是最后一名档案员，
                            <br />
                            走进每一间房，找到线索碑、敲出残句、在解密台把线索拼起来。
                            <br />
                            {TOTAL_LEVELS} 间房 · 6 个章节 · 越往后线索越多
                        </p>

                        {loadError && (
                            <p className="mb-4 flex items-center justify-center gap-2 rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                                <TriangleAlert className="h-4 w-4" />
                                题库加载失败：{loadError}
                            </p>
                        )}

                        <div className="mb-6 grid grid-cols-3 gap-2 text-xs text-slate-300">
                            <div className="rounded-lg border border-white/10 bg-white/5 px-2 py-3">
                                <p className="mb-1 text-slate-400">移动</p>
                                <p className="font-semibold text-white">WASD</p>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-white/5 px-2 py-3">
                                <p className="mb-1 text-slate-400">转视角</p>
                                <p className="font-semibold text-white">拖动鼠标</p>
                            </div>
                            <div className="rounded-lg border border-white/10 bg-white/5 px-2 py-3">
                                <p className="mb-1 text-slate-400">解码线索</p>
                                <p className="font-semibold text-white">走到线索碑按 E</p>
                            </div>
                        </div>

                        {best && (
                            <p className="mb-4 text-xs text-slate-400">
                                历史最好：闯过 {best.solved} 关 · 正确率 {best.accuracy}%
                            </p>
                        )}
                        {masteryOverview.total > 0 && (
                            <div
                                data-testid="typing-3d-mastery-overview"
                                className="mb-4 rounded-lg border border-amber-300/20 bg-amber-400/5 px-3 py-2 text-left"
                            >
                                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] text-amber-200">
                                    <GraduationCap className="h-3 w-3" />
                                    知识点掌握 · 练过 {masteryOverview.total} 个
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {masteryOverview.tiers.map((entry) => (
                                        <span
                                            key={entry.tier}
                                            className={`rounded px-1.5 py-0.5 text-[10px] ${MASTERY_TIER_CLASS[entry.tier]}`}
                                        >
                                            {MASTERY_TIER_LABEL[entry.tier]} {entry.count}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                        {topScores.length > 0 && (
                            <div className="mb-4 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-left">
                                <p className="mb-1 text-[11px] text-slate-400">排行榜 · 每分钟字符数</p>
                                {topScores.slice(0, 3).map((row, index) => (
                                    <p
                                        key={`${row.username}-${index}`}
                                        className="flex items-center justify-between gap-2 text-xs text-slate-200"
                                    >
                                        <span className="truncate">
                                            {index + 1}. {row.username}
                                        </span>
                                        <span className="tabular-nums text-teal-200">
                                            {row.speed} CPM · {row.accuracy}%
                                        </span>
                                    </p>
                                ))}
                            </div>
                        )}

                        <button
                            type="button"
                            data-testid="typing-3d-start"
                            disabled={!questions.length && !loadError}
                            onClick={() => startRun()}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-teal-300/50 bg-teal-500/25 px-5 py-3 text-sm font-semibold text-teal-50 transition hover:bg-teal-400/35 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {!questions.length && !loadError ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    正在载入题库…
                                </>
                            ) : (
                                "开始闯关"
                            )}
                        </button>
                    </div>
                </div>
            )}

            {/* ---------------------------------------------------------- 暂停 */}
            {phase === "paused" && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#04060f]/75 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0c1228]/95 p-6 text-center">
                        <h2 className="mb-4 text-lg font-bold">暂停中</h2>
                        <ul className="mb-6 space-y-1.5 text-left text-sm text-slate-300">
                            <li>WASD / 方向键：移动</li>
                            <li>按住鼠标拖动：转视角</li>
                            <li>E：打开打字面板</li>
                            <li>V：切换第一 / 第三人称</li>
                            <li>Shift：疾跑</li>
                        </ul>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={backToLobby}
                                className="flex-1 rounded-xl border border-white/10 px-4 py-2.5 text-sm transition hover:bg-white/10"
                            >
                                {backLabel}
                            </button>
                            <button
                                type="button"
                                onClick={() => setPhase("playing")}
                                className="flex-1 rounded-xl border border-teal-300/40 bg-teal-500/25 px-4 py-2.5 text-sm font-semibold text-teal-50 transition hover:bg-teal-400/35"
                            >
                                继续
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ---------------------------------------------------------- 结算 */}
            {phase === "finished" && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#04060f]/80 p-4 backdrop-blur-sm">
                    <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-emerald-300/30 bg-[#0c1228]/95 p-7 text-center shadow-2xl">
                        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-400/15 text-emerald-200">
                            <Check className="h-7 w-7" />
                        </div>
                        <h2 data-testid="typing-3d-finished" className="mb-1 text-2xl font-bold">闯关完成</h2>
                        <p className="mb-6 text-sm text-slate-300">
                            {levelTotal} 间房全部走完了
                        </p>

                        <div className="mb-6 grid grid-cols-2 gap-3 text-sm">
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">答对</p>
                                <p className="text-xl font-bold text-emerald-200">
                                    {stats.solved} / {levelTotal}
                                </p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">正确率</p>
                                <p className="text-xl font-bold text-teal-200">{accuracyNow}%</p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">总用时</p>
                                <p className="text-xl font-bold tabular-nums">{formatTime(elapsed)}</p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">最高连击</p>
                                <p className="text-xl font-bold text-amber-200">x{stats.bestCombo}</p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">彩蛋</p>
                                <p className="text-xl font-bold text-amber-200">{eggsFound}</p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">速度</p>
                                <p className="text-xl font-bold tabular-nums text-cyan-200">{cpmNow} <span className="text-xs font-normal text-slate-400">字/分</span></p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">得分</p>
                                <p className="text-xl font-bold tabular-nums text-amber-200">{stats.score}</p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">知识点</p>
                                <p className="text-xl font-bold tabular-nums text-sky-200">{knowledgeSummary.length}</p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                                <p className="text-xs text-slate-400">星级</p>
                                <p className="text-xl font-bold tabular-nums text-amber-300">
                                    {totalStars}
                                    <span className="text-xs font-normal text-slate-400"> / {levelTotal * 3}</span>
                                </p>
                            </div>
                        </div>

                        {/* 学习卡：今天到底练到了什么 */}
                        {knowledgeSummary.length > 0 && (
                            <div className="mb-5 rounded-xl border border-sky-400/25 bg-sky-400/5 p-4 text-left">
                                <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-sky-200">
                                    <BookOpen className="h-3.5 w-3.5" />
                                    今天练到的知识点
                                </p>
                                <ul className="space-y-1.5">
                                    {knowledgeSummary.slice(0, 6).map((point) => (
                                        <li key={point.id} className="text-xs leading-relaxed text-slate-300">
                                            <span className="text-sky-200">{point.title}</span>
                                            <span className="text-slate-500"> ×{point.count}</span>
                                            {point.category === "python" && (
                                                <span className="ml-1 rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] text-emerald-200">
                                                    Python
                                                </span>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* 掌握度：每个知识点到底练到什么程度了 */}
                        {masterySummary.length > 0 && (
                            <div
                                data-testid="typing-3d-mastery"
                                className="mb-5 rounded-xl border border-amber-300/25 bg-amber-400/5 p-4 text-left"
                            >
                                <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-amber-200">
                                    <GraduationCap className="h-3.5 w-3.5" />
                                    知识点掌握度
                                </p>
                                <ul className="space-y-2.5">
                                    {masterySummary.slice(0, 6).map((row) => (
                                        <li key={row.id} className="text-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="truncate text-slate-200">{row.title}</span>
                                                <span
                                                    data-testid="typing-3d-mastery-tier"
                                                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${MASTERY_TIER_CLASS[row.tier]}`}
                                                >
                                                    {MASTERY_TIER_LABEL[row.tier]}
                                                </span>
                                            </div>
                                            <div className="mt-1 flex items-center gap-2">
                                                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                                                    <div
                                                        className="h-full rounded-full bg-amber-300/70"
                                                        style={{ width: `${Math.round(row.accuracy * 100)}%` }}
                                                    />
                                                </div>
                                                <span className="tabular-nums text-slate-400">
                                                    {row.record.correct}/{row.record.attempts}
                                                </span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* 错题本：打错的题留着可以重练 */}
                        {stats.missed.length > 0 && (
                            <div className="mb-5 rounded-xl border border-rose-400/25 bg-rose-400/5 p-4 text-left">
                                <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-rose-200">
                                    <TriangleAlert className="h-3.5 w-3.5" />
                                    错题本 · {stats.missed.length} 道
                                </p>
                                <ul className="space-y-1.5">
                                    {stats.missed.slice(0, 4).map((entry) => (
                                        <li key={entry.text} className="text-xs leading-relaxed">
                                            <span className="text-slate-300">{entry.text}</span>
                                            {entry.answer !== entry.text && (
                                                <span className="text-emerald-300/80"> → {entry.answer}</span>
                                            )}
                                            <span className="text-slate-500"> · {entry.point}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div className="sticky bottom-0 -mx-7 -mb-7 flex flex-wrap gap-2 bg-[#0c1228]/95 px-7 pb-7 pt-4 backdrop-blur">
                            <button
                                type="button"
                                onClick={backToLobby}
                                className="flex-1 rounded-xl border border-white/10 px-4 py-2.5 text-sm transition hover:bg-white/10"
                            >
                                {backLabel}
                            </button>
                            {weakReview.length > 0 && (
                                <button
                                    type="button"
                                    data-testid="typing-3d-review-weak"
                                    onClick={() => {
                                        setQuestions(weakReview);
                                        startRun({ practice: true, total: weakReview.length });
                                    }}
                                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-sky-300/40 bg-sky-500/20 px-4 py-2.5 text-sm font-semibold text-sky-50 transition hover:bg-sky-400/30"
                                >
                                    <GraduationCap className="h-4 w-4" />
                                    <span className="whitespace-nowrap">练薄弱点 {weakReview.length}</span>
                                </button>
                            )}
                            {missedQuestionsRef.current.length > 0 && (
                                <button
                                    type="button"
                                    data-testid="typing-3d-review-missed"
                                    onClick={() => {
                                        setQuestions(missedQuestionsRef.current);
                                        startRun({
                                            practice: true,
                                            total: missedQuestionsRef.current.length,
                                        });
                                    }}
                                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 py-2.5 text-sm font-semibold text-amber-100 transition hover:bg-amber-400/25"
                                >
                                    <Target className="h-4 w-4" />
                                    <span className="whitespace-nowrap">重练错题 {missedQuestionsRef.current.length}</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => startRun()}
                                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-teal-300/40 bg-teal-500/25 px-4 py-2.5 text-sm font-semibold text-teal-50 transition hover:bg-teal-400/35"
                            >
                                <RotateCcw className="h-4 w-4" />
                                再来一局
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </main>
    );
}
