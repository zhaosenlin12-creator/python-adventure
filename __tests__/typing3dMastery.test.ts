import {
    buildWeakReview,
    emptyMasteryStore,
    loadMastery,
    masteryAccuracy,
    masteryTier,
    MASTERY_KEY,
    recordAttempt,
    saveMastery,
    weakKnowledgeIds,
} from "@/lib/typing3d/mastery";
import type { Typing3DItem } from "@/lib/typing3d/types";

const item = (partial: Partial<Typing3DItem> & { text: string }): Typing3DItem => ({
    kind: "en",
    tier: 1,
    ...partial,
});

/** 造一个假的 localStorage。 */
function fakeStorage(): Storage {
    const map = new Map<string, string>();
    return {
        get length() {
            return map.size;
        },
        clear: () => map.clear(),
        getItem: (key: string) => map.get(key) ?? null,
        key: (index: number) => Array.from(map.keys())[index] ?? null,
        removeItem: (key: string) => {
            map.delete(key);
        },
        setItem: (key: string, value: string) => {
            map.set(key, value);
        },
    } as Storage;
}

describe("3D 打字知识点掌握度", () => {
    test("记录一次作答，正确率跟着涨", () => {
        let store = emptyMasteryStore();
        store = recordAttempt(store, "py-def", true, 100);
        store = recordAttempt(store, "py-def", true, 200);
        expect(store["py-def"].attempts).toBe(2);
        expect(store["py-def"].correct).toBe(2);
        expect(masteryAccuracy(store["py-def"])).toBe(1);
    });

    test("答错会断掉连击", () => {
        let store = emptyMasteryStore();
        store = recordAttempt(store, "typing-en-word", true, 1);
        store = recordAttempt(store, "typing-en-word", true, 2);
        expect(store["typing-en-word"].streak).toBe(2);
        store = recordAttempt(store, "typing-en-word", false, 3);
        expect(store["typing-en-word"].streak).toBe(0);
        expect(store["typing-en-word"].correct).toBe(2);
    });

    test("档位随正确率和连击变化", () => {
        expect(masteryTier(undefined)).toBe("new");
        let store = emptyMasteryStore();
        store = recordAttempt(store, "py-for", false, 1);
        expect(masteryTier(store["py-for"])).toBe("weak");
        store = recordAttempt(store, "py-for", true, 2);
        store = recordAttempt(store, "py-for", true, 3);
        expect(masteryTier(store["py-for"])).toBe("fair");
        // 全对且连击到 3，才算精通。
        let clean = emptyMasteryStore();
        for (let step = 1; step <= 3; step += 1) {
            clean = recordAttempt(clean, "py-while", true, step);
        }
        expect(masteryTier(clean["py-while"])).toBe("mastered");
    });

    test("recordAttempt 不修改原来的记录表", () => {
        const store = emptyMasteryStore();
        const next = recordAttempt(store, "py-if", true, 1);
        expect(store["py-if"]).toBeUndefined();
        expect(next["py-if"].attempts).toBe(1);
    });

    test("只有生疏和入门的知识点算薄弱", () => {
        let store = emptyMasteryStore();
        store = recordAttempt(store, "weak-one", false, 1);
        store = recordAttempt(store, "fair-one", false, 2);
        store = recordAttempt(store, "fair-one", true, 3);
        const weak = weakKnowledgeIds(store);
        expect(weak).toContain("weak-one");
        expect(weak).toContain("fair-one");
    });

    test("定向复习只挑薄弱知识点的题", () => {
        let store = emptyMasteryStore();
        store = recordAttempt(store, "typing-en-word", false, 1);
        const items = [
            item({ text: "apple", kind: "en" }),
            item({ text: "banana", kind: "en" }),
            item({ text: "def add(a, b):", kind: "code" }),
        ];
        const review = buildWeakReview(items, store);
        expect(review.length).toBeGreaterThan(0);
        expect(review.every((question) => question.item.kind === "en")).toBe(true);
    });

    test("没有薄弱点时不出定向复习", () => {
        expect(buildWeakReview([item({ text: "apple" })], emptyMasteryStore())).toHaveLength(0);
    });

    test("掌握度能存进 localStorage 再读回来", () => {
        const storage = fakeStorage();
        let store = emptyMasteryStore();
        store = recordAttempt(store, "py-class", true, 1);
        store = recordAttempt(store, "py-class", false, 2);
        saveMastery(store, storage);
        const loaded = loadMastery(storage);
        expect(loaded["py-class"].attempts).toBe(2);
        expect(loaded["py-class"].correct).toBe(1);
        expect(storage.getItem(MASTERY_KEY)).toContain("py-class");
    });

    test("存档坏了就当空的，不让游戏崩", () => {
        const storage = fakeStorage();
        storage.setItem(MASTERY_KEY, "{ 不是 JSON");
        expect(loadMastery(storage)).toEqual({});
        storage.setItem(MASTERY_KEY, '{"py-def":{"attempts":"x"}}');
        expect(loadMastery(storage)).toEqual({});
    });
});
