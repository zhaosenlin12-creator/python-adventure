/**
 * 恐龙大世界 · Python 学习内容
 *
 * 「爷爷的野外终端」里的三块内容：
 * - PY_CARDS      速查表：知识点卡片（代码 + 一句话解释）
 * - PY_QUESTIONS  题库：判断输出 / 填空，3 选 1
 * - SPECIES_PY    每种恐龙对应一张速查表卡片和一道专属题
 *
 * 这个文件是纯数据 + 纯函数，不碰 three.js，也不碰 DOM，方便单独测。
 */

/* ============================================================
   速查表：知识点卡片
============================================================ */

export const PY_CARDS = [
    {
        id: "vars",
        topic: "变量与类型",
        code: 'name = "小砾"\nage = 12\nprint(type(name), type(age))',
        note: "Python 不需要声明类型，赋值时自动确定。name 是 str，age 是 int。",
    },
    {
        id: "arith",
        topic: "算术运算",
        code: "print(2 ** 3)   # 幂\nprint(7 // 2)  # 整除\nprint(7 % 2)   # 取余\nprint(7 / 2)   # 真除，得到小数",
        note: "** 是幂运算，// 是整除，% 取余，/ 永远返回浮点数。",
    },
    {
        id: "str",
        topic: "字符串",
        code: 's = "恐龙谷"\nprint(s[0])     # 第 1 个字符\nprint(s[-1])    # 最后 1 个字符\nprint(len(s))   # 字符个数',
        note: "下标从 0 开始，-1 表示从末尾数。len() 对中文也算「一个字一个字符」。",
    },
    {
        id: "fstring",
        topic: "f-string 格式化",
        code: 'name = "赤吼"\nprint(f"{name}今年 12 岁")\nprint(f"{3.14159:.2f}")',
        note: "f\"...\" 是最常用的字符串拼接方式，冒号后面可以写精度等格式。",
    },
    {
        id: "list",
        topic: "列表",
        code: "eggs = []\neggs.append(\"恐龙蛋\")\neggs.append(\"化石\")\nprint(eggs, len(eggs))",
        note: "列表可以随时增删，用 [] 创建，append() 追加。",
    },
    {
        id: "comprehension",
        topic: "列表推导式",
        code: "plates = [1, 2, 3, 4]\nbig = [p * 2 for p in plates]\nprint(big)",
        note: "一句话就能把一个列表「加工」成新列表，是 Python 最地道的写法之一。",
    },
    {
        id: "slice",
        topic: "切片",
        code: "nums = [1, 2, 3, 4, 5]\nprint(nums[1:3])   # [2, 3]\nprint(nums[::-1])  # 倒过来",
        note: "切片写法是 列表[开始:结束:步长]，左闭右开。",
    },
    {
        id: "dict",
        topic: "字典",
        code: 'armor = {"头": 3, "背": 5}\narmor["尾"] = 7\nprint(armor["尾"], armor.get("牙", 0))',
        note: "字典存「键 -> 值」。用 [] 取值，键不存在会报错；get() 可以给默认值。",
    },
    {
        id: "set",
        topic: "集合",
        code: 'seen = {"腔棘鱼", "腔棘鱼", "蛇颈龙"}\nprint(len(seen))',
        note: "集合会自动去重，用 in 判断成员比在列表里快得多。",
    },
    {
        id: "tuple",
        topic: "元组",
        code: "point = (12.5, 8.0)\nx, y = point\nprint(x, y)",
        note: "元组用 () 创建，写进之后就改不了，适合表示「不变的坐标」。",
    },
    {
        id: "if",
        topic: "条件判断",
        code: "hp = 35\nif hp < 50:\n    print(\"体力不足，撤退\")\nelse:\n    print(\"继续前进\")",
        note: "if / elif / else，缩进决定代码块，别用花括号。",
    },
    {
        id: "for",
        topic: "for 循环",
        code: "for i in range(3):\n    print(i)",
        note: "range(3) 产生 0、1、2，一共 3 个数，不包含 3。",
    },
    {
        id: "while",
        topic: "while 循环",
        code: "depth = 8\nwhile depth > 0:\n    depth -= 2\nprint(depth)",
        note: "while 靠条件控制，适合「不知道要循环几次」的场景。",
    },
    {
        id: "range",
        topic: "range 的三种写法",
        code: "print(list(range(3)))        # [0, 1, 2]\nprint(list(range(2, 6)))     # [2, 3, 4, 5]\nprint(list(range(0, 10, 3)))  # [0, 3, 6, 9]",
        note: "range(起点, 终点, 步长)，终点永远取不到。",
    },
    {
        id: "func",
        topic: "定义函数",
        code: "def distance(a, b):\n    return abs(a - b)\n\nprint(distance(3, 8))",
        note: "def 定义函数，return 返回结果；没有 return 的函数默认返回 None。",
    },
    {
        id: "args",
        topic: "函数参数",
        code: "def greet(name, greeting=\"你好\"):\n    return f\"{greeting}，{name}\"\n\nprint(greet(\"小砾\"))",
        note: "带默认值的参数必须放在没有默认值的参数后面。",
    },
    {
        id: "scope",
        topic: "作用域",
        code: "count = 0\n\ndef add():\n    global count\n    count += 1\n\nadd()\nprint(count)",
        note: "函数里想改全局变量要写 global；只读全局变量不用写。",
    },
    {
        id: "class",
        topic: "类与对象",
        code: 'class Dinosaur:\n    def __init__(self, name):\n        self.name = name\n\n    def speak(self):\n        return "吼"\n\nprint(Dinosaur("赤吼").speak())',
        note: "__init__ 是构造函数，self 代表对象自己。",
    },
    {
        id: "inherit",
        topic: "继承与方法覆盖",
        code: 'class Trex(Dinosaur):\n    def speak(self):\n        return "ROAR"\n\nprint(Trex("赤吼").speak())',
        note: "子类可以覆盖父类的方法。恐龙谷的吼声就是这么「进化」出来的。",
    },
    {
        id: "enum",
        topic: "enumerate 与 zip",
        code: 'eggs = ["蛋", "化石"]\nfor i, egg in enumerate(eggs):\n    print(i, egg)',
        note: "enumerate 同时给出下标和元素；zip 可以把两个列表配对。",
    },
    {
        id: "agg",
        topic: "聚合函数",
        code: "nums = [3, 1, 4]\nprint(sum(nums), max(nums), min(nums), len(nums))",
        note: "sum / max / min / len 是最常用的四个「一把梭」函数。",
    },
    {
        id: "anyall",
        topic: "any 与 all",
        code: "print(any([False, True]))  # True\nprint(all([True, False]))  # False",
        note: "any 是「有一个就行」，all 是「全部都要」。",
    },
    {
        id: "strmethod",
        topic: "字符串常用方法",
        code: 'name = "  Rex  "\nprint(name.strip().lower())\nprint(name.startswith("R"))',
        note: "strip() 去空白，lower()/upper() 改大小写，startswith() 判断开头。",
    },
    {
        id: "splitjoin",
        topic: "split 与 join",
        code: 'parts = "a,b,c".split(",")\nprint(parts)\nprint("-".join(parts))',
        note: "split 把字符串切成列表，join 把列表拼回字符串。",
    },
    {
        id: "format",
        topic: "格式化输出",
        code: 'print("%s 有 %d 颗蛋" % ("巢", 3))\nprint("{} -> {}".format("左", "右"))\nprint(f"{3.14159:.2f}")',
        note: "老写法用 % 或 .format()，新代码优先用 f-string。",
    },
    {
        id: "try",
        topic: "异常处理",
        code: 'try:\n    print(int("恐龙"))\nexcept ValueError:\n    print("不是数字")',
        note: "try 里放可能出错的代码，except 接住它，这样程序不会直接崩掉。",
    },
    {
        id: "listedit",
        topic: "列表增删改",
        code: "nums = [1, 2, 3]\nnums.remove(2)\nnums.insert(0, 9)\nprint(nums)",
        note: "append 尾部追加，insert 指定位置插入，remove 按值删除。",
    },
    {
        id: "items",
        topic: "遍历字典",
        code: 'armor = {"头": 3, "背": 5}\nfor part, value in armor.items():\n    print(part, value)',
        note: "items() 同时给出键和值，比分别写 keys() / values() 方便。",
    },
    {
        id: "sorted",
        topic: "排序",
        code: "nums = [3, 1, 2]\nprint(sorted(nums))\nprint(sorted(nums, reverse=True))",
        note: "sorted() 返回新列表，不改原列表；reverse=True 是倒序。",
    },
    {
        id: "ternary",
        topic: "三元表达式",
        code: 'hp = 20\nprint("危险" if hp < 30 else "安全")',
        note: "条件 ? 真值 : 假值，写成 if 表达式的简写形式。",
    },
    {
        id: "recursion",
        topic: "递归",
        code: "def hunt(n):\n    if n <= 1:\n        return 1\n    return n * hunt(n - 1)\n\nprint(hunt(4))",
        note: "函数调用自己，一定要写好「出口条件」，否则会无限递归。",
    },
    {
        id: "comments",
        topic: "注释与文档",
        code: '# 这是单行注释\ndef roar():\n    \"\"\"这是函数文档字符串\"\"\"\n    return "吼"',
        note: "# 后面是注释，\"\"\"包起来的是文档字符串，可以用来解释函数。",
    },
];

/* ============================================================
   题库：3 选 1
   code 是一段 Python，choices 是三个选项，answer 是正确项下标。
============================================================ */

export const PY_QUESTIONS = [
    {
        id: "g01",
        topic: "算术运算",
        code: "print(2 ** 3)",
        choices: ["8", "9", "6"],
        answer: 0,
        explain: "** 是幂运算符，2 的 3 次方等于 8。",
    },
    {
        id: "g02",
        topic: "字符串",
        code: 'print("Hi" * 3)',
        choices: ["HiHiHi", "Hi3", "Hi"],
        answer: 0,
        explain: "字符串乘以整数就是重复拼接，* 右边的数字表示重复次数。",
    },
    {
        id: "g03",
        topic: "字符串",
        code: 'print(len("恐龙"))',
        choices: ["2", "4", "1"],
        answer: 0,
        explain: "len() 返回字符个数，一个汉字算一个字符，所以是 2。",
    },
    {
        id: "g04",
        topic: "算术运算",
        code: "print(7 // 2)",
        choices: ["3", "3.5", "4"],
        answer: 0,
        explain: "// 是整除，直接把小数部分丢掉，7 // 2 = 3。",
    },
    {
        id: "g05",
        topic: "算术运算",
        code: "print(7 % 2)",
        choices: ["1", "2", "3"],
        answer: 0,
        explain: "% 是取余，7 除以 2 余 1。",
    },
    {
        id: "g06",
        topic: "算术运算",
        code: "print(10 / 4)",
        choices: ["2.5", "2", "3"],
        answer: 0,
        explain: "/ 是真除，结果一定是浮点数，10 / 4 = 2.5。",
    },
    {
        id: "g07",
        topic: "列表",
        code: "print([1, 2, 3][-1])",
        choices: ["3", "1", "报错"],
        answer: 0,
        explain: "负数下标从末尾数，-1 就是最后一个元素。",
    },
    {
        id: "g08",
        topic: "字符串",
        code: 'print("abc"[1])',
        choices: ["b", "a", "c"],
        answer: 0,
        explain: "下标从 0 开始，所以 [1] 取到的是第二个字符 b。",
    },
    {
        id: "g09",
        topic: "类型转换",
        code: 'print(int("42") + 1)',
        choices: ["43", "421", "报错"],
        answer: 0,
        explain: "int() 把字符串转成整数，42 + 1 = 43。",
    },
    {
        id: "g10",
        topic: "真值判断",
        code: "print(bool([]))",
        choices: ["False", "True", "报错"],
        answer: 0,
        explain: "空列表是「假值」，bool([]) 得到 False。",
    },
    {
        id: "g11",
        topic: "真值判断",
        code: 'print(bool("0"))',
        choices: ["True", "False", "报错"],
        answer: 0,
        explain: "非空字符串都是真值，连字符串 \"0\" 也是 True。",
    },
    {
        id: "g12",
        topic: "列表",
        code: "x = [1, 2, 3]\nx.append(4)\nprint(len(x))",
        choices: ["4", "3", "报错"],
        answer: 0,
        explain: "append() 在末尾追加一个元素，长度变成 4。",
    },
    {
        id: "g13",
        topic: "成员判断",
        code: 'print("a" in "cat")',
        choices: ["True", "False", "报错"],
        answer: 0,
        explain: "in 判断左边是不是右边的子串，\"a\" 在 \"cat\" 里，所以是 True。",
    },
    {
        id: "g14",
        topic: "range",
        code: "print(list(range(3)))",
        choices: ["[0, 1, 2]", "[1, 2, 3]", "[0, 1, 2, 3]"],
        answer: 0,
        explain: "range(3) 从 0 开始共 3 个数，不包含 3。",
    },
    {
        id: "g15",
        topic: "聚合函数",
        code: "print(sum([1, 2, 3]))",
        choices: ["6", "3", "报错"],
        answer: 0,
        explain: "sum() 把列表里的数加起来，1 + 2 + 3 = 6。",
    },
    {
        id: "g16",
        topic: "聚合函数",
        code: "print(max([3, 1, 2]))",
        choices: ["3", "1", "2"],
        answer: 0,
        explain: "max() 返回列表里最大的那个数。",
    },
    {
        id: "g17",
        topic: "字典",
        code: 'd = {"a": 1}\nprint(d["a"])',
        choices: ["1", "报错", "a"],
        answer: 0,
        explain: "d[\"a\"] 取的是键 a 对应的值，也就是 1。",
    },
    {
        id: "g18",
        topic: "字典",
        code: 'd = {"a": 1}\nprint(d.get("b", 0))',
        choices: ["0", "报错", "None"],
        answer: 0,
        explain: "get() 在键不存在时返回默认值，这里默认是 0。",
    },
    {
        id: "g19",
        topic: "f-string",
        code: 'print(f"{3.14159:.2f}")',
        choices: ["3.14", "3.14159", "3.2"],
        answer: 0,
        explain: "冒号里的 .2f 表示保留两位小数，结果是 3.14。",
    },
    {
        id: "g20",
        topic: "f-string",
        code: 'name = "小砾"\nprint(f"你好，{name}")',
        choices: ["你好，小砾", "你好，{name}", "报错"],
        answer: 0,
        explain: "f 字符串会把 {name} 替换成变量真正的值。",
    },
    {
        id: "g21",
        topic: "比较",
        code: "print(1 == 1.0)",
        choices: ["True", "False", "报错"],
        answer: 0,
        explain: "数值类型不同但值相等，Python 认为 1 == 1.0 成立。",
    },
    {
        id: "g22",
        topic: "切片",
        code: "print([1, 2, 3][1:])",
        choices: ["[2, 3]", "[1, 2]", "[]"],
        answer: 0,
        explain: "切片左闭右开，从下标 1 一直取到末尾，得到 [2, 3]。",
    },
    {
        id: "g23",
        topic: "切片",
        code: "print([1, 2, 3][::-1])",
        choices: ["[3, 2, 1]", "[1, 2, 3]", "报错"],
        answer: 0,
        explain: "步长写成 -1 就是倒序遍历整个列表。",
    },
    {
        id: "g24",
        topic: "函数",
        code: "def double(x):\n    return x * 2\n\nprint(double(3))",
        choices: ["6", "3", "报错"],
        answer: 0,
        explain: "return 把结果送回调用处，3 乘 2 等于 6。",
    },
    {
        id: "g25",
        topic: "字符串",
        code: 'print(len("pyth" "on"))',
        choices: ["5", "8", "报错"],
        answer: 0,
        explain: "相邻的两个字符串字面量会自动拼接成 python，一共 5 个字符。",
    },
    {
        id: "g26",
        topic: "类型",
        code: "print(type(3))",
        choices: ["<class 'int'>", "int", "3"],
        answer: 0,
        explain: "type() 返回对象的类型，整数的类型写作 <class 'int'>。",
    },
    {
        id: "g27",
        topic: "数值",
        code: "print(abs(-3))",
        choices: ["3", "-3", "0"],
        answer: 0,
        explain: "abs() 取绝对值，负数变正数。",
    },
    {
        id: "g28",
        topic: "数值",
        code: "print(divmod(7, 2))",
        choices: ["(3, 1)", "3", "4"],
        answer: 0,
        explain: "divmod() 同时返回商和余数，结果是一个元组 (3, 1)。",
    },
    {
        id: "g29",
        topic: "聚合函数",
        code: "print(all([True, True]))",
        choices: ["True", "False", "报错"],
        answer: 0,
        explain: "all() 要求所有元素都为真，这里满足，所以是 True。",
    },
    {
        id: "g30",
        topic: "聚合函数",
        code: "print(any([False, False]))",
        choices: ["False", "True", "报错"],
        answer: 0,
        explain: "any() 只要有一个真就返回 True，全假才是 False。",
    },
    {
        id: "g31",
        topic: "字符串方法",
        code: 'print("A".lower())',
        choices: ["a", "A", "报错"],
        answer: 0,
        explain: "lower() 把字符串转成小写。",
    },
    {
        id: "g32",
        topic: "字符串方法",
        code: 'print("a,b,c".split(","))',
        choices: ["['a', 'b', 'c']", "a,b,c", "报错"],
        answer: 0,
        explain: "split() 按分隔符切成列表，返回的是列表不是字符串。",
    },
    {
        id: "g33",
        topic: "字符串方法",
        code: 'print("-".join(["x", "y"]))',
        choices: ["x-y", "x_y", "['x', 'y']"],
        answer: 0,
        explain: "join() 用分隔符把列表里的字符串拼起来。",
    },
    {
        id: "g34",
        topic: "集合",
        code: "print(len(set([1, 2, 2, 3])))",
        choices: ["3", "4", "报错"],
        answer: 0,
        explain: "集合自动去重，2 只保留一个，所以一共 3 个元素。",
    },
    {
        id: "g35",
        topic: "列表推导式",
        code: "print([i * 2 for i in range(3)])",
        choices: ["[0, 2, 4]", "[2, 4, 6]", "报错"],
        answer: 0,
        explain: "对 range(3) 里的每个数乘 2，得到 [0, 2, 4]。",
    },
    {
        id: "g36",
        topic: "条件表达式",
        code: "print(3 if 5 > 2 else 8)",
        choices: ["3", "8", "报错"],
        answer: 0,
        explain: "条件成立取前面的值，否则取后面的值，5 > 2 成立所以是 3。",
    },
    {
        id: "g37",
        topic: "for 循环",
        code: "for i in range(3):\n    print(i, end=\" \")",
        choices: ["0 1 2", "012", "0 1 2 "],
        answer: 0,
        explain: "end=\" \" 表示每次打印不换行，用空格隔开。",
    },
    {
        id: "g38",
        topic: "字符编码",
        code: 'print(ord("A"))',
        choices: ["65", "A", "1"],
        answer: 0,
        explain: "ord() 返回字符对应的 Unicode 编码，大写 A 是 65。",
    },
    {
        id: "g39",
        topic: "字符编码",
        code: "print(chr(65))",
        choices: ["A", "65", "报错"],
        answer: 0,
        explain: "chr() 是 ord() 的反函数，把编码转回字符。",
    },
    {
        id: "g40",
        topic: "格式化输出",
        code: 'print("%s 有 %d 颗蛋" % ("巢", 3))',
        choices: ["巢 有 3 颗蛋", "巢 有 3 颗蛋 ", "报错"],
        answer: 0,
        explain: "%s 放字符串，%d 放整数，这是老式的格式化写法。",
    },
    {
        id: "g41",
        topic: "运算符",
        code: "x = 5\nx += 2\nprint(x)",
        choices: ["7", "5", "报错"],
        answer: 0,
        explain: "+= 是「加完再赋值」，5 + 2 = 7。",
    },
    {
        id: "g42",
        topic: "排序",
        code: "print(sorted([3, 1, 2]))",
        choices: ["[1, 2, 3]", "[3, 1, 2]", "报错"],
        answer: 0,
        explain: "sorted() 返回排好序的新列表，原列表不变。",
    },
    {
        id: "g43",
        topic: "字典",
        code: 'print(len({"a": 1, "b": 2}))',
        choices: ["2", "1", "报错"],
        answer: 0,
        explain: "len() 对字典数的是键的个数，一共 2 个键。",
    },
    {
        id: "g44",
        topic: "字符串",
        code: "print(list(\"ab\"))",
        choices: ["['a', 'b']", "'ab'", "报错"],
        answer: 0,
        explain: "list() 把可迭代对象转成列表，字符串进去就变成字符列表。",
    },
    {
        id: "g45",
        topic: "布尔值",
        code: "print(bool(0.0))",
        choices: ["False", "True", "报错"],
        answer: 0,
        explain: "数值 0.0 是假值，所以 bool(0.0) 为 False。",
    },
];

/* ============================================================
   每种恐龙的专属题 + 速查表卡片
============================================================ */

export const SPECIES_PY = {
    trex: {
        card: "inherit",
        question: {
            id: "s_trex",
            topic: "继承与方法覆盖",
            code: 'class Dinosaur:\n    def speak(self):\n        return "吼"\n\nclass Trex(Dinosaur):\n    def speak(self):\n        return "ROAR"\n\nprint(Trex("赤吼").speak())',
            choices: ["ROAR", "吼", "报错"],
            answer: 0,
            explain: "Trex 覆盖了父类的 speak()，调用时用子类的实现，所以是 ROAR。",
        },
    },
    brachio: {
        card: "str",
        question: {
            id: "s_brachio",
            topic: "字符串长度",
            code: 'print(len("腕龙可以吃到树梢"))',
            choices: ["8", "7", "9"],
            answer: 0,
            explain: "len() 数的是字符个数，一个汉字算一个，所以是 8。",
        },
    },
    trike: {
        card: "tuple",
        question: {
            id: "s_trike",
            topic: "元组与排序",
            code: "t = (3, 1, 2)\nprint(sorted(t))",
            choices: ["[1, 2, 3]", "(1, 2, 3)", "[3, 1, 2]"],
            answer: 0,
            explain: "sorted() 返回一个新的列表，原来的元组一点都没变。",
        },
    },
    stego: {
        card: "comprehension",
        question: {
            id: "s_stego",
            topic: "列表推导式",
            code: "plates = [1, 2, 3, 4]\nprint([p * 2 for p in plates])",
            choices: ["[2, 4, 6, 8]", "[1, 2, 3, 4]", "[2, 4, 6]"],
            answer: 0,
            explain: "推导式把每个背板数量都乘 2，得到 [2, 4, 6, 8]。",
        },
    },
    raptor: {
        card: "recursion",
        question: {
            id: "s_raptor",
            topic: "递归",
            code: "def hunt(n):\n    if n <= 1:\n        return 1\n    return n * hunt(n - 1)\n\nprint(hunt(4))",
            choices: ["24", "4", "10"],
            answer: 0,
            explain: "4 * 3 * 2 * 1 = 24，递归一定要写好出口条件。",
        },
    },
    para: {
        card: "fstring",
        question: {
            id: "s_para",
            topic: "f-string",
            code: 'name = "副栉龙"\nprint(f"{name}的冠能发出低频声")',
            choices: ["副栉龙的冠能发出低频声", "的冠能发出低频声", "报错"],
            answer: 0,
            explain: "f 字符串会把 {name} 换成变量的值，其余部分原样输出。",
        },
    },
    anky: {
        card: "dict",
        question: {
            id: "s_anky",
            topic: "字典取值",
            code: 'armor = {"头": 3, "背": 5, "尾": 7}\nprint(armor["尾"])',
            choices: ["7", "尾", "报错"],
            answer: 0,
            explain: "字典用键取值，armor[\"尾\"] 得到的是 7，不是键本身。",
        },
    },
    compy: {
        card: "for",
        question: {
            id: "s_compy",
            topic: "for 循环累加",
            code: "total = 0\nfor i in range(1, 5):\n    total += i\nprint(total)",
            choices: ["10", "4", "5"],
            answer: 0,
            explain: "range(1, 5) 是 1、2、3、4，加起来一共 10。",
        },
    },
    plesio: {
        card: "while",
        question: {
            id: "s_plesio",
            topic: "while 循环",
            code: "depth = 8\nwhile depth > 0:\n    depth -= 2\nprint(depth)",
            choices: ["0", "2", "-2"],
            answer: 0,
            explain: "8 → 6 → 4 → 2 → 0，条件 depth > 0 不再成立，循环停下。",
        },
    },
    coela: {
        card: "set",
        question: {
            id: "s_coela",
            topic: "集合去重",
            code: 'seen = {"腔棘鱼", "腔棘鱼", "蛇颈龙"}\nprint(len(seen))',
            choices: ["2", "3", "报错"],
            answer: 0,
            explain: "集合里同一个值只留一份，所以只剩腔棘鱼和蛇颈龙两种。",
        },
    },
    frog: {
        card: "try",
        question: {
            id: "s_frog",
            topic: "异常处理",
            code: 'try:\n    print(int("恐龙"))\nexcept ValueError:\n    print("不是数字")',
            choices: ["不是数字", "报错", "0"],
            answer: 0,
            explain: "int(\"恐龙\") 会抛 ValueError，被 except 接住后打印提示。",
        },
    },
    milli: {
        card: "for",
        question: {
            id: "s_milli",
            topic: "嵌套循环",
            code: "count = 0\nfor i in range(3):\n    for j in range(2):\n        count += 1\nprint(count)",
            choices: ["6", "5", "3"],
            answer: 0,
            explain: "外层 3 次、内层 2 次，一共执行 3 × 2 = 6 次。",
        },
    },
};

/* ============================================================
   爷爷的 6 页追捕笔记里夹着的 Python 卡片
============================================================ */

export const NOTEBOOK_PY = [
    {
        title: "第 1 页 · 观察清单",
        code: 'seen = []\nseen.append("赤吼")\nprint(len(seen))',
        note: "爷爷把每天看到的恐龙记在一个列表里，len(seen) 就是今天记了几种。",
    },
    {
        title: "第 2 页 · 数量统计",
        code: 'count = {"三角龙": 3}\ncount["三角龙"] += 1\nprint(count)',
        note: "字典记「名字 -> 数量」，遇到新的就 +1。",
    },
    {
        title: "第 3 页 · 一天又一天",
        code: "for day in range(1, 4):\n    print(f\"第 {day} 天，蛋还在\")",
        note: "for 循环 + f-string，爷爷靠这两句给自己壮胆。",
    },
    {
        title: "第 4 页 · 判断危险",
        code: 'hp = 30\nif hp < 50:\n    print("先撤退")',
        note: "体力低于一半就别硬拼，这是爷爷写在最后一页的规矩。",
    },
    {
        title: "第 5 页 · 两点之间的距离",
        code: "def distance(a, b):\n    return abs(a - b)\n\nprint(distance(120, 95))",
        note: "两个观察点之间的距离用 abs() 求差就够了，爷爷一辈子没用过别的公式。",
    },
    {
        title: "第 6 页 · 留给你的话",
        code: 'print("山谷不是战利品，是家。")',
        note: "爷爷最后写的不是代码，是一句话。",
    },
];

/* ============================================================
   小工具
============================================================ */

/** 32 位随机数，同一个种子永远得到同一串题，避免刷新就换题。 */
function mulberry32(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 按种子从题库里抽一道题（不重复抽到同一道）。 */
export function pickQuestion(pool, seed, used) {
    const random = mulberry32(seed >>> 0);
    const fresh = pool.filter((item) => !used.has(item.id));
    const list = fresh.length ? fresh : pool;
    return list[Math.floor(random() * list.length) % list.length];
}

/** 取速查表卡片。 */
export function cardById(id) {
    return PY_CARDS.find((card) => card.id === id) || PY_CARDS[0];
}
