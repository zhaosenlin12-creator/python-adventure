import { knowledgeFor, summarizeKnowledge } from "@/lib/typing3d/knowledge";
import type { Typing3DItem } from "@/lib/typing3d/types";

const item = (partial: Partial<Typing3DItem> & { text: string }): Typing3DItem => ({
    kind: "en",
    tier: 1,
    ...partial,
});

describe("3D 打字知识点", () => {
    test("代码题能认出 Python 关键字", () => {
        const point = knowledgeFor(item({ text: "def add(a, b):", kind: "code", tier: 2 }));
        expect(point.category).toBe("python");
        expect(point.title).toBe("函数定义");
        expect(point.tip).toContain("def");
    });

    test("for / if / class 各有各的知识点", () => {
        expect(knowledgeFor(item({ text: "for i in range(3):", kind: "code" })).title).toBe("for 循环");
        expect(knowledgeFor(item({ text: "if x > 1:", kind: "code" })).title).toBe("条件判断");
        expect(knowledgeFor(item({ text: "class Dino:", kind: "code" })).title).toBe("类与对象");
        expect(knowledgeFor(item({ text: "import random", kind: "code" })).title).toBe("导入模块");
    });

    test("认不出关键字的代码题退回打字技能提示", () => {
        const point = knowledgeFor(item({ text: "transposeMatrix(matrix", kind: "code" }));
        expect(point.category).toBe("typing");
        expect(point.title).toBe("代码片段盲打");
    });

    test("中文 / 英文 / 符号按难度分层给提示", () => {
        expect(knowledgeFor(item({ text: "那时候", kind: "zh", tier: 1 })).title).toBe("中文短词拼音");
        expect(knowledgeFor(item({ text: "又舒服又漂亮", kind: "zh", tier: 2 })).title).toBe("中文词组拼音");
        expect(knowledgeFor(item({ text: "On Saturdays", kind: "en", tier: 3 })).title).toBe("英文长句与标点");
        expect(knowledgeFor(item({ text: "1232123212", kind: "sym", tier: 3 })).title).toBe("数字键位");
        expect(knowledgeFor(item({ text: "()[]{}", kind: "sym", tier: 2 })).title).toBe("符号键位");
    });

    test("汇总时按出现次数排序，并统计每个知识点练了几关", () => {
        const summary = summarizeKnowledge([
            item({ text: "def a():", kind: "code" }),
            item({ text: "for i in x:", kind: "code" }),
            item({ text: "def b():", kind: "code" }),
        ]);
        expect(summary[0].id).toBe("py-def");
        expect(summary[0].count).toBe(2);
        expect(summary[1].id).toBe("py-for");
        expect(summary[1].count).toBe(1);
    });

    test("同一个知识点不会重复出现在汇总里", () => {
        const summary = summarizeKnowledge([
            item({ text: "def a():", kind: "code" }),
            item({ text: "def b():", kind: "code" }),
            item({ text: "def c():", kind: "code" }),
        ]);
        expect(summary).toHaveLength(1);
        expect(summary[0].count).toBe(3);
    });
});
