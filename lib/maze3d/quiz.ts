/**
 * 3D 编程迷宫 —— Python 语法练习题
 *
 * 玩家踩错陷阱门时抽一道题，答对才被放回迷宫。
 * 题库只用「一眼能看出对错」的小题，覆盖缩进、range、变量、字符串、
 * 调用与括号这些真正会绊倒初学者（尤其是小学生）的点。
 *
 * 题库按三档分级：入门 / 进阶 / 挑战，对应迷宫的简单 / 中等 / 困难。
 * 抽题时会先看掌握度：最近答错、或者一直没练明白的知识点优先出现。
 */

export type QuizTier = 'beginner' | 'intermediate' | 'challenge';

/** 三档题目的展示名，难度选择页和结算页都会用到。 */
export const QUIZ_TIER_LABEL: Record<QuizTier, string> = {
    beginner: '入门',
    intermediate: '进阶',
    challenge: '挑战',
};

export interface QuizQuestion {
    id: string;
    /** 这道题属于哪一档 */
    tier: QuizTier;
    prompt: string;
    code?: string;
    options: string[];
    answer: number;
    explain: string;
}

export const PYTHON_QUIZ: readonly QuizQuestion[] = [
    {
        id: 'indent',
        tier: 'beginner',
        prompt: 'Python 里 for 循环下面那一行必须怎么写？',
        code: 'for i in range(3):\n    move()',
        options: ['向右缩进', '顶格顶在最左边', '行尾加一个分号', '用大括号包起来'],
        answer: 0,
        explain: 'Python 用缩进表示「这一行属于上面的循环」，不缩进就会报 IndentationError。',
    },
    {
        id: 'repeat',
        tier: 'intermediate',
        prompt: '这段代码会让角色前进几步？',
        code: 'for i in range(3):\n    move()',
        options: ['3 步', '1 步', '4 步', '0 步'],
        answer: 0,
        explain: 'range(3) 依次给出 0、1、2 三个数，循环体执行 3 次，所以走 3 步。',
    },
    {
        id: 'print',
        tier: 'beginner',
        prompt: 'print("Hi") 会输出什么？',
        options: ['Hi', '"Hi"', 'print("Hi")', '什么都不输出'],
        answer: 0,
        explain: '引号只是告诉 Python「这里是一段文字」，打印的时候引号本身不会印出来。',
    },
    {
        id: 'range2',
        tier: 'intermediate',
        prompt: 'range(2, 5) 会依次给出哪些数字？',
        options: ['2、3、4', '2、3、4、5', '3、4、5', '2、5'],
        answer: 0,
        explain: 'range 包含起点、不包含终点：从 2 开始，到 5 之前停，所以是 2、3、4。',
    },
    {
        id: 'comment',
        tier: 'beginner',
        prompt: 'Python 里写注释用哪个符号？',
        options: ['#', '//', '<!--', '--'],
        answer: 0,
        explain: '# 后面的一整行都会被 Python 忽略，用来写给人看的说明。',
    },
    {
        id: 'variable',
        tier: 'beginner',
        prompt: '运行后打印出来的是什么？',
        code: 'name = "Tom"\nprint(name)',
        options: ['Tom', 'name', '"Tom"', '报错'],
        answer: 0,
        explain: 'name 是变量名，存着字符串 "Tom"，print(name) 打印的是变量的值。',
    },
    {
        id: 'equal',
        tier: 'intermediate',
        prompt: '判断两个值「是否相等」要用哪个符号？',
        options: ['==', '=', '===', 'eq'],
        answer: 0,
        explain: '一个 = 是赋值（把值放进变量），两个 == 才是比较是否相等。',
    },
    {
        id: 'string-quote',
        tier: 'beginner',
        prompt: '在 Python 里，一段文字（字符串）必须用什么包起来？',
        options: ['引号', '圆括号', '方括号', '什么都不用'],
        answer: 0,
        explain: '字符串要用单引号或双引号包住，比如 "maze" 或 \'maze\'。',
    },
    {
        id: 'call-parens',
        tier: 'beginner',
        prompt: 'turn_left 和 turn_left() 有什么区别？',
        options: [
            '加括号才是真的执行转弯',
            '加括号只是写个名字，不会执行',
            '两者完全一样',
            '加括号表示转向右边',
        ],
        answer: 0,
        explain: '函数名后面加上括号才叫「调用」，才会真的执行；只写名字等于把函数本身拿来引用。',
    },
    {
        id: 'range-zero',
        tier: 'intermediate',
        prompt: '这段代码执行几次循环？',
        code: 'for i in range(0):\n    move()',
        options: ['0 次', '1 次', '2 次', '一直循环不停'],
        answer: 0,
        explain: 'range(0) 一个数都不给，循环体一次也不会执行。',
    },
    {
        id: 'list-index',
        tier: 'challenge',
        prompt: 'a[0] 的值是多少？',
        code: 'a = [1, 2, 3]\nprint(a[0])',
        options: ['1', '2', '3', '报错'],
        answer: 0,
        explain: 'Python 的下标从 0 开始数，所以 a[0] 是第一个元素 1。',
    },
    {
        id: 'len',
        tier: 'intermediate',
        prompt: 'print(len("maze")) 输出什么？',
        options: ['4', '5', 'maze', '报错'],
        answer: 0,
        explain: 'len() 数的是字符个数，m-a-z-e 一共 4 个字符。',
    },
    {
        id: 'if-colon',
        tier: 'intermediate',
        prompt: '下面哪一行是合法的 Python？',
        options: ['if x > 3:', 'if x > 3', 'if (x > 3)', 'IF x > 3:'],
        answer: 0,
        explain: 'if 语句以冒号结尾；Python 关键字必须小写，条件外面也不需要额外括号。',
    },
    {
        id: 'arithmetic',
        tier: 'intermediate',
        prompt: '最后 y 是多少？',
        code: 'x = 3\ny = x + 2',
        options: ['5', '3', '2', '"32"'],
        answer: 0,
        explain: 'x 是数字 3，3 + 2 = 5，所以 y 是 5。',
    },
    {
        id: 'bool',
        tier: 'beginner',
        prompt: 'Python 里「真」的标准写法是？',
        options: ['True', 'true', 'TRUE', 'yes'],
        answer: 0,
        explain: 'Python 的布尔值只有 True 和 False，首字母必须大写。',
    },
    {
        id: 'range-step',
        tier: 'challenge',
        prompt: 'range(5, 0, -1) 的第一个数字是几？',
        options: ['5', '4', '1', '0'],
        answer: 0,
        explain: 'range(起点, 终点, 步长)，起点 5 会先给出，然后 4、3、2、1。',
    },
    {
        id: 'concat',
        tier: 'intermediate',
        prompt: 'print("2" + "3") 输出什么？',
        options: ['23', '5', '报错', '"23"'],
        answer: 0,
        explain: '两个带引号的东西是文字，加号会把它们首尾拼起来，得到 "23"。',
    },
    {
        id: 'indent-width',
        tier: 'challenge',
        prompt: '关于缩进的空格数，下面哪种说法对？',
        options: [
            '同一段代码里保持一致就行，习惯上用 4 个空格',
            '必须正好 8 个空格',
            '必须用 Tab 键，不能用空格',
            'Python 不需要缩进',
        ],
        answer: 0,
        explain: 'Python 只要求同一个代码块里的缩进一致，社区习惯是 4 个空格。',
    },
];

export interface PickQuizOptions {
    /** 只想在这一档里抽（入门 / 进阶 / 挑战） */
    tier?: QuizTier;
    /** 薄弱知识点：这些题会被优先抽到 */
    prioritize?: readonly string[];
    /** 本局已经抽过的题，尽量不重复 */
    exclude?: readonly string[];
}

/**
 * 抽一道题。
 *
 * 优先级：薄弱知识点 → 本档没做过的题 → 全题库兜底。
 * 同一个 seed 永远抽到同一题，方便复盘和测试。
 */
export function pickQuiz(seed: number, options: PickQuizOptions = {}): QuizQuestion {
    const { tier, prioritize = [], exclude = [] } = options;
    const pick = (list: readonly QuizQuestion[]) => list[Math.abs(Math.trunc(seed)) % list.length];

    const unused = PYTHON_QUIZ.filter((question) => !exclude.includes(question.id));
    const base = unused.length > 0 ? unused : PYTHON_QUIZ;

    // 1. 薄弱知识点优先：同一档里先抽还没掌握的
    const weak = base.filter(
        (question) => prioritize.includes(question.id) && (!tier || question.tier === tier),
    );
    if (weak.length > 0) return pick(weak);

    // 2. 该档里还没抽过的
    const tiered = tier ? base.filter((question) => question.tier === tier) : base;
    if (tiered.length > 0) return pick(tiered);

    // 3. 兜底：全题库（比如某一档做完了）
    return pick(base);
}

/** 迷宫难度 → 题目档位 */
export const DIFFICULTY_QUIZ_TIER = {
    easy: 'beginner',
    medium: 'intermediate',
    hard: 'challenge',
} as const;
