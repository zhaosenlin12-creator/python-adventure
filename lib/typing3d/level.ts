/**
 * 关卡生成：纯数据，不碰 three.js，所以可以直接单测。
 *
 * 每一关是一间「档案室」：
 *   中央是档案柱和解密台，四周散着线索碑，墙边摆着家具，
 *   出生点在南墙边，出口门开在北墙。
 *
 * 线索碑越多、房间越大、线索藏得越深，就是越往后的关卡。
 */

import { mulberry32 } from "./bank";
import { chapterForLevel, cluesForLevel, roomNameForLevel, type PropKind } from "./story";
import type {
    BoxSpec,
    EasterEggSpec,
    LevelLayout,
    PanelSpec,
    PropSpec,
    SpawnOption,
} from "./types";

/** 兼容旧代码：现在配色跟着章节走，不再轮换。 */
export const LEVEL_THEMES: LevelLayout["theme"][] = [
    {
        floor: 0x2b3152,
        wall: 0x3c4470,
        accent: 0x35d0c0,
        glow: 0x7ef9e4,
        fog: 0x0d1230,
        sky: 0x101736,
    },
];

const WALL_HEIGHT = 5;
const WALL_THICKNESS = 1;
const DOOR_WIDTH = 3.6;
const SPAWN_COLORS = [0x35d0c0, 0xffb347, 0x8aa4ff, 0xff7ab6];

/** 位置之间至少要隔多远才放得下东西。 */
function distance(ax: number, az: number, bx: number, bz: number): number {
    return Math.hypot(ax - bx, az - bz);
}

/**
 * 生成一关的布局。
 *
 * practice = true 时是「纯练习」房间：只有训练碑，没有线索碑和解密台，
 * 房间也小一圈——重练错题的时候不用满世界找东西。
 */
export function buildLevel(index: number, seed: number, practice = false): LevelLayout {
    const random = mulberry32((seed + index * 7919) >>> 0);
    const chapter = chapterForLevel(index);
    const clueCount = cluesForLevel(index).length;

    // 房间越往后越大：线索更多，找线索本身就成了任务。
    const growth = practice ? 0 : Math.min(index, 11) * 1.35;
    const width = 32 + growth;
    const depth = 32 + growth;
    const halfWidth = width / 2;
    const halfDepth = depth / 2;

    const boxes: BoxSpec[] = [];

    // 门开在北墙 (-z 为出生点一侧，+z 为门)
    const doorX = (random() * 2 - 1) * Math.max(0, halfWidth - 6);
    const door: LevelLayout["door"] = {
        x: doorX,
        z: halfDepth,
        width: DOOR_WIDTH,
        rotation: 0,
    };

    // 出生点离南墙留点空间，镜头才有地方站
    const spawn = { x: 0, z: -halfDepth + 8 };

    // 四个可选出生点：都贴着南半边的墙，名字固定，一眼就认得出来。
    // 它们在放面板、摆柱子之前就算好，所以不会被挡住，也不会离面板太近。
    const spawns = buildSpawnPlans(halfWidth, halfDepth);

    // 跑酷路线：贴着一面墙斜着往上搭，终点是彩蛋祭坛
    const keepOut: KeepOut[] = [
        ...spawns.map((option) => ({ x: option.x, z: option.z, radius: 3.2 })),
        { x: door.x, z: door.z, radius: 5.5 },
    ];
    const parkour = buildParkourRoute(random, halfWidth, halfDepth, keepOut, door);

    // 外墙：北墙中间留一个门洞
    const addBox = (box: BoxSpec) => {
        boxes.push(box);
    };
    addBox({ x: 0, z: -halfDepth - WALL_THICKNESS / 2, width: width + WALL_THICKNESS * 2, depth: WALL_THICKNESS, height: WALL_HEIGHT, kind: "wall" });
    addBox({ x: -halfWidth - WALL_THICKNESS / 2, z: 0, width: WALL_THICKNESS, depth: depth + WALL_THICKNESS * 2, height: WALL_HEIGHT, kind: "wall" });
    addBox({ x: halfWidth + WALL_THICKNESS / 2, z: 0, width: WALL_THICKNESS, depth: depth + WALL_THICKNESS * 2, height: WALL_HEIGHT, kind: "wall" });

    const doorLeft = doorX - DOOR_WIDTH / 2;
    const doorRight = doorX + DOOR_WIDTH / 2;
    const leftSpan = doorLeft + halfWidth;
    const rightSpan = halfWidth - doorRight;
    if (leftSpan > 0.5) {
        addBox({ x: (-halfWidth + doorLeft) / 2, z: halfDepth + WALL_THICKNESS / 2, width: leftSpan, depth: WALL_THICKNESS, height: WALL_HEIGHT, kind: "wall" });
    }
    if (rightSpan > 0.5) {
        addBox({ x: (doorRight + halfWidth) / 2, z: halfDepth + WALL_THICKNESS / 2, width: rightSpan, depth: WALL_THICKNESS, height: WALL_HEIGHT, kind: "wall" });
    }

    // 档案柱在房间中央：所有线索归档后都往这儿汇。
    const archive = findOpenSpot(random, halfWidth, halfDepth, [
        { x: spawn.x, z: spawn.z, radius: 7 },
        { x: door.x, z: door.z, radius: 7 },
        { x: parkour.center.x, z: parkour.center.z, radius: 6 },
        ...spawns.map((option) => ({ x: option.x, z: option.z, radius: 4 })),
    ], 4.5);

    // 解密台紧挨档案柱：线索齐了往这儿走。
    const decrypt = {
        x: archive.x + 2.8,
        z: archive.z + 1.4,
    };

    // 线索碑：分散在房间里，越往后藏得越深。
    const panels: PanelSpec[] = [];
    const taken: Array<{ x: number; z: number; radius: number }> = [
        { x: archive.x, z: archive.z, radius: 4.4 },
        { x: decrypt.x, z: decrypt.z, radius: 4.4 },
        { x: door.x, z: door.z - 1.5, radius: 5.4 },
        { x: spawn.x, z: spawn.z, radius: 5 },
        { x: parkour.center.x, z: parkour.center.z, radius: 4.4 },
        { x: parkour.launchPad.x, z: parkour.launchPad.z, radius: 2.6 },
        ...spawns.map((option) => ({ x: option.x, z: option.z, radius: 3.4 })),
    ];
    for (let order = 0; order < (practice ? 0 : clueCount); order += 1) {
        const spot = findOpenSpot(random, halfWidth, halfDepth, taken, 8.5);
        panels.push({
            id: panels.length,
            x: spot.x,
            z: spot.z,
            rotation: Math.atan2(spawn.x - spot.x, spawn.z - spot.z),
            kind: "clue",
            clueIndex: order,
        });
        taken.push({ x: spot.x, z: spot.z, radius: 5 });
    }

    // 训练碑：每日题库的练习位，可选，做完给分给星。
    const trainSpot = findOpenSpot(random, halfWidth, halfDepth, taken, 6);
    panels.push({
        id: panels.length,
        x: trainSpot.x,
        z: trainSpot.z,
        rotation: Math.atan2(spawn.x - trainSpot.x, spawn.z - trainSpot.z),
        kind: "train",
    });
    taken.push({ x: trainSpot.x, z: trainSpot.z, radius: 4.4 });

    // 解密台最后加入面板列表：它在中央，编号靠后也不影响寻路。
    // 纯练习房间不需要解密台。
    if (!practice) {
        panels.push({
            id: panels.length,
            x: decrypt.x,
            z: decrypt.z,
            rotation: Math.atan2(archive.x - decrypt.x, archive.z - decrypt.z),
            kind: "decrypt",
        });
    }

    // 柱子：越往后越多，但都要避开出生点、面板和门
    const pillarTarget = Math.min(9, 2 + Math.floor(index / 2));
    const pillarSpanX = 7;
    const pillarSpanZ = 7;
    const columns = Math.max(2, Math.round((width - 10) / pillarSpanX));
    const rows = Math.max(2, Math.round((depth - 10) / pillarSpanZ));
    const candidates: Array<{ x: number; z: number }> = [];
    for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
            const x = -halfWidth + 5 + ((width - 10) / Math.max(1, columns - 1)) * column;
            const z = -halfDepth + 5 + ((depth - 10) / Math.max(1, rows - 1)) * row;
            candidates.push({ x, z });
        }
    }
    for (let index2 = candidates.length - 1; index2 > 0; index2 -= 1) {
        const swap = Math.floor(random() * (index2 + 1));
        [candidates[index2], candidates[swap]] = [candidates[swap], candidates[index2]];
    }

    let placedCount = 0;
    for (const candidate of candidates) {
        if (placedCount >= pillarTarget) break;
        const radius = 2.1;
        if (taken.some((item) => distance(candidate.x, candidate.z, item.x, item.z) < item.radius + radius)) continue;
        const tall = random() > 0.45;
        const size = tall ? 2.4 : 3.6;
        boxes.push({
            x: candidate.x,
            z: candidate.z,
            width: size,
            depth: tall ? size : 1.2,
            height: tall ? 3.4 : 1.1,
            kind: tall ? "pillar" : "step",
        });
        taken.push({ x: candidate.x, z: candidate.z, radius });
        placedCount += 1;
    }

    // 弹跳板：路线起点前方的弹簧板，踩一下就能被弹上第一块平台
    boxes.push({
        x: parkour.launchPad.x,
        z: parkour.launchPad.z,
        width: 2.6,
        depth: 2.6,
        height: 0.35,
        kind: "bounce",
    });

    // 第三个彩蛋：藏在房间角落，得自己找
    const eggs: EasterEggSpec[] = [...parkour.eggs];
    for (let attempt = 0; attempt < 60; attempt += 1) {
        const x = (random() * 2 - 1) * Math.max(0, halfWidth - 3);
        const z = (random() * 2 - 1) * Math.max(0, halfDepth - 3);
        if (distance(x, z, spawn.x, spawn.z) < 8) continue;
        if (spawns.some((option) => distance(x, z, option.x, option.z) < 6)) continue;
        if (panels.some((item) => distance(x, z, item.x, item.z) < 7)) continue;
        if (distance(x, z, door.x, door.z) < 6) continue;
        if (parkour.platforms.some((item) => distance(x, z, item.x, item.z) < 3.5)) continue;
        if (boxes.some((box) => distance(x, z, box.x, box.z) < 3)) continue;
        // 2.4 米高：站着够不到，得跳起来
        eggs.push({ id: 2, x, y: 2.4, z, kind: "cube" });
        break;
    }

    // 家具：沿着墙摆一圈，让房间看着像个地方，而不是个空盒子。
    const props = buildProps(random, halfWidth, halfDepth, chapter.props, door, spawn, [
        { x: parkour.launchPad.x, z: parkour.launchPad.z, radius: 4.2 },
        { x: parkour.center.x, z: parkour.center.z, radius: 4.2 },
    ]);

    // 大房间光靠墙边的家具会显得中间空一大片，
    // 再往屋里散几件矮家具，房间才像个真地方。
    const clutterCount = practice ? 0 : Math.min(10, Math.max(0, Math.floor(growth / 2.4)));
    // 弹跳板上面不能压家具：盖住了玩家就踩不到
    taken.push({ x: parkour.launchPad.x, z: parkour.launchPad.z, radius: 4.2 });
    for (let index = 0; index < clutterCount; index += 1) {
        const kinds = chapter.props.filter((kind) => kind !== "shelf");
        if (!kinds.length) break;
        const kind = kinds[Math.floor(random() * kinds.length) % kinds.length];
        const [width, depth, height] = PROP_SIZE[kind];
        const isPipe = kind === "pipe";
        const spot = findOpenSpot(random, halfWidth, halfDepth, taken, 5);
        props.push({
            kind,
            x: spot.x,
            z: spot.z,
            rotation: random() * Math.PI * 2,
            width: isPipe ? 3.4 : width,
            depth: isPipe ? 0.6 : depth,
            height: isPipe ? 0.55 : height,
        });
        taken.push({ x: spot.x, z: spot.z, radius: 3 });
    }

    return {
        index,
        width,
        depth,
        roomName: roomNameForLevel(index),
        spawn,
        spawns,
        panels,
        archive,
        props,
        door,
        boxes,
        platforms: parkour.platforms,
        eggs,
        theme: { ...chapter.palette },
    };
}

/** 出生点能不能站人（生成时兜底用，避免极端随机把点堵死）。 */
export function isSpawnClear(layout: LevelLayout): boolean {
    const options = layout.spawns?.length ? layout.spawns : [layout.spawn];
    return options.every((option) =>
        layout.boxes.every((box) => {
            const overlapX = Math.abs(box.x - option.x) < box.width / 2 + 1.2;
            const overlapZ = Math.abs(box.z - option.z) < box.depth / 2 + 1.2;
            return !(overlapX && overlapZ);
        }),
    );
}

/**
 * 在房间里找一块空地。
 *
 * 先随机试，找不到合适的就退化成「离所有禁区都最远」的那个点，
 * 保证任何随机种子都能生成出可玩的房间。
 */
function findOpenSpot(
    random: () => number,
    halfWidth: number,
    halfDepth: number,
    blocked: Array<{ x: number; z: number; radius: number }>,
    clearance: number,
): { x: number; z: number } {
    const margin = 3.2;
    let best = { x: 0, z: 0 };
    let bestDistance = -1;
    for (let attempt = 0; attempt < 160; attempt += 1) {
        const x = (random() * 2 - 1) * Math.max(0, halfWidth - margin);
        const z = (random() * 2 - 1) * Math.max(0, halfDepth - margin);
        const nearest = blocked.reduce(
            (min, item) => Math.min(min, distance(x, z, item.x, item.z) - item.radius),
            Infinity,
        );
        if (nearest >= clearance) return { x, z };
        if (nearest > bestDistance) {
            bestDistance = nearest;
            best = { x, z };
        }
    }
    return best;
}

/** 家具的尺寸表：宽 / 深 / 高。 */
const PROP_SIZE: Record<PropKind, [number, number, number]> = {
    shelf: [3.4, 0.9, 3.1],
    cabinet: [1.9, 1.0, 2.4],
    desk: [2.6, 1.5, 1.05],
    tank: [1.3, 1.3, 2.6],
    pipe: [0.6, 6.0, 0.6],
    lamp: [1.0, 1.0, 0.5],
};

/**
 * 沿墙摆家具。
 *
 * 门口和出生点那一侧要留出空地，不然一进门就被柜子堵住。
 */
function buildProps(
    random: () => number,
    halfWidth: number,
    halfDepth: number,
    kinds: PropKind[],
    door: { x: number; z: number },
    spawn: { x: number; z: number },
    avoid: Array<{ x: number; z: number; radius: number }> = [],
): PropSpec[] {
    const props: PropSpec[] = [];
    if (!kinds.length) return props;

    const margin = 1.1;
    const step = 4.2;

    // 沿四面墙摆一圈：每个位置随机挑一种家具。
    const lanes: Array<{ x: number; z: number; rotation: number }> = [];
    for (let z = -halfDepth + 4; z <= halfDepth - 4; z += step) {
        lanes.push({ x: -halfWidth + margin, z, rotation: Math.PI / 2 });
        lanes.push({ x: halfWidth - margin, z, rotation: -Math.PI / 2 });
    }
    for (let x = -halfWidth + 4; x <= halfWidth - 4; x += step) {
        lanes.push({ x, z: -halfDepth + margin, rotation: 0 });
        lanes.push({ x, z: halfDepth - margin, rotation: Math.PI });
    }

    for (const lane of lanes) {
        // 门口留出通道
        if (distance(lane.x, lane.z, door.x, door.z) < 5.5) continue;
        // 出生点那一侧留空，开门第一眼能看清房间
        if (distance(lane.x, lane.z, spawn.x, spawn.z) < 7) continue;
        // 弹跳板和跑酷塔那一块别放家具：挡着就跳不上去
        if (avoid.some((zone) => distance(lane.x, lane.z, zone.x, zone.z) < zone.radius)) {
            continue;
        }

        const kind = kinds[Math.floor(random() * kinds.length) % kinds.length];
        const [width, depth, height] = PROP_SIZE[kind];
        // 管道贴着墙横着放，别挡路
        const isPipe = kind === "pipe";
        props.push({
            kind,
            x: lane.x,
            z: lane.z,
            rotation: isPipe ? lane.rotation + Math.PI / 2 : lane.rotation,
            width: isPipe ? step * 0.92 : width,
            depth: isPipe ? 0.6 : depth,
            height: isPipe ? 0.55 : height,
        });
    }

    return props;
}

/** 四个出生点：南半边墙上各一个，名字固定，开局让玩家挑一个。 */
function buildSpawnPlans(halfWidth: number, halfDepth: number): SpawnOption[] {
    // 别贴着墙：第三人称镜头要在身后退开六米多，
    // 出生点离墙太近的话镜头会一直挤在人物身上。
    const margin = 8.2;
    return [
        { id: 0, name: "南墙西段", x: -halfWidth * 0.5, z: -halfDepth + margin, color: SPAWN_COLORS[0] },
        { id: 1, name: "南墙东段", x: halfWidth * 0.5, z: -halfDepth + margin, color: SPAWN_COLORS[1] },
        { id: 2, name: "西墙南段", x: -halfWidth + margin, z: -halfDepth * 0.45, color: SPAWN_COLORS[2] },
        { id: 3, name: "东墙南段", x: halfWidth - margin, z: -halfDepth * 0.45, color: SPAWN_COLORS[3] },
    ];
}

/** 跑酷路线 + 彩蛋位置。 */
interface ParkourRoute {
    /** 塔的中心（柱子要避开这里）。 */
    center: { x: number; z: number };
    /** 悬空平台（含顶端的祭坛）。 */
    platforms: BoxSpec[];
    /** 路线上的彩蛋：祭坛 + 半空中的问号方块。 */
    eggs: EasterEggSpec[];
    /** 路线旁边的弹跳板。 */
    launchPad: { x: number; z: number };
}

/** 路线不能压到的地方（出生点、门口）。 */
interface KeepOut {
    x: number;
    z: number;
    radius: number;
}

/** 塔的半径：环形平台离中心的距离。 */
const TOWER_RADIUS = 2.1;
/** 每级平台高多少（一级跳能上 2.1 米，1.4 米很稳）。 */
const TOWER_STEP = 1.4;
/** 环形平台的数量。 */
const TOWER_STEPS = 4;
/** 塔顶祭坛的底面高度。 */
const ALTAR_BASE = 0.9 + TOWER_STEPS * TOWER_STEP;
/** 整个塔占地多大（用来避开出生点和门）。 */
const TOWER_FOOTPRINT = TOWER_RADIUS + 1.6;

/**
 * 跑酷塔：一圈环形平台绕着中心螺旋往上，顶端是彩蛋祭坛。
 *
 * 做成塔而不是沿墙的楼梯，是因为出生点和门都在墙边，
 * 塔身小、居中，才不会把出生点堵死，也不会挡住去门的路。
 */
function buildParkourRoute(
    random: () => number,
    halfWidth: number,
    halfDepth: number,
    keepOut: KeepOut[],
    door: { x: number; z: number },
): ParkourRoute {
    // 先在房间里找一块空地：离出生点和门都够远
    const candidates: Array<{ x: number; z: number }> = [];
    for (let attempt = 0; attempt < 140; attempt += 1) {
        const x = (random() * 2 - 1) * (halfWidth - TOWER_FOOTPRINT);
        const z = (random() * 2 - 1) * (halfDepth - TOWER_FOOTPRINT);
        if (Math.abs(x) > halfWidth - TOWER_FOOTPRINT) continue;
        if (Math.abs(z) > halfDepth - TOWER_FOOTPRINT) continue;
        if (keepOut.some((zone) => distance(x, z, zone.x, zone.z) < zone.radius + TOWER_FOOTPRINT)) {
            continue;
        }
        candidates.push({ x, z });
    }
    const center =
        candidates.length > 0
            ? candidates[Math.floor(random() * candidates.length) % candidates.length]
            : { x: 0, z: 0 };

    // 环形平台：一圈四个，每级高 1.4 米
    const offset = random() * Math.PI * 2;
    const platforms: BoxSpec[] = [];
    for (let index = 0; index < TOWER_STEPS; index += 1) {
        const angle = offset + (index * Math.PI * 2) / TOWER_STEPS;
        platforms.push({
            x: center.x + Math.cos(angle) * TOWER_RADIUS,
            z: center.z + Math.sin(angle) * TOWER_RADIUS,
            width: 2.8,
            depth: 2.8,
            height: 0.45,
            baseY: 0.9 + index * TOWER_STEP,
            kind: "platform",
        });
    }

    // 塔顶祭坛：彩蛋就摆在上面
    platforms.push({
        x: center.x,
        z: center.z,
        width: 4,
        depth: 4,
        height: 0.6,
        baseY: ALTAR_BASE,
        kind: "platform",
    });

    // 弹跳板：放在塔的背面（远离门那一侧），不会挡去门的路
    const awayX = center.x - door.x;
    const awayZ = center.z - door.z;
    const awayLength = Math.hypot(awayX, awayZ) || 1;
    const padX = center.x + (awayX / awayLength) * (TOWER_RADIUS + 2.3);
    const padZ = center.z + (awayZ / awayLength) * (TOWER_RADIUS + 2.3);
    const inside =
        Math.abs(padX) <= halfWidth - 1.5 && Math.abs(padZ) <= halfDepth - 1.5;
    const launchPad = inside
        ? { x: padX, z: padZ }
        : { x: center.x - (awayX / awayLength) * (TOWER_RADIUS + 2.3), z: center.z - (awayZ / awayLength) * (TOWER_RADIUS + 2.3) };

    const middle = platforms[2];
    const eggs: EasterEggSpec[] = [
        { id: 0, x: center.x, y: ALTAR_BASE + 0.6 + 0.85, z: center.z, kind: "altar" },
        {
            id: 1,
            x: middle.x,
            y: (middle.baseY ?? 0) + middle.height + 1.4,
            z: middle.z,
            kind: "cube",
        },
    ];

    return { center, platforms, eggs, launchPad };
}
