/**
 * 3D 打字的「知识点」系统。
 *
 * 每一关的题目都对应一个知识点：
 * - 代码类题目会认出里面的 Python 关键字（def / for / if …），给一条真正能用的 Python 提示；
 * - 中文、英文、符号题给的是打字技能提示（拼音输入、盲打、符号键位）。
 *
 * 结算界面会把当天练过的知识点汇总成一张「学习卡」，
 * 让玩家知道这一趟到底练到了什么，而不只是「答对了几道」。
 */

import type { Typing3DItem, Typing3DKind } from "./types";

export type KnowledgeCategory = "python" | "typing";

export interface KnowledgePoint {
    /** 稳定 id，同一个知识点在多关里共用一个 id。 */
    id: string;
    /** 展示用的短标题，例如「for 循环」。 */
    title: string;
    category: KnowledgeCategory;
    /** 一句话说明。 */
    tip: string;
    /** 可选的代码示例。 */
    sample?: string;
}

/** Python 关键字 → 知识点。命中顺序即优先级。 */
const PYTHON_RULES: Array<{
    id: string;
    test: RegExp;
    title: string;
    tip: string;
    sample: string;
}> = [
    {
        id: "py-def",
        test: /\bdef\b/,
        title: "函数定义",
        tip: "def 用来定义函数，函数体要缩进。写代码时记得 def 后面紧跟一个空格。",
        sample: "def add(a, b):\n    return a + b",
    },
    {
        id: "py-class",
        test: /\bclass\b/,
        title: "类与对象",
        tip: "class 定义一个类，缩进的代码属于这个类的方法。",
        sample: "class Dino:\n    def speak(self):\n        return '吼'",
    },
    {
        id: "py-for",
        test: /\bfor\b/,
        title: "for 循环",
        tip: "for 后面跟「变量 in 可迭代对象」，冒号结尾，下一行必须缩进。",
        sample: "for egg in eggs:\n    print(egg)",
    },
    {
        id: "py-while",
        test: /\bwhile\b/,
        title: "while 循环",
        tip: "while 靠条件控制，条件为真就重复，别忘了让条件最终变假。",
        sample: "while hp > 0:\n    hp -= 5",
    },
    {
        id: "py-if",
        test: /\b(elif|if|else)\b/,
        title: "条件判断",
        tip: "if / elif / else 的冒号不能漏，后面要缩进。",
        sample: "if hp < 30:\n    print('撤退')",
    },
    {
        id: "py-import",
        test: /\b(import|from)\b/,
        title: "导入模块",
        tip: "import 后面是模块名，from ... import ... 取模块里的某个东西。",
        sample: "import random\nfrom math import pi",
    },
    {
        id: "py-return",
        test: /\breturn\b/,
        title: "返回值",
        tip: "return 把结果送回调用处，函数里没有 return 就默认返回 None。",
        sample: "def dist(a, b):\n    return abs(a - b)",
    },
    {
        id: "py-print",
        test: /\bprint\b/,
        title: "输出",
        tip: "print 是最常用的调试手段，括号里放要显示的内容。",
        sample: "print('恐龙谷')",
    },
    {
        id: "py-lambda",
        test: /\blambda\b/,
        title: "匿名函数",
        tip: "lambda 写一行的小函数：lambda 参数: 返回值。",
        sample: "square = lambda n: n * n",
    },
    {
        id: "py-try",
        test: /\b(try|except|finally)\b/,
        title: "异常处理",
        tip: "try 包住可能出错的代码，except 接住异常，程序就不会直接崩。",
        sample: "try:\n    print(int('x'))\nexcept ValueError:\n    print('不是数字')",
    },
    {
        id: "py-fstring",
        test: /f["']/,
        title: "f-string",
        tip: "f\"...{变量}...\" 是最顺手的字符串拼接方式。",
        sample: 'name = "小砾"\nprint(f"你好，{name}")',
    },
    {
        id: "py-list",
        test: /\[\s*\d/,
        title: "列表",
        tip: "列表用 [] 创建，元素之间用逗号分隔，索引从 0 开始。",
        sample: "eggs = [1, 2, 3]\nprint(eggs[0])",
    },
    {
        id: "py-dict",
        test: /\{[:"']/,
        title: "字典",
        tip: "字典存「键: 值」，用方括号取值，键不存在会报错，用 get() 更安全。",
        sample: "armor = {'头': 3}\nprint(armor.get('尾', 0))",
    },
];

/** 打字技能类知识点：按题目类型 + 难度分层。 */
function typingKnowledge(item: Typing3DItem): KnowledgePoint {
    const kind = item.kind;
    const tier = item.tier;
    if (kind === "zh"){
        if (tier === 1){
            return {
                id: "typing-zh-short",
                title: "中文短词拼音",
                category: "typing",
                tip: "短词拼音最练手感：先想声母再想韵母，整词一口气打完，不要中途换拼音。",
            };
        }
        if (tier === 2){
            return {
                id: "typing-zh-phrase",
                title: "中文词组拼音",
                category: "typing",
                tip: "词组按意群断句，一口气打完一个词组再换气，比一个字一个字敲快得多。",
            };
        }
        return {
            id: "typing-zh-sentence",
            title: "中文长句拼音",
            category: "typing",
            tip: "长句考验的是节奏：按意群连打，遇到长韵母（iu / uang）手指要提前到位。",
        };
    }
    if (kind === "en"){
        if (tier === 1){
            return {
                id: "typing-en-word",
                title: "英文单词盲打",
                category: "typing",
                tip: "单词盲打靠的是指法记忆：左手 ASDF、右手 JKL;，眼睛只看下一个词。",
            };
        }
        if (tier === 2){
            return {
                id: "typing-en-phrase",
                title: "英文短语",
                category: "typing",
                tip: "短语要注意空格和大小写：逗号后面的第一个字母通常要大写。",
            };
        }
        return {
            id: "typing-en-sentence",
            title: "英文长句与标点",
            category: "typing",
            tip: "长句里撇号（'）、连字符（-）和句号是最容易漏的，手指要提前准备。",
        };
    }
    if (kind === "sym"){
        const hasDigit = /[0-9]/.test(item.text);
        if (hasDigit){
            return {
                id: "typing-sym-digit",
                title: "数字键位",
                category: "typing",
                tip: "数字都在上排：右手食指和无名指管 7 8 9 和 4 5 6，左手管 1 2 3。",
            };
        }
        return {
            id: "typing-sym-punct",
            title: "符号键位",
            category: "typing",
            tip: "符号是数字键的「第二个身份」：Shift + 数字就是 ! @ # $ %，手别离开 home 行。",
        };
    }
    return {
        id: "typing-code",
        title: "代码片段盲打",
        category: "typing",
        tip: "代码最练括号和符号：圆括号、方括号、花括号要成对出现，敲之前先在脑子里配好对。",
    };
}

/** 这一题对应哪个知识点。 */
export function knowledgeFor(item: Typing3DItem): KnowledgePoint {
    // 只有代码题才去认 Python 关键字；符号练习不是 Python，别硬套
    if (item.kind === "code"){
        for (const rule of PYTHON_RULES){
            if (rule.test.test(item.text)){
                return {
                    id: rule.id,
                    title: rule.title,
                    category: "python",
                    tip: rule.tip,
                    sample: rule.sample,
                };
            }
        }
    }
    return typingKnowledge(item);
}

/** 一次统计里出现过的知识点。 */
export interface KnowledgeSummary extends KnowledgePoint {
    /** 出现了几关。 */
    count: number;
}

/**
 * 把一串题目汇总成知识点清单。
 *
 * 顺序：先按出现次数从多到少，同次数按第一次出现的先后排，
 * 这样「今天练得最多的」会排在最上面。
 */
export function summarizeKnowledge(items: Typing3DItem[]): KnowledgeSummary[] {
    const map = new Map<string, KnowledgeSummary>();
    const order: string[] = [];
    for (const item of items){
        const point = knowledgeFor(item);
        const existing = map.get(point.id);
        if (existing){
            existing.count += 1;
        } else {
            map.set(point.id, { ...point, count: 1 });
            order.push(point.id);
        }
    }
    return order
        .map((id) => map.get(id) as KnowledgeSummary)
        .sort((left, right) => right.count - left.count);
}

/** 题目的类型中文名。 */
export const KIND_LABEL: Record<Typing3DKind, string> = {
    zh: "中文",
    en: "英文",
    code: "代码",
    sym: "符号",
};
