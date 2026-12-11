/**
 * 3D 打字的「故事层」：章节、房间、线索残句、剧情。
 *
 * 玩法骨架：
 *   探索 → 在房间里找到线索碑 → 打字解码残句 → 残句归档到中央档案柱
 *        → 线索齐了，中央解密台亮起 → 按时间戳顺序把残句拼起来
 *        → 解密成功，剧情推进，出口门开启 → 下一间房
 *
 * 残句都带拼音：电脑没装中文输入法也能按拼音打，
 * 和站点其它中文练习保持一致。
 */

/** 房间道具种类。 */
export type PropKind = "shelf" | "cabinet" | "desk" | "tank" | "pipe" | "lamp";

/** 一章的配色。 */
export interface ChapterPalette {
    floor: number;
    wall: number;
    accent: number;
    glow: number;
    fog: number;
    /** 天空盒 / 远景色。 */
    sky: number;
}

export interface Chapter {
    id: number;
    /** 章节名，例如「外环回廊」。 */
    name: string;
    /** 副标题，章节切换时显示。 */
    subtitle: string;
    /** 这一章每关的房间名（4 关）。 */
    rooms: string[];
    /** 每关解密后的剧情（4 段）。 */
    beats: string[];
    /** 这章房间摆什么家具。 */
    props: PropKind[];
    palette: ChapterPalette;
}

/** 一条线索残句。 */
export interface ClueFragment {
    /** 稳定 id。 */
    id: string;
    /** 残句正文。 */
    text: string;
    /** 拼音（音节用空格分隔）。 */
    pinyin: string;
    /** 时间戳：玩家按这个排序拼线索。 */
    stamp: string;
}

export const CHAPTERS: Chapter[] = [
    {
        id: 0,
        name: "外环回廊",
        subtitle: "第一章 · 灯还亮着",
        rooms: ["潮汐闸口", "器材走廊", "更衣间", "值班台"],
        beats: [
            "闸口的应急灯还亮着。深海研究站「回声站」失联三个月，供电却还没断干净。",
            "走廊的器材被人搬空了，只剩编号贴纸一路贴到深处，像有人急着转移什么。",
            "更衣间的工牌还挂在挂钩上，照片被撕掉了——撕得很急，纸角还翘着。",
            "值班日志停在三点钟。最后一行写着「别下潜」，墨迹比别的都重。",
        ],
        props: ["shelf", "cabinet", "desk", "lamp"],
        palette: {
            floor: 0x2b3152,
            wall: 0x3c4470,
            accent: 0x35d0c0,
            glow: 0x7ef9e4,
            fog: 0x0d1230,
            sky: 0x101736,
        },
    },
    {
        id: 1,
        name: "孢子苗圃",
        subtitle: "第二章 · 还在呼吸",
        rooms: ["苗圃入口", "培养架", "温控室", "观察廊"],
        beats: [
            "苗圃的孢子在发光，一明一灭，像有自己的呼吸节律。",
            "培养架上只剩一罐是活的，其余全被抽空了。抽走的罐子还带着温度。",
            "温控是被人手动关掉的，阀门从外面被拧断了。有人不想让这里冷下去。",
            "样本编号和罐子对不上，标签是后来换的。有人在掩盖什么。",
        ],
        props: ["tank", "shelf", "pipe", "lamp"],
        palette: {
            floor: 0x1d3a33,
            wall: 0x2c5c48,
            accent: 0x9ae06a,
            glow: 0xdcffb8,
            fog: 0x0c241b,
            sky: 0x0d2019,
        },
    },
    {
        id: 2,
        name: "潮汐机房",
        subtitle: "第三章 · 水进来过",
        rooms: ["泵房", "管道间", "电控室", "闸门控制"],
        beats: [
            "主泵早就不转了。机房里静得能听见自己的耳鸣。",
            "海水进过机房，地面留下一圈盐霜。没人去关闸，水就这么灌了进来。",
            "备用电源还在跑，电费单却是空白的。有人不想留下用电记录。",
            "闸门只开了一半。铁门那头透出一点灯光——三个月了，那边一直亮着。",
        ],
        props: ["pipe", "cabinet", "tank", "lamp"],
        palette: {
            floor: 0x3a2c2b,
            wall: 0x5a3c31,
            accent: 0xffb347,
            glow: 0xffd9a0,
            fog: 0x2a1512,
            sky: 0x2a1712,
        },
    },
    {
        id: 3,
        name: "观星穹顶",
        subtitle: "第四章 · 望远镜对着海",
        rooms: ["穹顶入口", "天文台", "值班日志室", "应急台"],
        beats: [
            "穹顶还能开。液压杆锈了，但有人定期给它上油。",
            "望远镜始终对着海面。三个月来，它一寸都没有偏过。",
            "值班日志停在满潮那一刻。下一页被撕掉了，撕口很整齐。",
            "救生艇少了一艘，艇位的锁却是开的。走的人不慌，像早就计划好了。",
        ],
        props: ["desk", "lamp", "shelf", "pipe"],
        palette: {
            floor: 0x1e2348,
            wall: 0x39406e,
            accent: 0x8aa4ff,
            glow: 0xc9d4ff,
            fog: 0x0a0d20,
            sky: 0x12173a,
        },
    },
    {
        id: 4,
        name: "封存档案库",
        subtitle: "第五章 · 站长的信",
        rooms: ["档案库外", "档案架区", "修复室", "深柜"],
        beats: [
            "档案库的门禁要两个人同时刷。系统日志里只有一个名字，反复刷了三个月。",
            "架子上全是空盒子。编号被人一张张撕走，撕的人很有耐心。",
            "纸张泡过海水，墨迹晕开了。但还能认出几个字：不要相信……",
            "最里面那一格没上锁。里面是站长的信，收信人写的是你。",
        ],
        props: ["shelf", "cabinet", "desk", "lamp"],
        palette: {
            floor: 0x322a24,
            wall: 0x4a3c30,
            accent: 0xe0a85c,
            glow: 0xffe0b0,
            fog: 0x191208,
            sky: 0x1d1710,
        },
    },
    {
        id: 5,
        name: "回声核心",
        subtitle: "第六章 · 三个月前的自己",
        rooms: ["核心通道", "反应舱", "主机房", "核心"],
        beats: [
            "通道的墙上有抓痕，一道一道，从里面往外抓。",
            "反应舱里没有水，却有呼吸声。传感器把这段声音循环播放了三个月。",
            "主机房的屏幕还在跑，同一句话重复了七千次。你终于听清了它。",
            "信读完了。署名是三个月前的你——那时的你，已经知道自己回不来。",
        ],
        props: ["tank", "pipe", "lamp", "cabinet"],
        palette: {
            floor: 0x2a1f3d,
            wall: 0x453066,
            accent: 0xc07adf,
            glow: 0xf0c0ff,
            fog: 0x140a20,
            sky: 0x1a0f28,
        },
    },
];

/** 每章 4 关，一共 24 关。 */
export const LEVELS_PER_CHAPTER = 4;
export const TOTAL_LEVELS = CHAPTERS.length * LEVELS_PER_CHAPTER;

/** 残句原始素材：[正文, 拼音]。顺序就是正确的时间顺序。 */
type RawFragment = [string, string];

const FRAGMENT_SOURCE: RawFragment[][] = [
    [["灯还亮着", "deng hai liang zhe"]],
    [["有人在跑", "you ren zai pao"], ["门从里面锁了", "men cong li mian suo le"]],
    [["工牌留在挂钩", "gong pai liu zai gou gua"], ["照片被撕了", "zhao pian bei si le"]],
    [
        ["最后记录停在三点", "zui hou ji lu ting zai san dian"],
        ["写着别下潜", "xie zhe bie xia qian"],
    ],
    [["孢子在发光", "bao zi zai fa guang"], ["灯是绿的", "deng shi lv de"]],
    [
        ["罐子全是空的", "guan zi quan shi kong de"],
        ["只有一罐还活着", "zhi you yi guan hai huo zhe"],
    ],
    [
        ["温控被人关了", "wen kong bei ren guan le"],
        ["手动阀被拧断", "shou dong fa bei ning duan"],
        ["日志写着别碰", "ri zhi xie zhe bie peng"],
    ],
    [
        ["样本编号对不上", "yang ben bian hao dui bu shang"],
        ["有人换了标签", "you ren huan le biao qian"],
        ["标签是新的", "biao qian shi xin de"],
    ],
    [
        ["主泵早就停了", "zhu beng zao jiu ting le"],
        ["泵轴被人拆了", "beng zhou bei ren chai le"],
        ["拆得很专业", "chai de hen zhuan ye"],
    ],
    [
        ["海水进了机房", "hai shui jin le ji fang"],
        ["没人去关闸", "mei ren qu guan zha"],
        ["闸在另一个房间", "zha zai ling yi ge fang jian"],
    ],
    [
        ["备用电源还在跑", "bei yong dian yuan hai zai pao"],
        ["电费单是空白的", "dian fei dan shi kong bai de"],
        ["空白是伪造的", "kong bai shi wei zao de"],
    ],
    [
        ["闸门开了一半", "zha men kai le yi ban"],
        ["对面有灯光", "dui mian you deng guang"],
        ["灯下站着影子", "deng xia zhan zhe ying zi"],
    ],
    [
        ["穹顶还能开", "qiong ding hai neng kai"],
        ["液压杆上过油", "ye ya gan shang guo you"],
        ["有人定期来", "you ren ding qi lai"],
    ],
    [
        ["望远镜对着海面", "wang yuan jing dui zhe hai mian"],
        ["一寸都没偏过", "yi cun dou mei pian guo"],
        ["在看什么", "zai kan shen me"],
    ],
    [
        ["日志停在满潮", "ri zhi ting zai man chao"],
        ["下一页被撕走", "xia yi ye bei si zou"],
        ["撕口很整齐", "si kou hen zheng qi"],
    ],
    [
        ["救生艇少了一艘", "jiu sheng ting shao le yi sou"],
        ["艇位锁是开的", "ting wei suo shi kai de"],
        ["走的人不慌", "zou de ren bu huang"],
    ],
    [
        ["门禁需要两人", "men jin xu yao liang ren"],
        ["日志只有一个名字", "ri zhi zhi you yi ge ming zi"],
        ["刷了三个月", "shua le san ge yue"],
    ],
    [
        ["全是空盒子", "quan shi kong he zi"],
        ["编号被人撕走", "bian hao bei ren si zou"],
        ["撕的人有耐心", "si de ren you nai xin"],
    ],
    [
        ["纸张泡过海水", "zhi jiang pao guo hai shui"],
        ["墨迹晕开了", "mo ji yun kai le"],
        ["还能认出几个字", "hai neng ren chu ji ge zi"],
        ["不要相信", "bu yao xiang xin"],
    ],
    [
        ["最里面那格没上锁", "zui li mian na ge mei shang suo"],
        ["里面是站长的信", "li mian shi zhan zhang de xin"],
        ["收信人写的是你", "shou xin ren xie de shi ni"],
        ["字迹很急", "zi ji hen ji"],
    ],
    [
        ["墙上有抓痕", "qiang shang you zhua hen"],
        ["一道一道往外抓", "yi dao yi dao wai wai zhua"],
        ["不是工具留下的", "bu shi gong ju liu xia de"],
        ["抓痕很新", "zhua hen hen xin"],
    ],
    [
        ["舱里没有水", "cang li mei you shui"],
        ["却有呼吸声", "que you hu xi sheng"],
        ["循环播放了三个月", "xun huan bo fang le san ge yue"],
        ["声音来自扬声器", "sheng yin lai zi yang sheng qi"],
    ],
    [
        ["屏幕还在跑", "ping mu hai zai pao"],
        ["同一句话重复七千次", "tong yi ju hua chong fu qi qian ci"],
        ["你终于听清了", "ni zhong yu ting qing le"],
        ["是你自己的声音", "shi ni zi ji de sheng yin"],
    ],
    [
        ["你终于读完那封信", "ni zhong yu du wan na feng xin"],
        ["署名是三个月前的你", "qian ming shi san ge yue qian de ni"],
        ["那时的你早知道", "na shi de ni zao zhi dao"],
        ["回不来了", "hui bu lai le"],
    ],
];

function pad2(value: number): string {
    return String(value).padStart(2, "0");
}

/**
 * 残句的时间戳：必须按正确顺序递增，玩家才能据此排序。
 *
 * 每一关的起始小时不同，所以 24 关不会看到同一组时间。
 */
function stampFor(level: number, index: number, total: number): string {
    // 起始小时要留够跨度，不能让小时数跨过 24 点回绕，
    // 否则时间戳就不再递增，玩家没法排序。
    const startHour = 4 + (level % 6);
    const span = 13;
    const step = total > 1 ? span / (total - 1) : 0;
    const hour = startHour + step * index;
    const hh = Math.floor(hour);
    const mm = Math.floor((hour - hh) * 60);
    return `${pad2(hh)}:${pad2(mm)}`;
}

/** 这一关属于哪一章。 */
export function chapterForLevel(levelIndex: number): Chapter {
    const index = ((levelIndex % TOTAL_LEVELS) + TOTAL_LEVELS) % TOTAL_LEVELS;
    return CHAPTERS[Math.floor(index / LEVELS_PER_CHAPTER)];
}

/** 这一关的房间名。 */
export function roomNameForLevel(levelIndex: number): string {
    const index = ((levelIndex % TOTAL_LEVELS) + TOTAL_LEVELS) % TOTAL_LEVELS;
    const chapter = CHAPTERS[Math.floor(index / LEVELS_PER_CHAPTER)];
    return chapter.rooms[index % LEVELS_PER_CHAPTER];
}

/** 这一关解密后的剧情。 */
export function beatForLevel(levelIndex: number): string {
    const index = ((levelIndex % TOTAL_LEVELS) + TOTAL_LEVELS) % TOTAL_LEVELS;
    const chapter = CHAPTERS[Math.floor(index / LEVELS_PER_CHAPTER)];
    return chapter.beats[index % LEVELS_PER_CHAPTER];
}

/**
 * 这一关的线索残句，按正确时间顺序返回。
 */
export function cluesForLevel(levelIndex: number): ClueFragment[] {
    const index = ((levelIndex % TOTAL_LEVELS) + TOTAL_LEVELS) % TOTAL_LEVELS;
    const source = FRAGMENT_SOURCE[index] ?? [];
    return source.map(([text, pinyin], order) => ({
        id: `c${index}-${order}`,
        text,
        pinyin,
        stamp: stampFor(index, order, source.length),
    }));
}

/**
 * 展示用的乱序残句：玩家要按时间戳自己排出顺序。
 *
 * 用关卡号做种子，所以同一关永远是同一个顺序（可以记住、可以练熟），
 * 换一天也不会乱。
 */
export function shuffledCluesForLevel(levelIndex: number): ClueFragment[] {
    const clues = cluesForLevel(levelIndex);
    const order = [...clues.keys()];
    // 线性同余打乱：稳定、无依赖、可复现
    let seed = (levelIndex + 1) * 2654435761 % 4294967296;
    for (let i = order.length - 1; i > 0; i -= 1) {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        const j = Math.floor((seed / 4294967296) * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    return order.map((position) => clues[position]);
}
