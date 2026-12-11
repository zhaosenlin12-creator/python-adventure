/**
 * 3D 迷宫的知识点表。
 *
 * 迷宫里的每一道陷阱门题都对应一个 Python 知识点，
 * 这里把「题 id」翻译成「这个孩子该掌握什么」，
 * 结算页据此告诉玩家这一趟到底练到了什么，而不只是「答对了几道」。
 */

export interface MazeKnowledge {
    /** 知识点 id，和题库里的题 id 一一对应 */
    id: string;
    /** 短标题，例如「缩进」 */
    title: string;
    /** 一句话说明这个知识点在讲什么 */
    tip: string;
}

export const MAZE_KNOWLEDGE: readonly MazeKnowledge[] = [
    {
        id: 'indent',
        title: '缩进',
        tip: 'Python 用缩进表示「这行属于上面那块」，不缩进会直接报 IndentationError。',
    },
    {
        id: 'indent-width',
        title: '缩进宽度',
        tip: '同一段代码里缩进要一致，习惯用 4 个空格，别混用 Tab 和空格。',
    },
    {
        id: 'repeat',
        title: 'for 循环次数',
        tip: 'for i in range(3) 会把 0、1、2 交给 i，循环体一共执行 3 次。',
    },
    {
        id: 'range2',
        title: 'range 的起止',
        tip: 'range(2, 5) 包含 2、不包含 5，所以拿到 2、3、4。',
    },
    {
        id: 'range-zero',
        title: '空区间',
        tip: 'range(0) 一个数都不给，循环体一次也不会执行。',
    },
    {
        id: 'range-step',
        title: 'range 步长',
        tip: 'range(0, 10, 2) 每次跳 2，得到 0、2、4、6、8。',
    },
    {
        id: 'print',
        title: '输出',
        tip: 'print() 会把括号里的东西打印出来，引号只是告诉 Python「这是一段文字」。',
    },
    {
        id: 'comment',
        title: '注释',
        tip: '# 后面整行都被忽略，用来写给人看的说明。',
    },
    {
        id: 'variable',
        title: '变量',
        tip: 'name = "Tom" 把字符串存进 name，print(name) 打印的是变量的值。',
    },
    {
        id: 'equal',
        title: '赋值与比较',
        tip: '一个 = 是赋值，两个 == 才是比较是否相等。',
    },
    {
        id: 'string-quote',
        title: '字符串',
        tip: '一段文字要用单引号或双引号包起来，比如 "maze"。',
    },
    {
        id: 'concat',
        title: '字符串拼接',
        tip: '+ 可以把两段文字接起来，加号两边都得是字符串才不会报错。',
    },
    {
        id: 'call-parens',
        title: '函数调用',
        tip: '函数名后面加括号才是调用，只写名字等于把函数本身拿来引用。',
    },
    {
        id: 'list-index',
        title: '列表下标',
        tip: '下标从 0 开始数，a[0] 是第一个元素。',
    },
    {
        id: 'len',
        title: '长度',
        tip: 'len() 数出元素个数，len("maze") 是 4。',
    },
    {
        id: 'if-colon',
        title: '条件语句',
        tip: 'if 结尾的冒号不能漏，下一行要缩进。',
    },
    {
        id: 'bool',
        title: '真假判断',
        tip: '非零数字就是真，0 和空字符串是假。',
    },
    {
        id: 'arithmetic',
        title: '算术运算',
        tip: '+ - * / 是四则运算，/ 得到的是小数，要整数结果可以用 //。',
    },
];

const BY_ID = new Map(MAZE_KNOWLEDGE.map((item) => [item.id, item]));

/** 查知识点；题库里出现但表里没有的题，返回 undefined 不影响主流程。 */
export function mazeKnowledgeFor(id: string): MazeKnowledge | undefined {
    return BY_ID.get(id);
}

/** 兜底标题：表里没有的题至少还能显示题目 id。 */
export function mazeKnowledgeTitle(id: string): string {
    return BY_ID.get(id)?.title ?? id;
}
