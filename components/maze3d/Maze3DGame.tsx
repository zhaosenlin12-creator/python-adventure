'use client';

/**
 * 3D 编程迷宫 —— 游戏主界面
 *
 * 流程：难度选择 → 3D 第一人称迷宫 → 右上角写 Python 代码 → 运行 → 逐格回放。
 * 踩到陷阱门会弹出 Python 语法题，答对才被放回迷宫；
 * 走到真正的出口门就通关，金币数量决定评价。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Bot,
    ChevronDown,
    ChevronUp,
    Code2,
    Coins,
    Compass,
    Footprints,
    Home,
    Lightbulb,
    Map,
    Maximize2,
    Minimize2,
    Navigation,
    Palette,
    Play,
    RefreshCw,
    ShieldQuestion,
    Sparkles,
    Timer,
    TriangleAlert,
    Trophy,
    X,
} from 'lucide-react';
import CodeEditor from '@/components/maze/CodeEditor';
import { interpretMazeCode } from '@/lib/maze/interpreter';
import { sfx } from '@/lib/maze/sound';
import { useGameStore } from '@/store/gameStore';
import { useAuthStore } from '@/store/authStore';
import { useCoinStore } from '@/store/coinStore';
import { addCoinsToServer } from '@/lib/api/coinAPI';
import { showCoinRewardToast } from '@/components/ui/CoinRewardToast';
import MazeWorld, { type Maze3DCommand, type MazeWorldHandle, type PlayResult } from './MazeWorld';
import Minimap from './Minimap';
import {
    DIFFICULTIES,
    createDailyLevel,
    createLevel,
    dailyKey,
    getDifficulty,
    type Difficulty,
    type Door,
} from '@/lib/maze3d/level';
import { createRunState, type RunState } from '@/lib/maze3d/engine';
import { MAZE_THEMES, getTheme } from '@/lib/maze3d/themes';
import {
    DIFFICULTY_QUIZ_TIER,
    QUIZ_TIER_LABEL,
    pickQuiz,
    type QuizQuestion,
} from '@/lib/maze3d/quiz';
import { senseGizmo, type GizmoMood } from '@/lib/maze3d/gizmo';
import { commandsToPython, solveIntoTrap, solveLevelWithCoins } from '@/lib/maze3d/solve';
import { mazeKnowledgeTitle } from '@/lib/maze3d/knowledge';
import {
    emptyMazeProgress,
    loadMazeProgress,
    markMazeReview,
    mazeMasteryRows,
    mazeRewards,
    recordMazeAnswer,
    recordMazeRun,
    saveMazeProgress,
    type MazeProgress,
} from '@/lib/maze3d/progress';

type Phase = 'difficulty' | 'playing';

interface QuizState {
    door: Door;
    question: QuizQuestion;
    wrong: number[];
}

const STARTER_CODE = `# 只能写代码：move() 走一步，turn_left() / turn_right() 转弯
move()
move()
turn_right()
move()
`;

const COMMAND_HINTS = ['move()', 'turn_left()', 'turn_right()', 'for i in range(3):'];

/** 新手引导：一次只说一件事，说完立刻收走 */
const GUIDE_STEPS = [
    {
        title: '写指令',
        text: '在右上角写 Python：move() 走一步，turn_left() / turn_right() 转弯。',
        hint: '代码面板在右上角',
    },
    {
        title: '运行它',
        text: '点「运行」，探险家就照着你的代码走。撞到陷阱门会被 Python 语法题拦住。',
        hint: '不想写代码也能用方向键手动走',
    },
    {
        title: '找出口',
        text: '所有门长得一模一样，只有那扇发光的才是出口。顺手捡金币能评到三星。',
        hint: '小地图只画你走过的地方',
    },
] as const;

/** 难度卡片各自的强调色（边框光晕 + 徽标） */
const DIFFICULTY_STYLES: Record<Difficulty, { glow: string; badge: string }> = {
    easy: {
        glow: 'hover:border-emerald-300/40 hover:shadow-[0_20px_60px_rgba(52,211,153,0.18)]',
        badge: 'bg-emerald-400/15 text-emerald-200',
    },
    medium: {
        glow: 'hover:border-amber-300/40 hover:shadow-[0_20px_60px_rgba(251,191,36,0.18)]',
        badge: 'bg-amber-400/15 text-amber-200',
    },
    hard: {
        glow: 'hover:border-rose-300/40 hover:shadow-[0_20px_60px_rgba(251,113,133,0.18)]',
        badge: 'bg-rose-400/15 text-rose-200',
    },
};

export default function Maze3DGame() {
    const router = useRouter();
    // 从开放世界的「3D 编程迷宫」传送门进来时，返回键要回岛里，而不是回落地页
    const [fromIsland, setFromIsland] = useState(false);
    useEffect(() => {
        if (typeof window === 'undefined') return;
        setFromIsland(new URLSearchParams(window.location.search).get('from') === 'world');
    }, []);
    const [phase, setPhase] = useState<Phase>('difficulty');
    const [difficulty, setDifficulty] = useState<Difficulty>('easy');
    /** 经典固定图 / 每日一图 */
    const [levelMode, setLevelMode] = useState<'classic' | 'daily'>('classic');
    const [themeId, setThemeId] = useState(MAZE_THEMES[0].id);
    const [code, setCode] = useState(STARTER_CODE);
    const [runState, setRunState] = useState<RunState | null>(null);
    const [running, setRunning] = useState(false);
    const [ready, setReady] = useState(false);
    const [message, setMessage] = useState<{ text: string; tone: 'info' | 'error' | 'ok' } | null>(null);
    const [quiz, setQuiz] = useState<QuizState | null>(null);
    const [result, setResult] = useState<{ coins: number; steps: number; seconds: number; stars: number } | null>(null);
    const [leading, setLeading] = useState(true);
    const [panelOpen, setPanelOpen] = useState(true);
    /** 放大编辑：小窗口写代码太挤时，铺开成一大块 */
    const [editorExpanded, setEditorExpanded] = useState(false);
    /** 渐进式 HUD：材质条 / 小地图 / 小跟班 默认收起，需要时再展开 */
    const [themeOpen, setThemeOpen] = useState(false);
    const [mapOpen, setMapOpen] = useState(false);
    const [gizmoOpen, setGizmoOpen] = useState(true);
    /** 新手引导：0/1/2 是三步提示，-1 表示已结束 */
    const [guideStep, setGuideStep] = useState(-1);
    const [elapsed, setElapsed] = useState(0);
    const [hitFlash, setHitFlash] = useState(0);
    const [coinPop, setCoinPop] = useState(0);
    /** 本局答题统计：答了几道、对了几道，用来在结算页展示学习成果 */
    const [quizStats, setQuizStats] = useState({ asked: 0, correct: 0 });
    /** 跨局保留的学习档案：最佳成绩、知识点掌握度、待复习清单 */
    const [progress, setProgress] = useState<MazeProgress>(emptyMazeProgress);
    /** 本局拿到的站内奖励，结算页展示 */
    const [reward, setReward] = useState<{ xp: number; coins: number } | null>(null);
    const progressRef = useRef<MazeProgress>(emptyMazeProgress());
    const { token } = useAuthStore();
    const { loadBalance } = useCoinStore();

    /** 统一的档案更新入口：改完立刻落盘，刷新页面也不丢 */
    const updateProgress = useCallback((next: MazeProgress) => {
        progressRef.current = next;
        setProgress(next);
        saveMazeProgress(next);
    }, []);

    // 手机窄屏默认收起指令面板，避免一进关就盖住大半个画面
    useEffect(() => {
        if (window.matchMedia('(max-width: 639px)').matches) {
            setPanelOpen(false);
        }
    }, []);

    const worldRef = useRef<MazeWorldHandle | null>(null);
    const quizResolverRef = useRef<((decision: 'resume' | 'abort') => void) | null>(null);
    const usedQuizRef = useRef<string[]>([]);
    const startedAtRef = useRef<number | null>(null);
    /** 方向键的待执行队列：一次只推一条进播放管线，避免连按互相打断 */
    const keyQueueRef = useRef<Maze3DCommand[]>([]);
    const keyBusyRef = useRef(false);
    const busyRef = useRef(false);

    /** 今天的日期键：每日一图按它换图 */
    const todayKey = dailyKey();
    const level = useMemo(
        () =>
            phase === 'playing'
                ? levelMode === 'daily'
                    ? createDailyLevel(difficulty)
                    : createLevel(difficulty)
                : null,
        [phase, difficulty, levelMode],
    );
    const theme = getTheme(themeId);
    const totalCoins = level?.coins.length ?? 0;
    const coins = runState?.coins.length ?? 0;
    const steps = runState?.steps ?? 0;

    const startGame = (next: Difficulty) => {
        setDifficulty(next);
        setCode(STARTER_CODE);
        // 每日一图和经典图要走同一套生成逻辑，否则起点状态和渲染的迷宫会对不上
        const startLevel = levelMode === 'daily' ? createDailyLevel(next) : createLevel(next);
        setRunState(createRunState(startLevel));
        setResult(null);
        setReward(null);
        setMessage({ text: '写代码，让探险家自己走进迷宫', tone: 'info' });
        setReady(false);
        startedAtRef.current = null;
        setElapsed(0);
        usedQuizRef.current = [];
        setQuizStats({ asked: 0, correct: 0 });
        setGuideStep(0);
        setThemeOpen(false);
        setMapOpen(false);
        setEditorExpanded(false);
        setPhase('playing');
    };

    const backToDifficulty = () => {
        worldRef.current?.stop();
        setRunning(false);
        setPhase('difficulty');
        setQuiz(null);
        setResult(null);
        setGuideStep(-1);
    };

    /** 回大厅：先停掉场景与音效，再回首页 */
    const backToLobby = () => {
        worldRef.current?.stop();
        setRunning(false);
        setQuiz(null);
        router.push(fromIsland ? '/world' : '/');
    };

    const handleReset = () => {
        worldRef.current?.reset();
        if (level) setRunState(createRunState(level));
        setRunning(false);
        setResult(null);
        setReward(null);
        startedAtRef.current = null;
        setElapsed(0);
        setMessage({ text: '已回到起点，金币也放回去了', tone: 'info' });
    };

    const handleTrap = useCallback(
        (door: Door) =>
            new Promise<'resume' | 'abort'>((resolve) => {
                const seed = door.x * 31 + door.z * 17 + usedQuizRef.current.length * 7;
                const question = pickQuiz(seed, {
                    // 简单关出入门题、中等关出进阶题、困难关出挑战题；
                    // 同一档里先抽最近答错、还没掌握的知识点。
                    tier: DIFFICULTY_QUIZ_TIER[difficulty],
                    prioritize: progressRef.current.review,
                    exclude: usedQuizRef.current,
                });
                usedQuizRef.current = [...usedQuizRef.current, question.id];
                setQuizStats((prev) => ({ ...prev, asked: prev.asked + 1 }));
                quizResolverRef.current = resolve;
                setQuiz({ door, question, wrong: [] });
            }),
        [difficulty],
    );

    const finishQuiz = (decision: 'resume' | 'abort') => {
        // 一次题目只记一次：答对记正确，中途错过也留下复习标记
        if (quiz) {
            const next = recordMazeAnswer(progressRef.current, quiz.question.id, decision === 'resume');
            updateProgress(
                decision === 'resume' && quiz.wrong.length === 0
                    ? next
                    : markMazeReview(next, quiz.question.id),
            );
        }
        setQuiz(null);
        const resolve = quizResolverRef.current;
        quizResolverRef.current = null;
        resolve?.(decision);
    };

    /**
     * 通关结算：算星级、记学习档案、把奖励回写到站内等级与金币。
     * 站内奖励只结算一次 —— 结果面板重复打开不会再加。
     */
    const handleWin = useCallback(
        (coins: number, steps: number, seconds: number) => {
            if (!level) return;
            const earnedStars = coins >= totalCoins ? (steps <= (level.par ?? 0) * 1.5 ? 3 : 2) : 1;
            const runRecord = {
                difficulty,
                stars: earnedStars,
                coins,
                steps,
                seconds,
                quizAsked: quizStats.asked,
                quizCorrect: quizStats.correct,
                at: Date.now(),
                mode: levelMode,
                dailyKey: levelMode === 'daily' ? todayKey : undefined,
            };
            updateProgress(recordMazeRun(progressRef.current, runRecord));

            const gain = mazeRewards(runRecord);
            setReward(gain);
            setResult({ coins, steps, seconds, stars: earnedStars });
            setMessage({ text: '找到出口了！', tone: 'ok' });

            try {
                const store = useGameStore.getState();
                store.addXp(gain.xp);
                store.addCoins(gain.coins);
            } catch {
                // 站内等级写回失败不影响本局成绩
            }

            if (token && gain.coins > 0) {
                const label = `3D 编程迷宫 · ${getDifficulty(difficulty).label}`;
                showCoinRewardToast(gain.coins, label, 'reward');
                addCoinsToServer(gain.coins, 'maze_clear', label, token)
                    .then(() => loadBalance(token).catch(() => {}))
                    .catch(() => {});
            }
        },
        [difficulty, level, levelMode, todayKey, quizStats, token, totalCoins, updateProgress, loadBalance],
    );

    const answerQuiz = (option: number) => {
        if (!quiz) return;
        if (option === quiz.question.answer) {
            sfx.pickup();
            setQuizStats((prev) => ({ ...prev, correct: prev.correct + 1 }));
            finishQuiz('resume');
            setMessage({ text: '答对了，陷阱门放你回去 —— 换个方向找路吧', tone: 'ok' });
            return;
        }
        sfx.error();
        setQuiz({
            ...quiz,
            wrong: quiz.wrong.includes(option) ? quiz.wrong : [...quiz.wrong, option],
        });
    };

    const run = async (codeOverride?: string) => {
        if (running || !level) return;
        const source = codeOverride ?? code;
        const parsed = interpretMazeCode(source, '探险家');
        if (!parsed.ok) {
            sfx.error();
            setMessage({ text: parsed.error ?? '代码有问题', tone: 'error' });
            return;
        }

        if (startedAtRef.current === null) startedAtRef.current = Date.now();
        setMessage({ text: `执行中：一共 ${parsed.commands.length} 条指令`, tone: 'info' });
        setRunning(true);

        const outcome: PlayResult | undefined = await worldRef.current?.play(parsed.commands, {
            onState: setRunState,
            onBlocked: () => {
                setMessage({ text: '前面是墙 —— 先 turn_left() / turn_right() 换个方向', tone: 'error' });
                setHitFlash((value) => value + 1);
            },
            onTrap: handleTrap,
        });

        setRunning(false);
        if (!outcome) return;

        if (outcome.status === 'win') {
            const seconds = startedAtRef.current ? Math.round((Date.now() - startedAtRef.current) / 1000) : 0;
            handleWin(outcome.state.coins.length, outcome.state.steps, seconds);
        } else if (outcome.status === 'done') {
            setMessage({ text: '指令执行完了，但还没走到出口 —— 再补几句 move()', tone: 'info' });
        }
    };

    /**
     * 方向键：把单条指令推进和「运行」完全相同的播放管线，
     * 所以撞墙抖动、金币粒子、陷阱门答题、通关结算都不用另写一套。
     */
    const stepByKey = useCallback(
        async (command: Maze3DCommand) => {
            if (!level || busyRef.current) return;
            if (keyQueueRef.current.length >= 2) return;
            keyQueueRef.current.push(command);
            if (keyBusyRef.current) return;

            keyBusyRef.current = true;
            if (startedAtRef.current === null) startedAtRef.current = Date.now();
            try {
                while (keyQueueRef.current.length > 0) {
                    const next = keyQueueRef.current.shift()!;
                    const outcome = await worldRef.current?.play([next], {
                        onState: setRunState,
                        onBlocked: () => {
                            setMessage({ text: '前面是墙 —— 换个方向，或按 ↓ 退一步', tone: 'error' });
                            setHitFlash((value) => value + 1);
                        },
                        onTrap: handleTrap,
                    });
                    if (!outcome) break;

                    if (outcome.status === 'win') {
                        const seconds = startedAtRef.current
                            ? Math.round((Date.now() - startedAtRef.current) / 1000)
                            : 0;
                        handleWin(outcome.state.coins.length, outcome.state.steps, seconds);
                        keyQueueRef.current = [];
                        break;
                    }
                    if (outcome.status !== 'done') {
                        keyQueueRef.current = [];
                        break;
                    }
                }
            } finally {
                keyBusyRef.current = false;
            }
        },
        [level, handleTrap, handleWin],
    );

    // 答题弹窗、通关弹窗、代码执行中都不吃方向键
    useEffect(() => {
        busyRef.current = running || quiz !== null || result !== null || !ready;
    }, [running, quiz, result, ready]);

    // 方向键走动；焦点在代码编辑器里时不抢键（那是光标移动）
    useEffect(() => {
        if (phase !== 'playing') return;

        const KEY_MAP: Record<string, Maze3DCommand> = {
            ArrowUp: 'forward',
            ArrowDown: 'back',
            ArrowLeft: 'left',
            ArrowRight: 'right',
        };

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;

            const target = event.target as HTMLElement | null;
            const editing =
                !!target &&
                (target.tagName === 'INPUT' ||
                    target.tagName === 'TEXTAREA' ||
                    target.isContentEditable ||
                    !!target.closest('.monaco-editor'));
            if (editing) return;

            const command = KEY_MAP[event.key];
            if (!command) return;

            event.preventDefault();
            void stepByKey(command);
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [phase, stepByKey]);

    const stars = result?.stars ?? 0;

    // 小弟的台词由纯函数算，跟 3D 里的表情共用同一套判断
    const hint = useMemo(() => {
        if (!level || !runState) return null;
        return senseGizmo(level, runState, leading);
    }, [level, runState, leading]);

    // 学习档案里的知识点行：结算页告诉玩家这一趟练到了什么
    const masteryRows = useMemo(() => mazeMasteryRows(progress, mazeKnowledgeTitle), [progress]);
    const reviewTitles = useMemo(
        () => progress.review.slice(0, 6).map(mazeKnowledgeTitle),
        [progress.review],
    );
    /** 今天有没有通过每日一图 */
    const dailyDone = (progress.dailyClear[todayKey] ?? 0) > 0;

    useEffect(() => {
        worldRef.current?.setLeading(leading);
    }, [leading, ready]);

    useEffect(() => {
        if (phase !== 'playing' || result) return;
        const id = window.setInterval(() => {
            setElapsed(startedAtRef.current ? Math.floor((Date.now() - startedAtRef.current) / 1000) : 0);
        }, 500);
        return () => window.clearInterval(id);
    }, [phase, result, running]);

    const gizmoFace: Record<GizmoMood, { icon: typeof Bot; ring: string; text: string }> = {
        idle: { icon: Bot, ring: 'border-cyan-300/40 text-cyan-200', text: 'text-slate-300' },
        lead: { icon: Navigation, ring: 'border-amber-300/50 text-amber-200', text: 'text-amber-100' },
        warn: { icon: TriangleAlert, ring: 'border-rose-400/60 text-rose-300', text: 'text-rose-100' },
        cheer: { icon: Sparkles, ring: 'border-amber-200/60 text-amber-200', text: 'text-amber-100' },
    };

    // 撞墙红闪：一层红色渐变盖一下就消失
    useEffect(() => {
        if (hitFlash === 0) return;
        const id = window.setTimeout(() => setHitFlash(0), 500);
        return () => window.clearTimeout(id);
    }, [hitFlash]);

    // 收到金币时 HUD 数字弹跳一下
    const prevCoinsRef = useRef(0);
    useEffect(() => {
        if (coins > prevCoinsRef.current) setCoinPop((value) => value + 1);
        prevCoinsRef.current = coins;
    }, [coins]);

    // 底部提示只在需要时出现：普通信息 4 秒后自动淡出，错误提示留久一点
    useEffect(() => {
        if (!message) return;
        const ttl = message.tone === 'error' ? 6000 : 4000;
        const id = window.setTimeout(() => setMessage(null), ttl);
        return () => window.clearTimeout(id);
    }, [message]);

    // 放大编辑时按 Esc 收起
    useEffect(() => {
        if (!editorExpanded) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                setEditorExpanded(false);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [editorExpanded]);

    // 学习档案：进游戏时读一次，之后每次改动都落盘
    useEffect(() => {
        const loaded = loadMazeProgress();
        progressRef.current = loaded;
        setProgress(loaded);
    }, []);

    // 开发期给自动化验收用的小钩子，正式构建会被去掉。
    useEffect(() => {
        if (process.env.NODE_ENV === 'production') return;
        (window as unknown as { __maze3d?: unknown }).__maze3d = {
            phase: () => phase,
            /** 当前关卡数据（验收脚本用来算路线）。 */
            level: () => level,
            /** 当前的行走状态。 */
            state: () => runState,
            /** 一条一定能通关的 Python 代码（顺路捡金币）。 */
            solution: () => (level ? solveLevelWithCoins(level, runState ?? undefined) : ''),
            /** 一条专门去撞陷阱门的 Python 代码（验证陷阱门那道题）。 */
            trapPlan: () =>
                level ? commandsToPython(solveIntoTrap(level, runState ?? undefined)) : '',
            /** 抓一帧中心像素，确认画面不是空白。 */
            sample: () => worldRef.current?.sample() ?? [],
            /** 学习档案（掌握度、复习清单、最佳成绩）。 */
            progress: () => progressRef.current,
            /** 当前弹出的题（验收脚本据此点正确选项）。 */
            quiz: () => quiz,
            /** 设置代码框内容。 */
            setCode: (value: string) => setCode(value),
            /** 运行代码；传 code 就是「先写这段再跑」，不用等 React 状态更新。 */
            run: (code?: string) => {
                void run(code);
            },
        };
    });

    useEffect(() => {
        saveMazeProgress(progress);
    }, [progress]);

    if (phase === 'difficulty') {
        return (
            <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#07060c] px-4 py-10 text-white">
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(124,58,237,0.28),transparent_60%)]" />
                <div className="relative w-full max-w-4xl">
                    <button
                        onClick={backToLobby}
                        data-testid="maze-back-to-lobby"
                        className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/10"
                    >
                        <ArrowLeft className="h-4 w-4" /> 返回大厅
                    </button>
                    <h1 className="font-pixel text-3xl text-cyan-200 sm:text-4xl">迷宫探索</h1>
                    <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
                        第一人称 3D 迷宫。在右上角写 Python 代码让探险家自己走，也可以直接用方向键手动探索。
                        收金币、避开陷阱门、找到真正的出口。所有门长得一模一样，进错门会被 Python 语法题拦住 —— 答对才放你回来。
                    </p>

                    {/* 经典固定图 / 每日一图 */}
                    <div className="mt-6 flex flex-wrap items-center gap-3">
                        <div
                            className="inline-flex rounded-full border border-white/10 bg-white/5 p-1"
                            data-testid="maze-mode-switch"
                        >
                            <button
                                type="button"
                                onClick={() => setLevelMode('classic')}
                                className={`rounded-full px-4 py-1.5 text-sm transition ${
                                    levelMode === 'classic'
                                        ? 'bg-white/15 text-white shadow-[0_0_18px_rgba(255,255,255,0.15)]'
                                        : 'text-slate-400 hover:text-slate-200'
                                }`}
                                data-testid="maze-mode-classic"
                            >
                                经典关卡
                            </button>
                            <button
                                type="button"
                                onClick={() => setLevelMode('daily')}
                                className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm transition ${
                                    levelMode === 'daily'
                                        ? 'bg-amber-400/20 text-amber-100 shadow-[0_0_18px_rgba(251,191,36,0.18)]'
                                        : 'text-slate-400 hover:text-slate-200'
                                }`}
                                data-testid="maze-mode-daily"
                            >
                                每日一图
                                <span className="font-mono text-[10px] text-slate-400">{todayKey.slice(5)}</span>
                            </button>
                        </div>
                        {dailyDone ? (
                            <span
                                className="rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-200"
                                data-testid="maze-daily-cleared"
                            >
                                今日已通关
                            </span>
                        ) : levelMode === 'daily' ? (
                            <span className="text-xs text-slate-500">每天零点换一张新迷宫</span>
                        ) : null}
                    </div>

                    <div className="mt-8 grid gap-4 sm:grid-cols-3">
                        {DIFFICULTIES.map((item) => (
                            <button
                                key={item.id}
                                onClick={() => startGame(item.id)}
                                data-testid={`maze-difficulty-${item.id}`}
                                className={`group relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/10 to-white/[0.02] p-6 text-left transition hover:-translate-y-1 ${DIFFICULTY_STYLES[item.id].glow}`}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="font-pixel text-2xl text-white">{item.label}</span>
                                    <Play
                                        className={`h-5 w-5 transition group-hover:translate-x-1 ${DIFFICULTY_STYLES[item.id].badge.split(' ')[1]}`}
                                    />
                                </div>
                                <p className="mt-3 text-sm text-slate-300">{item.subtitle}</p>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                    <span>{item.size * item.size} 格 · {item.coinCount} 枚金币</span>
                                    <span
                                        className={`rounded px-1.5 py-0.5 text-[10px] ${DIFFICULTY_STYLES[item.id].badge}`}
                                        data-testid={`maze-tier-${item.id}`}
                                    >
                                        {QUIZ_TIER_LABEL[DIFFICULTY_QUIZ_TIER[item.id]]}题
                                    </span>
                                </div>
                            </button>
                        ))}
                    </div>

                    <div className="mt-6 grid gap-3 sm:grid-cols-3">
                        {[
                            { icon: Bot, title: '小跟班 · 小弟', text: '飘在你右前方，帮你嗅金币、两格内有门就发抖报警' },
                            { icon: Compass, title: '探索式小地图', text: '只画走过的地方，去过哪、漏了哪一目了然' },
                            { icon: Palette, title: '四种墙材质', text: '墓园石墙 / 熔岩地宫 / 冰霜回廊 / 赛博霓虹' },
                        ].map((feature) => (
                            <div
                                key={feature.title}
                                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20 hover:bg-white/[0.05]"
                            >
                                <feature.icon className="h-4 w-4 text-cyan-300" />
                                <div className="mt-2 text-sm font-medium text-slate-100">{feature.title}</div>
                                <p className="mt-1 text-[11px] leading-5 text-slate-400">{feature.text}</p>
                            </div>
                        ))}
                    </div>

                    <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-sm text-slate-300">
                        <div className="mb-2 font-pixel text-cyan-200">可用指令</div>
                        <div className="flex flex-wrap gap-2">
                            {COMMAND_HINTS.map((hint) => (
                                <code key={hint} className="rounded-lg bg-slate-900/80 px-2.5 py-1 font-mono text-[13px] text-amber-200">
                                    {hint}
                                </code>
                            ))}
                        </div>
                        <p className="mt-3 text-xs leading-6 text-slate-400">
                            提示：迷宫的墙是低多边形墓园石墙模型，关卡里可以随时换材质主题；金币踩上去的一瞬间会炸成一片光点。
                        </p>
                    </div>
                </div>
            </main>
        );
    }

    return (
        <main className="relative h-screen w-screen overflow-hidden bg-black text-white">
            <div className="absolute inset-0">
                {level && (
                    <MazeWorld
                        ref={worldRef}
                        level={level}
                        themeId={themeId}
                        onReady={() => setReady(true)}
                    />
                )}
            </div>

            {/* 加载中 */}
            {!ready && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#07060c]">
                    <div className="text-center">
                        <div className="font-pixel text-xl text-cyan-200 animate-pulse">加载资源中</div>
                        <div className="mt-3 h-1 w-40 overflow-hidden rounded-full bg-white/10">
                            <div className="h-full w-1/3 animate-[loading-sweep_1.1s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-cyan-400 to-sky-300" />
                        </div>
                    </div>
                </div>
            )}

            {/* 暗角，让画面中间更聚焦 */}
            <div
                className="pointer-events-none absolute inset-0 z-10"
                style={{ background: 'radial-gradient(ellipse at 50% 45%, transparent 42%, rgba(0,0,0,0.62) 100%)' }}
            />

            {/* 撞墙红闪 */}
            {hitFlash > 0 && (
                <div
                    key={hitFlash}
                    className="animate-hit-flash pointer-events-none absolute inset-0 z-[15]"
                    style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 38%, rgba(190,18,60,0.55) 100%)' }}
                />
            )}

            {/* 新手引导：一次只说一件事，说完就收走 */}
            {guideStep >= 0 && guideStep < GUIDE_STEPS.length && (
                <div className="absolute inset-x-0 bottom-4 z-30 flex justify-center px-4">
                    <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-cyan-300/25 bg-[#0b0a16]/94 px-4 py-3 shadow-[0_20px_60px_rgba(0,0,0,0.6)] backdrop-blur">
                        <div className="flex items-center gap-2">
                            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-cyan-400/15 text-cyan-200">
                                <Lightbulb className="h-3.5 w-3.5" />
                            </span>
                            <span className="font-pixel text-xs text-cyan-200">
                                {GUIDE_STEPS[guideStep].title}
                            </span>
                            <span className="ml-auto text-[10px] text-slate-500">
                                {guideStep + 1}/{GUIDE_STEPS.length}
                            </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-5 text-slate-200">{GUIDE_STEPS[guideStep].text}</p>
                        <p className="mt-1 text-[10px] text-slate-500">{GUIDE_STEPS[guideStep].hint}</p>
                        <div className="mt-2.5 flex items-center gap-2">
                            <button
                                onClick={() => setGuideStep(-1)}
                                className="rounded-lg px-2.5 py-1.5 text-[11px] text-slate-400 transition hover:bg-white/5 hover:text-slate-200"
                            >
                                跳过
                            </button>
                            <button
                                onClick={() => setGuideStep((step) => (step + 1 >= GUIDE_STEPS.length ? -1 : step + 1))}
                                className="ml-auto rounded-lg bg-cyan-500 px-3.5 py-1.5 text-[11px] font-medium text-slate-950 transition hover:bg-cyan-400"
                                data-testid="maze-guide-next"
                            >
                                {guideStep + 1 >= GUIDE_STEPS.length ? '开始探索' : '下一步'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 左上 HUD */}
            <div className="pointer-events-none absolute left-3 top-3 z-20 flex max-w-[calc(100vw-1.5rem)] flex-col gap-2">
                <div className="pointer-events-auto overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-b from-black/72 to-black/45 shadow-[0_14px_40px_rgba(0,0,0,0.5)] backdrop-blur">
                    <div className="flex flex-wrap items-center gap-2 py-2 pl-2 pr-2 sm:pr-3">
                        <button
                            onClick={backToLobby}
                            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
                            title={fromIsland ? '返回开放世界' : '返回大厅'}
                            data-testid="maze-back-to-lobby"
                        >
                            <Home className="h-4 w-4" />
                        </button>
                        <button
                            onClick={backToDifficulty}
                            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
                            title="换难度"
                        >
                            <ArrowLeft className="h-4 w-4" />
                        </button>
                        <span className="rounded-md bg-cyan-400/15 px-1.5 py-0.5 font-pixel text-xs text-cyan-200">
                            {DIFFICULTIES.find((item) => item.id === difficulty)?.label}
                        </span>
                        {levelMode === 'daily' && (
                            <span
                                className="rounded-md bg-amber-400/15 px-1.5 py-0.5 font-pixel text-xs text-amber-200"
                                data-testid="maze-hud-daily"
                            >
                                每日
                            </span>
                        )}
                        <span key={coinPop} className={`flex items-center gap-1 text-sm text-amber-200 ${coinPop > 0 ? 'animate-coin-pop' : ''}`}>
                            <Coins className="h-4 w-4" /> {coins}/{totalCoins}
                        </span>
                        <span className="flex items-center gap-1 text-sm text-slate-300">
                            <Footprints className="h-4 w-4" /> {steps}
                        </span>
                        <span className="flex items-center gap-1 text-sm text-slate-300 tabular-nums">
                            <Timer className="h-4 w-4" /> {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
                        </span>
                        <span className="hidden text-xs text-slate-500 sm:inline">最短 {level?.par ?? 0} 步</span>
                        <button
                            onClick={handleReset}
                            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
                            title="回到起点（金币复原）"
                        >
                            <RefreshCw className={`h-4 w-4 ${running ? 'animate-spin' : ''}`} />
                        </button>
                    </div>
                    <div className="h-[3px] w-full bg-white/[0.06]">
                        <div
                            className="h-full bg-gradient-to-r from-amber-300 to-amber-500 transition-all duration-500"
                            style={{ width: `${totalCoins > 0 ? (coins / totalCoins) * 100 : 0}%` }}
                        />
                    </div>
                </div>

                {/* 材质主题：默认只留一个按钮，展开后才显示四种材质 */}
                {themeOpen ? (
                    <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-black/45 px-2.5 py-2 backdrop-blur">
                        <Palette className="mr-1 h-3.5 w-3.5 text-slate-400" />
                        {MAZE_THEMES.map((item) => (
                            <button
                                key={item.id}
                                onClick={() => setThemeId(item.id)}
                                title={item.hint}
                                className={`rounded-full px-2.5 py-1 text-[11px] transition ${
                                    themeId === item.id
                                        ? 'font-medium text-slate-950 shadow-[0_0_18px_rgba(255,255,255,0.25)]'
                                        : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                                }`}
                                style={themeId === item.id ? { backgroundColor: item.accent } : undefined}
                            >
                                {item.name}
                            </button>
                        ))}
                        <button
                            onClick={() => setThemeOpen(false)}
                            className="ml-auto rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                            title="收起"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                ) : (
                    <button
                        onClick={() => setThemeOpen(true)}
                        className="pointer-events-auto inline-flex items-center gap-1.5 self-start rounded-xl border border-white/10 bg-black/45 px-2.5 py-1.5 text-[11px] text-slate-300 backdrop-blur transition hover:bg-white/10 hover:text-white"
                        title="更换墙面材质"
                        data-testid="maze-theme-toggle"
                    >
                        <Palette className="h-3.5 w-3.5" />
                        材质
                    </button>
                )}

                {/* 探索式小地图：默认收起，展开后只画走过的地方 */}
                {level && (
                    <button
                        onClick={() => setMapOpen((value) => !value)}
                        className="pointer-events-auto inline-flex items-center gap-1.5 self-start rounded-xl border border-white/10 bg-black/45 px-2.5 py-1.5 text-[11px] text-slate-300 backdrop-blur transition hover:bg-white/10 hover:text-white"
                        title={mapOpen ? '收起小地图' : '展开小地图'}
                        data-testid="maze-map-toggle"
                    >
                        <Map className="h-3.5 w-3.5" />
                        地图
                    </button>
                )}
                {mapOpen && level && (
                    <div className="pointer-events-auto">
                        <Minimap level={level} state={runState} size={168} />
                    </div>
                )}
            </div>

            {/* 右上代码面板（收窄版，可折叠） */}
            {panelOpen ? (
                <div className="absolute right-3 top-3 z-20 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-white/12 bg-[#0d0b14]/92 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur">
                    <div className="flex items-center justify-between gap-1.5 border-b border-white/10 px-2.5 py-1.5">
                        <div className="min-w-0">
                            <div className="font-pixel text-xs text-cyan-200">指令面板</div>
                            <div className="truncate text-[10px] text-slate-500">写代码运行，或用方向键手动走</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                            <button
                                onClick={() => run()}
                                disabled={running}
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                                    running
                                        ? 'cursor-not-allowed bg-white/10 text-slate-400'
                                        : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                                }`}
                            >
                                <Play className="h-3.5 w-3.5" /> {running ? '执行中' : '运行'}
                            </button>
                            <button
                                onClick={() => setEditorExpanded(true)}
                                className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
                                title="放大编辑"
                                data-testid="maze-editor-expand"
                            >
                                <Maximize2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                                onClick={() => setPanelOpen(false)}
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                                title="收起指令面板（画面全给迷宫）"
                            >
                                <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    </div>
                    <CodeEditor
                        value={code}
                        onChange={setCode}
                        onRun={run}
                        height={300}
                        snippets={COMMAND_HINTS}
                    />
                    <div className="flex items-center justify-end border-t border-white/10 px-2.5 py-1.5 text-[10px] text-slate-500">
                        ↑↓←→ 可走 · Ctrl/⌘ + Enter 运行
                    </div>
                </div>
            ) : (
                <button
                    onClick={() => setPanelOpen(true)}
                    className="absolute right-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#0d0b14]/90 px-2.5 py-1.5 text-xs text-cyan-200 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur transition hover:bg-[#161225]"
                    title="展开指令面板"
                >
                    <Code2 className="h-3.5 w-3.5" />
                    指令面板
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>
            )}

            {/* 放大编辑：小窗口写代码太挤时铺开成大面板 */}
            {editorExpanded && (
                <div
                    className="absolute inset-0 z-40 flex items-center justify-center bg-black/72 p-3 backdrop-blur-sm"
                    data-testid="maze-editor-overlay"
                >
                    <div className="flex h-[min(86vh,720px)] w-[min(96vw,820px)] flex-col overflow-hidden rounded-2xl border border-cyan-300/25 bg-[#0b0a14] shadow-[0_30px_90px_rgba(0,0,0,0.65)]">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
                            <div className="flex items-center gap-2">
                                <Code2 className="h-4 w-4 text-cyan-300" />
                                <span className="font-pixel text-sm text-cyan-100">指令面板 · 放大编辑</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <button
                                    onClick={() => {
                                        setEditorExpanded(false);
                                        void run();
                                    }}
                                    disabled={running}
                                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                                        running
                                            ? 'cursor-not-allowed bg-white/10 text-slate-400'
                                            : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                                    }`}
                                    data-testid="maze-editor-run"
                                >
                                    <Play className="h-4 w-4" /> {running ? '执行中' : '运行并回到迷宫'}
                                </button>
                                <button
                                    onClick={() => setEditorExpanded(false)}
                                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                                    title="收起放大编辑"
                                    data-testid="maze-editor-collapse"
                                >
                                    <Minimize2 className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                        <div className="min-h-0 flex-1">
                            <CodeEditor
                                value={code}
                                onChange={setCode}
                                onRun={run}
                                fill
                                fontSize={15}
                                snippets={COMMAND_HINTS}
                            />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-white/10 px-3 py-1.5 text-[11px] text-slate-500">
                            <span>点上面的指令一键插入 · Tab 缩进 · Ctrl/⌘ + Enter 运行</span>
                            <span>Esc 收起</span>
                        </div>
                    </div>
                </div>
            )}

            {/* 左下：小跟班 */}
            <div className="absolute bottom-3 left-3 z-20 w-[min(74vw,318px)]">
                <div className="rounded-2xl border border-white/12 bg-gradient-to-b from-black/72 to-black/50 shadow-[0_14px_40px_rgba(0,0,0,0.5)] backdrop-blur">
                    <div className="flex items-start gap-2.5 p-2.5">
                        <button
                            onClick={() => setGizmoOpen((value) => !value)}
                            className="relative rounded-xl transition hover:brightness-125"
                            title={gizmoOpen ? '收起小跟班' : '展开小跟班'}
                            data-testid="maze-gizmo-toggle"
                        >
                            <span
                                className={`flex h-9 w-9 items-center justify-center rounded-xl border bg-white/[0.04] ${
                                    gizmoFace[hint?.mood ?? 'idle'].ring
                                }`}
                            >
                                {(() => {
                                    const Icon = gizmoFace[hint?.mood ?? 'idle'].icon;
                                    return <Icon className="h-4 w-4" />;
                                })()}
                            </span>
                            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-ping rounded-full bg-cyan-300/70" />
                            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-cyan-300" />
                        </button>
                        {gizmoOpen && (
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                                <span className="font-pixel text-[11px] text-slate-200">小跟班</span>
                            </div>
                            <p className={`mt-1 text-xs leading-5 ${gizmoFace[hint?.mood ?? 'idle'].text}`}>
                                {hint?.text ?? '我在你右前方，别把我忘了'}
                            </p>
                        </div>
                        )}
                    </div>
                    {gizmoOpen && (
                        <button
                            onClick={() => setLeading((value) => !value)}
                            className={`mx-2.5 mb-2.5 flex w-[calc(100%-1.25rem)] items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] transition ${
                                leading
                                    ? 'border-amber-300/40 bg-amber-400/15 text-amber-100'
                                    : 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10'
                            }`}
                        >
                            <Compass className="h-3.5 w-3.5" />
                            {leading ? '带路：开 · 金币方向有箭头' : '带路：关 · 让小弟闭嘴'}
                        </button>
                    )}
                </div>
            </div>

            {/* 底部提示 */}
            {message && (
                <div className="pointer-events-none absolute bottom-[8.6rem] left-1/2 z-20 w-[min(92vw,560px)] -translate-x-1/2 md:bottom-4 md:w-[min(46vw,520px)]">
                    <div
                        className={`rounded-2xl border px-4 py-2.5 text-center text-sm backdrop-blur ${
                            message.tone === 'error'
                                ? 'border-rose-400/40 bg-rose-950/70 text-rose-100'
                                : message.tone === 'ok'
                                  ? 'border-emerald-400/40 bg-emerald-950/70 text-emerald-100'
                                  : 'border-white/10 bg-black/60 text-slate-200'
                        }`}
                    >
                        {message.text}
                    </div>
                </div>
            )}

            {/* 陷阱门答题 */}
            {quiz && (
                <div
                    className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
                    data-testid="maze-quiz"
                >
                    <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-rose-400/30 bg-[#120a10] shadow-[0_30px_90px_rgba(244,63,94,0.25)]">
                        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
                            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300">
                                <ShieldQuestion className="h-5 w-5" />
                            </span>
                            <div>
                                <div className="flex items-center gap-2">
                                    <span className="font-pixel text-lg text-rose-200">陷阱门</span>
                                    <span
                                        className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-200"
                                        data-testid="maze-quiz-tier"
                                    >
                                        {QUIZ_TIER_LABEL[quiz.question.tier]}
                                    </span>
                                </div>
                                <div className="text-xs text-slate-400">这不是出口。答对这道 Python 题才放你回迷宫。</div>
                            </div>
                        </div>
                        <div className="space-y-4 px-5 py-5">
                            <p className="text-sm text-slate-100">{quiz.question.prompt}</p>
                            {quiz.question.code && (
                                <pre className="overflow-x-auto rounded-xl bg-black/60 px-4 py-3 font-mono text-[13px] leading-6 text-amber-100">
                                    {quiz.question.code}
                                </pre>
                            )}
                            <div className="grid gap-2">
                                {quiz.question.options.map((option, index) => {
                                    const wrong = quiz.wrong.includes(index);
                                    return (
                                        <button
                                            key={option}
                                            onClick={() => answerQuiz(index)}
                                            data-testid={`maze-quiz-option-${index}`}
                                            className={`rounded-xl border px-4 py-2.5 text-left text-sm transition ${
                                                wrong
                                                    ? 'border-rose-400/50 bg-rose-500/10 text-rose-200 line-through'
                                                    : 'border-white/10 bg-white/5 text-slate-200 hover:border-cyan-300/40 hover:bg-white/10'
                                            }`}
                                        >
                                            <span className="mr-2 font-mono text-xs text-slate-500">
                                                {String.fromCharCode(65 + index)}
                                            </span>
                                            {option}
                                        </button>
                                    );
                                })}
                            </div>
                            {quiz.wrong.length > 0 && (
                                <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs leading-6 text-amber-100">
                                    {quiz.question.explain}
                                </div>
                            )}
                            <button
                                onClick={() => finishQuiz('abort')}
                                className="w-full rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-400 transition hover:bg-white/5"
                            >
                                放弃这局，回到起点重来
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 通关 */}
            {result && (
                <div
                    className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
                    data-testid="maze-result"
                >
                    <div className="w-full max-w-md overflow-hidden rounded-3xl border border-amber-300/30 bg-[#100d08] p-6 text-center shadow-[0_30px_90px_rgba(251,191,36,0.25)]">
                        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
                            <Trophy className="h-7 w-7" />
                        </span>
                        <div className="mt-3 font-pixel text-2xl text-amber-200">找到出口了</div>
                        <div className="mt-1 text-lg text-amber-300">
                            {Array.from({ length: 3 }, (_, index) => (
                                <span
                                    key={index}
                                    className={`inline-block ${index < stars ? 'animate-star-pop' : ''}`}
                                    style={{ animationDelay: `${0.25 + index * 0.22}s` }}
                                >
                                    {index < stars ? '★' : '☆'}
                                </span>
                            ))}
                        </div>
                        <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                            <div className="rounded-xl bg-white/5 py-2">
                                <div className="text-xs text-slate-400">金币</div>
                                <div className="text-amber-200">
                                    {result.coins}/{totalCoins}
                                </div>
                            </div>
                            <div className="rounded-xl bg-white/5 py-2">
                                <div className="text-xs text-slate-400">步数</div>
                                <div className="text-slate-100">{result.steps}</div>
                            </div>
                            <div className="rounded-xl bg-white/5 py-2">
                                <div className="text-xs text-slate-400">用时</div>
                                <div className="text-slate-100">{result.seconds}s</div>
                            </div>
                        </div>

                        {/* 这一趟练到了什么：比「答对几道」更有学习价值 */}
                        <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-400">本局答题</span>
                                <span className="text-slate-200">
                                    {quizStats.correct}/{quizStats.asked} 题
                                    {quizStats.asked === 0 && <span className="text-slate-500">（这趟没遇到陷阱门）</span>}
                                </span>
                            </div>
                            {reward && (
                                <div className="mt-2 flex items-center justify-between text-xs">
                                    <span className="text-slate-400">站内奖励</span>
                                    <span className="flex items-center gap-2">
                                        <span className="text-emerald-300">+{reward.xp} XP</span>
                                        <span className="text-amber-300">+{reward.coins} 金币</span>
                                    </span>
                                </div>
                            )}
                            {masteryRows.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1">
                                    {masteryRows.slice(0, 6).map((row) => (
                                        <span
                                            key={row.id}
                                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                                                row.tier === 'weak'
                                                    ? 'bg-rose-500/15 text-rose-200'
                                                    : row.tier === 'mastered'
                                                      ? 'bg-emerald-500/15 text-emerald-200'
                                                      : 'bg-white/10 text-slate-300'
                                            }`}
                                        >
                                            {row.title} {row.correct}/{row.attempts}
                                        </span>
                                    ))}
                                </div>
                            )}
                            {reviewTitles.length > 0 && (
                                <div className="mt-2 text-[11px] leading-5 text-amber-100/80">
                                    下次优先复习：{reviewTitles.join('、')}
                                </div>
                            )}
                        </div>

                        <div className="mt-5 flex flex-col gap-2">
                            <button
                                onClick={() => {
                                    handleReset();
                                    setCode(STARTER_CODE);
                                    setReward(null);
                                }}
                                className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-medium text-slate-950 transition hover:bg-amber-300"
                            >
                                再走一次
                            </button>
                            <button
                                onClick={backToDifficulty}
                                className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-200 transition hover:bg-white/5"
                            >
                                换个难度
                            </button>
                            <button
                                onClick={backToLobby}
                                data-testid="maze-result-back"
                                className="rounded-xl px-4 py-2 text-xs text-slate-400 transition hover:text-slate-200"
                            >
                                返回大厅
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </main>
    );
}
