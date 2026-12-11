/**
 * 3D 打字闯关的渲染引擎（three.js）。
 *
 * 引擎只管「场景 + 移动 + 碰撞 + 相机」，React 那边负责界面和打字判定。
 * 两者靠下面的回调和几个 setter 通信，引擎本身不碰 DOM 之外的东西。
 */

import * as THREE from "three";

import type {
    BoxSpec,
    EasterEggSpec,
    LevelLayout,
    PanelContent,
    PanelSpec,
    SpawnOption,
    Typing3DItem,
} from "@/lib/typing3d/types";
import { KIND_LABEL, knowledgeFor } from "@/lib/typing3d/knowledge";

export type EngineView = "third" | "first";

export interface EngineCallbacks {
    /** 玩家靠近（或离开）答题面板时触发，distance 为当前距离。 */
    onNearPanel: (panel: PanelSpec | null, distance: number) => void;
    /** 玩家穿过打开的门时触发。 */
    onReachDoor: () => void;
    /** 出生点选择界面里，玩家点了某个光环。 */
    onSpawnPick?: (index: number) => void;
    /** 玩家直接点了答题面板（不用走近，远处点一下也能开）。 */
    onPanelClick?: (panelId: number) => void;
    /** 玩家碰到了彩蛋（空中的问号方块 / 跑酷顶端的祭坛）。 */
    onEasterEgg?: (egg: EasterEggSpec, kind: "cube" | "altar") => void;
    /** 玩家踩到了弹跳板。 */
    onBouncePad?: () => void;
}

/** 一个面板的视觉件：屏幕、贴图、光晕、灯。 */
interface PanelVisual {
    group: THREE.Group;
    /** 上下浮动的那一层。 */
    float: THREE.Group;
    screen: THREE.Mesh;
    texture: THREE.CanvasTexture;
    glow: THREE.Sprite;
    light: THREE.PointLight;
    /** 底座环，答对之后变色。 */
    ring: THREE.Mesh;
    /** 面板原始内容，解开时重绘用。 */
    content: PanelContent;
    /** 面板类型。 */
    kind: PanelSpec["kind"];
    /** 版式（决定画布比例）。 */
    shape: PanelShape;
    /** 面板类型对应的装饰（光柱 / 悬浮环）。 */
    extra?: THREE.Object3D;
}

export interface EngineInput {
    forward: number;
    right: number;
    run: boolean;
}

const PLAYER_RADIUS = 0.45;
const WALK_SPEED = 6.2;
const RUN_SPEED = 9.4;
const ACCELERATION = 12;
/** 角色的身高：用来判断能不能从方块底下钻过去。 */
const PLAYER_HEIGHT = 1.9;
/** 重力加速度（单位/秒²）。 */
const GRAVITY = 26;
/** 起跳速度：一次能跳 2.1 米高。 */
const JUMP_VELOCITY = 10.6;
/** 最多能跳两次：地面一次 + 空中再蹬一次。 */
const MAX_JUMPS = 2;
/** 离开地面后的宽容期：这段时间里仍然可以起跳。 */
const COYOTE_TIME = 0.12;
/** 跳跃缓冲：落地前按了空格，落地那一瞬间自动起跳。 */
const JUMP_BUFFER = 0.14;
/** 弹跳板的弹射速度（约 2.8 米高）。 */
const BOUNCE_VELOCITY = 12;
/** 自动上台阶的容差：没到这个高度就得跳一下。 */
const STEP_UP = 0.36;
/** 下落速度上限，防止穿过地面。 */
const MAX_FALL_SPEED = 34;
const PANEL_REACH = 3.4;
/**
 * 第三人称镜头。
 *
 * 数值是反复调出来的：镜头压得低、跟得近，人物才占得住画面，
 * 视线接近平视，房间才有纵深，而不是一张俯视地图。
 */
const CAMERA_DISTANCE = 4.6;
const CAMERA_HEIGHT = 2.55;
/** 镜头盯着的高度（从脚底算起）：大概在胸口附近。 */
const CAMERA_LOOK_HEIGHT = 1.5;
/** 房间层高，跟关卡生成里的墙高保持一致。 */
const ROOM_HEIGHT = 5;
/** 相机收敛速度：每秒能追上多少比例的差距。
 * 用「每秒比例」而不是「每帧比例」，帧率掉了镜头速度才不会跟着变慢。 */
const CAMERA_FOLLOW_RATE = 10;
const CAMERA_OVERVIEW_RATE = 5;

/** 画质阶梯：卡得厉害就一档一档往下调，只降不升，免得来回抖。 */
const PIXEL_RATIO_LADDER = [1.75, 1.25, 1, 0.7];

/** 浏览器打不开 3D 画面时抛这个，React 那头好给出人话提示。 */
export class WebGLUnavailableError extends Error {
    originalError: unknown;

    constructor(originalError: unknown) {
        super("这台设备的浏览器打不开 3D 画面（WebGL）");
        this.name = "WebGLUnavailableError";
        this.originalError = originalError;
    }
}

/** 建渲染器；浏览器没 WebGL 时抛 WebGLUnavailableError，别让整页崩掉。 */
function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
    try {
        const renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: false,
            powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO_LADDER[0]));
        renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.domElement.style.display = "block";
        renderer.domElement.style.touchAction = "none";
        container.appendChild(renderer.domElement);
        return renderer;
    } catch (error) {
        throw new WebGLUnavailableError(error);
    }
}
function makeGradientTexture(top: number, bottom: number): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (context) {
        const gradient = context.createLinearGradient(0, 0, 0, 256);
        gradient.addColorStop(0, `#${top.toString(16).padStart(6, "0")}`);
        gradient.addColorStop(1, `#${bottom.toString(16).padStart(6, "0")}`);
        context.fillStyle = gradient;
        context.fillRect(0, 0, 8, 256);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function makeFloorTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (context) {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, 256, 256);
        context.strokeStyle = "rgba(0,0,0,0.10)";
        context.lineWidth = 2;
        for (let offset = 0; offset <= 256; offset += 64) {
            context.beginPath();
            context.moveTo(offset, 0);
            context.lineTo(offset, 256);
            context.stroke();
            context.beginPath();
            context.moveTo(0, offset);
            context.lineTo(256, offset);
            context.stroke();
        }
        context.fillStyle = "rgba(255,255,255,0.35)";
        for (let x = 12; x < 256; x += 64) {
            for (let y = 12; y < 256; y += 64) {
                context.fillRect(x, y, 8, 8);
            }
        }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(7, 7);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function makeGlowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (context) {
        const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
        gradient.addColorStop(0, "rgba(255,255,255,0.95)");
        gradient.addColorStop(0.3, "rgba(255,255,255,0.35)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 128, 128);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/** 柔光柱贴图：上下渐隐 + 左右收边，比锥体自然，没有硬边。 */
function makeShaftTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (context) {
        const horizontal = context.createLinearGradient(0, 0, 64, 0);
        horizontal.addColorStop(0, "rgba(255,255,255,0)");
        horizontal.addColorStop(0.5, "rgba(255,255,255,1)");
        horizontal.addColorStop(1, "rgba(255,255,255,0)");
        context.fillStyle = horizontal;
        context.fillRect(0, 0, 64, 128);

        context.globalCompositeOperation = "destination-in";
        const vertical = context.createLinearGradient(0, 0, 0, 128);
        vertical.addColorStop(0, "rgba(255,255,255,1)");
        vertical.addColorStop(0.55, "rgba(255,255,255,0.35)");
        vertical.addColorStop(1, "rgba(255,255,255,0)");
        context.fillStyle = vertical;
        context.fillRect(0, 0, 64, 128);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function makeShadowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (context) {
        const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 62);
        gradient.addColorStop(0, "rgba(0,0,0,0.42)");
        gradient.addColorStop(1, "rgba(0,0,0,0)");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 128, 128);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/**
 * 弹跳板顶面贴图：同心环 + 朝上的箭头。
 *
 * 之前是一块纯色的洋红方块，远看像地上摊了张贴纸，
 * 换成「能量环 + 箭头」之后一眼就看出这是能踩的机关。
 */
function makeBounceTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (context) {
        context.clearRect(0, 0, 128, 128);
        context.translate(64, 64);
        // 三圈能量环：越靠里越亮
        for (let ring = 0; ring < 3; ring += 1) {
            const radius = 20 + ring * 16;
            context.beginPath();
            context.strokeStyle = `rgba(255, 150, 210, ${0.85 - ring * 0.22})`;
            context.lineWidth = 5 - ring;
            context.arc(0, 0, radius, 0, Math.PI * 2);
            context.stroke();
        }
        // 朝上的箭头：告诉玩家「往上踩」
        context.strokeStyle = "rgba(255, 226, 245, 0.95)";
        context.lineWidth = 6;
        context.lineCap = "round";
        context.lineJoin = "round";
        for (let arrow = 0; arrow < 2; arrow += 1) {
            const offset = 4 + arrow * 13;
            context.beginPath();
            context.moveTo(-11, 12 - offset);
            context.lineTo(0, 2 - offset);
            context.lineTo(11, 12 - offset);
            context.stroke();
        }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/**
 * 画一个圆角矩形（Canvas 2D 的 roundRect 在老浏览器上不一定有）。
 */
function roundRectPath(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
): void {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
}

/**
 * 面板的版式。
 *
 * 画布比例必须跟屏幕几何一致，不然字会被拉扁 —— 线索碑是竖屏，
 * 解密台是接近方形的横屏，训练碑是宽横幅。
 */
type PanelShape = "clue" | "decrypt" | "train";

const PANEL_CANVAS: Record<PanelShape, [number, number]> = {
    clue: [560, 400],
    decrypt: [1024, 570],
    train: [1024, 352],
};

/** 把面板内容画到画布上，贴到全息屏里。 */
function paintPanelTexture(
    content: PanelContent,
    pinyinMode: boolean,
    solved: boolean,
    shape: PanelShape = "train",
): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    const [width, height] = PANEL_CANVAS[shape];
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context) {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.textAlign = "center";
        context.textBaseline = "middle";

        const scale = height / 352;
        const tint = content.tint ?? "rgba(126,249,228,0.8)";

        // 左上角的角标：远远就能认出这块面板是什么。
        context.save();
        context.textAlign = "left";
        context.textBaseline = "middle";
        const badgeFont = Math.round(56 * scale);
        context.font = `700 ${badgeFont}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`;
        const badgeText = content.badge;
        const badgeWidth = context.measureText(badgeText).width + 44 * scale;
        const badgeHeight = 78 * scale;
        const badgeX = 26 * scale;
        const badgeY = 14 * scale;
        context.shadowColor = solved ? "rgba(141,255,192,0.85)" : tint;
        context.shadowBlur = 26 * scale;
        roundRectPath(context, badgeX, badgeY, badgeWidth, badgeHeight, 16 * scale);
        context.fillStyle = solved ? "rgba(20,86,58,0.92)" : "rgba(10,38,52,0.92)";
        context.fill();
        context.shadowBlur = 0;
        roundRectPath(context, badgeX, badgeY, badgeWidth, badgeHeight, 16 * scale);
        context.strokeStyle = solved ? "rgba(141,255,192,0.95)" : tint;
        context.lineWidth = 4 * scale;
        context.stroke();
        context.fillStyle = solved ? "#8dffc0" : "#eafff6";
        context.fillText(badgeText, badgeX + 24 * scale, badgeY + badgeHeight / 2);
        context.restore();

        const showPinyin = Boolean(content.pinyin);
        const mainText = pinyinMode && showPinyin ? (content.pinyin as string) : content.text;
        const maxChars = Math.max(4, Math.floor((canvas.width - 80 * scale) / (60 * scale)));
        const fontSize =
            (mainText.length > maxChars ? 54 : mainText.length > maxChars * 0.7 ? 68 : 84) *
            scale;

        context.fillStyle = solved ? "#8dffc0" : "#ffffff";
        context.font = `600 ${fontSize}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`;

        const hasRows = Boolean(content.rows && content.rows.length);
        // 主标题的位置：解密台的清单从角标下方开始，标题让位。
        const mainY = hasRows ? 116 * scale : (showPinyin ? 168 : 200) * scale;
        context.fillText(mainText, canvas.width / 2, mainY, canvas.width - 60 * scale);

        if (showPinyin) {
            context.fillStyle = solved ? "#63e8a2" : "#86f7e6";
            context.font = `400 ${40 * scale}px "Segoe UI", "Microsoft YaHei", sans-serif`;
            const hint = pinyinMode ? content.text : (content.pinyin as string);
            context.fillText(hint, canvas.width / 2, mainY + 60 * scale, canvas.width - 70 * scale);
        }

        // 解密台：把乱序线索一行行列出来，玩家要自己排出先后。
        if (hasRows) {
            context.textAlign = "left";
            const rowSize = Math.min(46 * scale, (height - 200 * scale) / content.rows!.length);
            context.font = `500 ${rowSize}px "Microsoft YaHei", sans-serif`;
            const startY = 150 * scale;
            content.rows!.forEach((row, index) => {
                const y = startY + index * (rowSize + 14 * scale);
                context.fillStyle = "rgba(255,215,106,.95)";
                context.fillText(row.stamp, 90 * scale, y);
                context.fillStyle = "rgba(240,246,255,.95)";
                context.fillText(row.text, 250 * scale, y, canvas.width - 290 * scale);
            });
        }

        if (content.subtitle) {
            context.textAlign = "center";
            context.fillStyle = solved ? "rgba(141,255,192,.95)" : "rgba(255,214,120,.95)";
            context.font = `600 ${28 * scale}px "Microsoft YaHei", sans-serif`;
            context.fillText(
                content.subtitle,
                canvas.width / 2,
                height - 30 * scale,
                canvas.width - 60 * scale,
            );
        }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

export class Typing3DEngine {
    private readonly container: HTMLElement;
    private readonly callbacks: EngineCallbacks;

    private readonly renderer: THREE.WebGLRenderer;
    private readonly scene = new THREE.Scene();
    private readonly camera: THREE.PerspectiveCamera;
    private lastFrameTime = 0;
    private elapsedTime = 0;

    private levelGroup = new THREE.Group();
    private blockers: THREE.Object3D[] = [];

    private player = new THREE.Group();
    private playerModel = new THREE.Group();
    /** 四肢的枢轴：走路时绕髋 / 肩摆动。 */
    private limbs: THREE.Group[] = [];
    private blobShadow: THREE.Mesh | null = null;

    /** 每一块面板（线索碑 / 训练碑 / 解密台）的视觉件。 */
    private panelVisuals = new Map<number, PanelVisual>();
    /** 已经解开的面板。 */
    private solvedPanels = new Set<number>();
    /** 档案柱上的指示灯：每归档一条线索亮一盏。 */
    private archiveLamps: THREE.Mesh[] = [];
    /** 任务指引标：悬浮在当前目标上方的信标。 */
    private waypoint = new THREE.Group();
    private waypointSpin: THREE.Mesh | null = null;
    private waypointHalo: THREE.Mesh | null = null;
    private waypointMaterials: THREE.MeshBasicMaterial[] = [];
    /** 指引标每个材质的基础透明度，淡出时按这个比例缩。 */
    private waypointOpacityBase: number[] = [];
    /** 档案柱顶上的光环。 */
    private archiveHalo: THREE.Mesh | null = null;
    /** 解密台上的悬浮环和线索盘。 */
    private decryptRing: THREE.Mesh | null = null;
    private decryptDisc: THREE.Mesh | null = null;
    /** 线索碑连向档案柱的光束。 */
    private clueBeams: Array<{ mesh: THREE.Mesh; panelId: number }> = [];
    private doorSlab: THREE.Mesh | null = null;
    private doorPortal: THREE.Mesh | null = null;

    private layout: LevelLayout | null = null;
    private item: Typing3DItem | null = null;
    private pinyinMode = false;

    private readonly position = new THREE.Vector3();
    private readonly velocity = new THREE.Vector3();
    private yaw = 0;
    private pitch = -0.16;
    private view: EngineView = "third";
    private walking = false;
    private walkPhase = 0;
    private doorProgress = 0;
    private doorOpen = false;
    /** 门已经触发过了：一次穿门只能进一关。 */
    private doorConsumed = false;
    private dragging = false;
    /** 画质档位（PIXEL_RATIO_LADDER 的下标），卡了就往下调。 */
    private qualityStep = 0;
    private qualityCheckedAt = 0;
    private qualityFrames = 0;
    private disposed = false;
    private frame = 0;
    private nearPanelId: number | null = null;
    /** 最近那块面板的类型：线索 / 训练 / 解密。 */
    private nearPanelKind: PanelSpec["kind"] | null = null;
    private debugSample: number[] | null = null;

    // 出生点选择：地面光环 / 光柱 / 名字牌，外加一台俯视镜头
    private spawnGroup: THREE.Group | null = null;
    private spawnRings: THREE.Mesh[] = [];
    private spawnOptions: SpawnOption[] = [];
    private selectedSpawn = -1;
    private overviewMode = false;
    private spawnPickEnabled = false;
    private pointerDownAt = { x: 0, y: 0 };
    private input: EngineInput = { forward: 0, right: 0, run: false };
    /** 竖直方向的速度（重力、起跳、弹射都在这里）。 */
    private verticalVelocity = 0;
    /** 是不是踩在地面 / 平台上。 */
    private grounded = true;
    /** 还能在空中蹬几次。 */
    private jumpsLeft = MAX_JUMPS;
    /** 离开地面后的宽容期。 */
    private coyoteTimer = 0;
    /** 跳跃缓冲：按早了也认。 */
    private jumpBufferTimer = 0;
    /** 本关已经收集的彩蛋编号。 */
    private collectedEggs = new Set<number>();
    /** 彩蛋模型（动画和拾取判定都要用）。 */
    private eggMeshes: Array<{ mesh: THREE.Object3D; spec: EasterEggSpec }> = [];
    /** 弹跳板是否还能再弹：踩上去弹一次，落地不再连着弹。 */
    private bounceArmed = true;
    /** 弹跳板（踩上去时闪一下）。 */
    private bouncePads: Array<{ group: THREE.Group; glow: THREE.Mesh }> = [];

    private readonly floorTexture = makeFloorTexture();
    private readonly glowTexture = makeGlowTexture();
    private readonly shadowTexture = makeShadowTexture();
    private readonly shaftTexture = makeShaftTexture();
    private readonly bounceTexture = makeBounceTexture();

    constructor(container: HTMLElement, callbacks: EngineCallbacks) {
        this.container = container;
        this.callbacks = callbacks;

        this.renderer = createRenderer(container);

        this.camera = new THREE.PerspectiveCamera(55, this.aspect(), 0.1, 240);
        this.camera.position.set(0, 5, 10);

        this.scene.add(this.levelGroup);
        this.buildPlayer();
        this.buildWaypoint();

        const hemisphere = new THREE.HemisphereLight(0x9fb8ff, 0x2b2118, 0.95);
        this.scene.add(hemisphere);
        const sun = new THREE.DirectionalLight(0xfff1d8, 1.15);
        sun.position.set(14, 24, 9);
        this.scene.add(sun);
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.24));

        this.bindEvents();
        this.exposeDebugHook();
        this.lastFrameTime = performance.now();
        this.loop();
    }

    private aspect(): number {
        const width = this.container.clientWidth || 800;
        const height = this.container.clientHeight || 600;
        return width / Math.max(1, height);
    }

    /** 开发期给自动化验收用的小钩子，正式构建会被去掉。 */
    private exposeDebugHook(): void {
        if (process.env.NODE_ENV === "production") return;
        (window as unknown as { __typing3d?: unknown }).__typing3d = {
            panel: () => this.layout?.panels[0] ?? null,
            /** 全部面板（验收脚本按 kind 找线索碑 / 解密台）。 */
            panels: () => this.layout?.panels ?? [],
            /** 线索碑面板。 */
            cluePanels: () =>
                (this.layout?.panels ?? []).filter((panel) => panel.kind === "clue"),
            /** 解密台面板。 */
            decryptPanel: () =>
                (this.layout?.panels ?? []).find((panel) => panel.kind === "decrypt") ?? null,
            /** 训练碑面板。 */
            trainPanel: () =>
                (this.layout?.panels ?? []).find((panel) => panel.kind === "train") ?? null,
            /** 档案柱位置。 */
            archive: () => this.layout?.archive ?? null,
            door: () => this.layout?.door ?? null,
            player: () => ({
                x: this.position.x,
                y: this.position.y,
                z: this.position.z,
                grounded: this.grounded,
            }),
            jump: () => this.requestJump(),
            eggs: () => this.layout?.eggs ?? [],
            layout: () => this.layout ?? null,
            collected: () => Array.from(this.collectedEggs),
            input: () => ({ ...this.input }),
            yaw: () => this.yaw,
            /** 相机位置（验收脚本排查构图用）。 */
            camera: () => ({
                x: this.camera.position.x,
                y: this.camera.position.y,
                z: this.camera.position.z,
            }),
            /** 任务指引标当前指向哪里（验收脚本核对目标用）。 */
            waypoint: () => ({
                x: this.waypoint.position.x,
                z: this.waypoint.position.z,
                visible: this.waypoint.visible,
            }),
            /** 从屏幕坐标打一条射线，报打到了什么（排查画面里的怪东西用）。 */
            probe: (sx: number, sy: number) => {
                const rect = this.renderer.domElement.getBoundingClientRect();
                const ndc = new THREE.Vector2(
                    ((sx - rect.left) / rect.width) * 2 - 1,
                    -((sy - rect.top) / rect.height) * 2 + 1,
                );
                const ray = new THREE.Raycaster();
                ray.setFromCamera(ndc, this.camera);
                return ray
                    .intersectObjects(this.scene.children, true)
                    .slice(0, 6)
                    .map((hit) => ({
                        type: hit.object.type,
                        geometry: (hit.object as THREE.Mesh).geometry?.type ?? "-",
                        distance: Math.round(hit.distance * 10) / 10,
                        point: hit.point.toArray().map((value) => Math.round(value * 10) / 10),
                        color:
                            ((hit.object as THREE.Mesh)?.material as THREE.MeshBasicMaterial)
                                ?.color?.getHexString?.() ?? "-",
                    }));
            },
            teleport: (x: number, z: number) => {
                this.position.set(x, 0, z);
                this.velocity.set(0, 0, 0);
            },
            // 传送到空中（自动化验收跑酷用）
            teleportTo: (x: number, y: number, z: number) => {
                const safeX = Number.isFinite(x) ? x : 0;
                const safeY = Number.isFinite(y) ? y : 0;
                const safeZ = Number.isFinite(z) ? z : 0;
                this.position.set(safeX, safeY, safeZ);
                this.velocity.set(0, 0, 0);
                this.verticalVelocity = 0;
                this.grounded = false;
            },
            faceTowards: (x: number, z: number) => {
                this.yaw = Math.atan2(-(x - this.position.x), -(z - this.position.z));
            },
            doorOpen: () => this.doorOpen,
            /** 直接开门（自动化验收用）。 */
            openDoor: () => this.openDoor(),
            /** 直接打开某块面板（自动化验收用，走的是和点面板同一条路）。 */
            openPanel: (panelId: number) => this.callbacks.onPanelClick?.(panelId),
            /** 已解开的面板编号（自动化验收用）。 */
            solvedPanels: () => Array.from(this.solvedPanels),
            /** 把面板编号投影到屏幕坐标，验收脚本好直接点上去。 */
            panelScreenPos: (panelId: number) => {
                const visual = this.panelVisuals.get(panelId);
                if (!visual) return null;
                const vector = new THREE.Vector3();
                visual.screen.getWorldPosition(vector);
                vector.project(this.camera);
                const rect = this.renderer.domElement.getBoundingClientRect();
                return {
                    x: rect.left + ((vector.x + 1) / 2) * rect.width,
                    y: rect.top + ((1 - vector.y) / 2) * rect.height,
                };
            },
            sample: () => this.debugSample,
            spawns: () => this.spawnOptions,
            selectedSpawn: () => this.selectedSpawn,
            selectSpawn: (index: number) => this.selectSpawn(index),
            // 把出生点投影到屏幕坐标，自动化验收用（真实玩家直接点光环）
            screenPos: (index: number) => {
                const option = this.spawnOptions[index];
                if (!option) return null;
                const vector = new THREE.Vector3(option.x, 0.2, option.z).project(this.camera);
                const rect = this.renderer.domElement.getBoundingClientRect();
                return {
                    x: rect.left + ((vector.x + 1) / 2) * rect.width,
                    y: rect.top + ((1 - vector.y) / 2) * rect.height,
                };
            },
        };
    }

    private bindEvents(): void {
        const canvas = this.renderer.domElement;
        canvas.addEventListener("pointerdown", this.handlePointerDown);
        window.addEventListener("pointerup", this.handlePointerUp);
        window.addEventListener("pointermove", this.handlePointerMove);
        canvas.addEventListener("contextmenu", this.handleContextMenu);
        window.addEventListener("resize", this.handleResize);
    }

    private handleContextMenu = (event: Event) => {
        event.preventDefault();
    };

    private handlePointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return;
        this.dragging = true;
        this.pointerDownAt = { x: event.clientX, y: event.clientY };
    };

    private handlePointerUp = (event: PointerEvent) => {
        this.dragging = false;
        // 拖动是在转视角，只有几乎没移动的才当成点击
        const moved = Math.hypot(
            event.clientX - this.pointerDownAt.x,
            event.clientY - this.pointerDownAt.y,
        );
        if (moved > 6) return;
        if (event.target !== this.renderer.domElement) return;
        this.pickAt(event);
    };

    /** 点击拾取：出生点光环优先，其次是答题面板。 */
    private pickAt(event: PointerEvent): void {
        const rect = this.renderer.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const pointer = new THREE.Vector2(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1,
        );
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(pointer, this.camera);

        if (this.spawnPickEnabled && this.spawnGroup) {
            const hits = raycaster.intersectObjects(this.spawnGroup.children, true);
            for (const hit of hits) {
                const index = hit.object.userData.spawnIndex;
                if (typeof index === "number") {
                    this.selectSpawn(index);
                    this.callbacks.onSpawnPick?.(index);
                    return;
                }
            }
            return;
        }

        // 挨个试每块面板的屏幕：命中哪块就报哪块的编号
        for (const [panelId, visual] of this.panelVisuals) {
            const hits = raycaster.intersectObject(visual.screen, true);
            if (hits.length) {
                this.callbacks.onPanelClick?.(panelId);
                return;
            }
        }
    }

    private handlePointerMove = (event: PointerEvent) => {
        const locked = document.pointerLockElement === this.renderer.domElement;
        if (!locked && !this.dragging) return;
        this.look(event.movementX || 0, event.movementY || 0);
    };

    private handleResize = () => {
        const width = this.container.clientWidth || 800;
        const height = this.container.clientHeight || 600;
        this.renderer.setSize(width, height);
        this.camera.aspect = width / Math.max(1, height);
        this.camera.updateProjectionMatrix();
    };

    /**
     * 真机太卡就降画质。
     *
     * 每两秒算一次平均帧率，低于 26 就把像素比往下调一档；只降不升，
     * 老笔记本和手机上不会来回抖，调到最差那档就不动了。
     */
    private checkPerformance(now: number): void {
        if (!this.qualityCheckedAt) {
            this.qualityCheckedAt = now;
            return;
        }
        this.qualityFrames += 1;
        const elapsed = (now - this.qualityCheckedAt) / 1000;
        if (elapsed < 2) return;
        const fps = this.qualityFrames / elapsed;
        this.qualityCheckedAt = now;
        this.qualityFrames = 0;

        if (fps >= 26) return;
        if (this.qualityStep >= PIXEL_RATIO_LADDER.length - 1) return;
        this.qualityStep += 1;
        const ratio = Math.min(
            window.devicePixelRatio || 1,
            PIXEL_RATIO_LADDER[this.qualityStep],
        );
        this.renderer.setPixelRatio(ratio);
        this.handleResize();
    }

    /** 鼠标拖动 / 指针锁定时的视角旋转。 */
    look(deltaX: number, deltaY: number): void {
        const sensitivity = 0.0026;
        this.yaw -= deltaX * sensitivity;
        this.pitch -= deltaY * sensitivity;
        const limit = Math.PI / 2 - 0.08;
        this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
    }

    setInput(input: Partial<EngineInput>): void {
        this.input = { ...this.input, ...input };
    }

    /** 请求起跳：空格键 / 手机上的跳跃按钮都走这里。 */
    requestJump(): void {
        this.jumpBufferTimer = JUMP_BUFFER;
    }

    setView(view: EngineView): void {
        this.view = view;
    }

    toggleView(): EngineView {
        this.view = this.view === "third" ? "first" : "third";
        return this.view;
    }

    setPinyinMode(enabled: boolean): void {
        this.pinyinMode = enabled;
        // 所有面板都要跟着换：线索碑、解密台、训练碑
        this.panelVisuals.forEach((visual, panelId) => {
            const next = paintPanelTexture(
                visual.content,
                this.pinyinMode,
                this.solvedPanels.has(panelId),
                visual.shape,
            );
            visual.texture.dispose();
            visual.texture = next;
            const material = visual.screen.material as THREE.MeshBasicMaterial;
            material.map = next;
            material.needsUpdate = true;
        });
    }

    /**
     * 载入新关卡：重建场景并把玩家放回出生点。
     *
     * contents 是每块面板要显示的内容（线索碑 / 训练碑 / 解密台各一份）。
     */
    loadLevel(
        layout: LevelLayout,
        item: Typing3DItem,
        contents?: Map<number, PanelContent>,
    ): void {
        this.layout = layout;
        this.item = item;
        this.doorOpen = false;
        this.doorProgress = 0;
        this.doorConsumed = false;
        this.nearPanelId = null;
        this.nearPanelKind = null;
        this.panelVisuals.clear();
        this.solvedPanels.clear();
        this.archiveLamps = [];
        this.clueBeams = [];
        this.archiveHalo = null;
        this.decryptRing = null;
        this.decryptDisc = null;
        this.doorSlab = null;
        this.doorPortal = null;
        this.hideSpawnMarkers();
        this.overviewMode = false;

        this.scene.remove(this.levelGroup);
        this.levelGroup = new THREE.Group();
        this.scene.add(this.levelGroup);
        this.blockers = [];
        this.collectedEggs.clear();
        this.eggMeshes = [];
        this.bouncePads = [];

        this.scene.background = makeGradientTexture(
            layout.theme.sky ?? new THREE.Color(layout.theme.fog).offsetHSL(0, 0, 0.08).getHex(),
            0x05060f,
        );
        // 雾的远近基本是固定值，不跟着房间放大：
        // 后期的房间特别大，靠雾把远角压暗，空间才不会显得空旷。
        const span = Math.max(layout.width, layout.depth);
        this.scene.fog = new THREE.Fog(
            layout.theme.fog,
            Math.min(12, span * 0.38),
            Math.min(58, span * 1.7),
        );

        this.buildFloor(layout);
        this.buildCeiling(layout);
        this.buildBoxes(layout);
        this.buildBraziers(layout);
        this.buildPlatforms(layout);
        this.buildEasterEggs(layout);
        this.buildProps(layout);
        // 纯练习房间没有线索，也就不需要档案柱
        if (layout.panels.some((panel) => panel.kind === "clue")) {
            this.buildArchive(layout);
        }
        this.buildPanels(layout, contents ?? new Map());
        this.buildDoor(layout);
        this.buildCorridor(layout);
        this.levelGroup.updateMatrixWorld(true);

        this.position.set(layout.spawn.x, 0, layout.spawn.z);
        this.velocity.set(0, 0, 0);
        this.verticalVelocity = 0;
        this.grounded = true;
        this.jumpsLeft = MAX_JUMPS;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.bounceArmed = true;
        // 一进场就朝着第一块线索碑，玩家一眼能看见目标
        const panel = layout.panels.find((item2) => item2.kind === "clue") ?? layout.panels[0];
        if (panel) {
            this.yaw = Math.atan2(
                -(panel.x - layout.spawn.x),
                -(panel.z - layout.spawn.z),
            );
        }
        // 人物模型正面是局部 -Z，模型角度跟 yaw 一致才不会背对镜头
        this.playerModel.rotation.y = this.yaw;
        this.pitch = -0.16;
        this.player.position.copy(this.position);
        this.levelGroup.add(this.player);
    }

    /** 出生点选择界面：地面光环 + 光柱 + 名字牌。 */
    showSpawnMarkers(options: SpawnOption[], selectedIndex: number): void {
        this.hideSpawnMarkers();
        this.spawnOptions = options;
        this.spawnPickEnabled = true;

        const group = new THREE.Group();
        options.forEach((option, index) => {
            const color = new THREE.Color(option.color);

            const pad = new THREE.Mesh(
                new THREE.CircleGeometry(1.15, 32),
                new THREE.MeshBasicMaterial({
                    color,
                    transparent: true,
                    opacity: 0.24,
                    side: THREE.DoubleSide,
                }),
            );
            pad.rotation.x = -Math.PI / 2;
            pad.position.set(option.x, 0.03, option.z);
            group.add(pad);

            const ring = new THREE.Mesh(
                new THREE.RingGeometry(1.25, 1.72, 44),
                new THREE.MeshBasicMaterial({
                    color,
                    transparent: true,
                    opacity: 0.85,
                    side: THREE.DoubleSide,
                }),
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(option.x, 0.05, option.z);
            ring.userData.spawnIndex = index;
            group.add(ring);
            this.spawnRings.push(ring);

            const beam = new THREE.Mesh(
                new THREE.CylinderGeometry(0.85, 1.05, 5.4, 20, 1, true),
                new THREE.MeshBasicMaterial({
                    color,
                    transparent: true,
                    opacity: 0.16,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                }),
            );
            beam.position.set(option.x, 2.7, option.z);
            beam.userData.spawnIndex = index;
            group.add(beam);

            const label = this.makeLabelSprite(option.name, color);
            label.position.set(option.x, 4.6, option.z);
            group.add(label);
        });

        this.scene.add(group);
        this.spawnGroup = group;
        if (selectedIndex >= 0) this.selectSpawn(selectedIndex);
    }

    /** 选中的光环更亮一点，并把玩家挪到那个点上。 */
    selectSpawn(index: number): void {
        if (index < 0 || index >= this.spawnOptions.length) return;
        this.selectedSpawn = index;
        this.spawnRings.forEach((ring, order) => {
            const material = ring.material as THREE.MeshBasicMaterial;
            const selected = order === index;
            material.opacity = selected ? 1 : 0.34;
            ring.scale.setScalar(selected ? 1.14 : 0.9);
        });
        this.placeAtSpawn(this.spawnOptions[index]);
    }

    /** 把玩家放到某个出生点，并转向答题面板。 */
    placeAtSpawn(option: SpawnOption): void {
        this.position.set(option.x, 0, option.z);
        this.velocity.set(0, 0, 0);
        this.player.position.copy(this.position);
        const panel = this.layout?.panels[0];
        if (panel) {
            this.yaw = Math.atan2(
                -(panel.x - this.position.x),
                -(panel.z - this.position.z),
            );
        }
        this.pitch = -0.16;
    }

    /** 关掉出生点选择，回到正常探索画面。 */
    hideSpawnMarkers(): void {
        if (this.spawnGroup) {
            this.scene.remove(this.spawnGroup);
            this.spawnGroup.traverse((object) => {
                const mesh = object as THREE.Mesh;
                if (mesh.geometry) mesh.geometry.dispose();
                const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
                if (Array.isArray(material)) material.forEach((item) => item.dispose());
                else if (material) material.dispose();
            });
            this.spawnGroup = null;
        }
        this.spawnRings = [];
        this.spawnOptions = [];
        this.selectedSpawn = -1;
        this.spawnPickEnabled = false;
    }

    /** 出生点选择时用俯视镜头，一眼看全所有光环。 */
    setOverview(enabled: boolean): void {
        this.overviewMode = enabled;
    }

    /** 给出生点做一块始终朝着相机的名字牌。 */
    private makeLabelSprite(text: string, color: THREE.Color): THREE.Sprite {
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 128;
        const context = canvas.getContext("2d");
        if (context) {
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.fillStyle = "rgba(8, 12, 30, 0.78)";
            context.fillRect(8, 18, 496, 92);
            context.strokeStyle = `#${color.getHexString()}`;
            context.lineWidth = 4;
            context.strokeRect(8, 18, 496, 92);
            context.fillStyle = `#${color.getHexString()}`;
            context.font = '600 50px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText(text, 256, 66, 460);
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
        );
        sprite.scale.set(5.6, 1.4, 1);
        return sprite;
    }

    /** 一个只有字、没有底框的小标记（彩蛋上的问号用）。 */
    private makeMarkSprite(text: string, color: THREE.Color): THREE.Sprite {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        const context = canvas.getContext("2d");
        if (context) {
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.font = 'bold 190px system-ui, "Segoe UI", sans-serif';
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.shadowColor = "rgba(20, 10, 0, 0.6)";
            context.shadowBlur = 22;
            context.fillStyle = `#${color.getHexString()}`;
            context.fillText(text, canvas.width / 2, canvas.height / 2 + 6);
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
        );
        sprite.scale.set(0.62, 0.62, 1);
        return sprite;
    }

    private buildFloor(layout: LevelLayout): void {
        const floorColor = new THREE.Color(layout.theme.floor).offsetHSL(0, 0, 0.05);
        const geometry = new THREE.PlaneGeometry(layout.width, layout.depth);
        const material = new THREE.MeshStandardMaterial({
            color: floorColor,
            map: this.floorTexture,
            roughness: 0.95,
            metalness: 0.02,
        });
        const floor = new THREE.Mesh(geometry, material);
        floor.rotation.x = -Math.PI / 2;
        this.levelGroup.add(floor);

        // 地台：让房间看着有厚度
        const base = new THREE.Mesh(
            new THREE.BoxGeometry(layout.width + 2, 1.2, layout.depth + 2),
            new THREE.MeshStandardMaterial({ color: 0x14182c, roughness: 1 }),
        );
        base.position.y = -0.62;
        this.levelGroup.add(base);
    }

    /**
     * 天花板、灯槽和墙面腰线。
     *
     * 房间以前是敞顶的，抬头只有一片黑天空，看着像个空盒子。
     * 天花板用单面材质（法线朝下），镜头升到它上面时会被背面剔除掉，不会挡视线；
     * 光柱是加色混合的锥体，不额外加光源，省性能。
     */
    private buildCeiling(layout: LevelLayout): void {
        const halfWidth = layout.width / 2;
        const halfDepth = layout.depth / 2;

        const ceiling = new THREE.Mesh(
            new THREE.PlaneGeometry(layout.width + 2, layout.depth + 2),
            new THREE.MeshStandardMaterial({
                color: new THREE.Color(layout.theme.wall).offsetHSL(0, 0, -0.18),
                emissive: new THREE.Color(layout.theme.glow),
                emissiveIntensity: 0.05,
                roughness: 0.95,
                side: THREE.FrontSide,
            }),
        );
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.y = ROOM_HEIGHT;
        this.levelGroup.add(ceiling);

        // 三排灯槽，位置错开一点，别像格子一样死板
        for (let index = 0; index < 3; index += 1) {
            const z = -halfDepth + (layout.depth * (index + 1)) / 4;
            const x = (index - 1) * layout.width * 0.22;
            const strip = new THREE.Mesh(
                new THREE.BoxGeometry(layout.width * 0.36, 0.1, 0.5),
                new THREE.MeshBasicMaterial({ color: layout.theme.glow }),
            );
            strip.position.set(x, ROOM_HEIGHT - 0.12, z);
            this.levelGroup.add(strip);

            // 柔光柱：两张交叉的贴图面。转一圈看总有一张正对镜头，
            // 而且没有锥体那种硬邦邦的三角形轮廓。
            const shaftMaterial = new THREE.MeshBasicMaterial({
                map: this.shaftTexture,
                color: layout.theme.glow,
                transparent: true,
                opacity: 0.3,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide,
            });
            for (const angle of [0, Math.PI / 2]) {
                const shaft = new THREE.Mesh(
                    new THREE.PlaneGeometry(3, ROOM_HEIGHT - 0.5),
                    shaftMaterial,
                );
                shaft.position.set(x, (ROOM_HEIGHT - 0.5) / 2, z);
                shaft.rotation.y = angle;
                this.levelGroup.add(shaft);
            }
        }

        // 墙脚的应急灯带：给房间一圈轮廓。放低一点，
        // 放高了正好横在视线高度上，像屏幕上的条纹。
        const trimMaterial = new THREE.MeshBasicMaterial({
            color: layout.theme.accent,
            transparent: true,
            opacity: 0.3,
        });
        const addTrim = (x: number, z: number, width: number, depth: number) => {
            if (width <= 0.2) return;
            const line = new THREE.Mesh(
                new THREE.BoxGeometry(width, 0.07, depth),
                trimMaterial,
            );
            // 贴地高度：放在墙腰会横穿画面，看着像屏幕上的条纹
            line.position.set(x, 0.12, z);
            this.levelGroup.add(line);
        };
        const doorLeft = layout.door.x - layout.door.width / 2;
        const doorRight = layout.door.x + layout.door.width / 2;
        addTrim(((-halfWidth + 0.12) + (doorLeft - 0.4)) / 2, halfDepth - 0.12, doorLeft - 0.4 + halfWidth - 0.12, 0.08);
        addTrim((doorRight + 0.4 + halfWidth - 0.12) / 2, halfDepth - 0.12, halfWidth - 0.12 - (doorRight + 0.4), 0.08);
        addTrim(0, -halfDepth + 0.12, layout.width - 0.6, 0.08);
        addTrim(-halfWidth + 0.12, 0, 0.08, layout.depth - 0.6);
        addTrim(halfWidth - 0.12, 0, 0.08, layout.depth - 0.6);
    }

    private buildBoxes(layout: LevelLayout): void {
        const wallMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color(layout.theme.wall).offsetHSL(0, 0, 0.1),
            roughness: 0.88,
        });
        const pillarMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color(layout.theme.wall).offsetHSL(0, 0, 0.16),
            roughness: 0.8,
        });
        const trimMaterial = new THREE.MeshStandardMaterial({
            color: layout.theme.accent,
            emissive: new THREE.Color(layout.theme.accent),
            emissiveIntensity: 0.45,
            roughness: 0.4,
        });

        for (const box of layout.boxes) {
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(box.width, box.height, box.depth),
                box.kind === "pillar" ? pillarMaterial : wallMaterial,
            );
            mesh.position.set(box.x, box.height / 2, box.z);
            mesh.userData.spec = box;
            this.levelGroup.add(mesh);
            this.blockers.push(mesh);

            // 墙顶不再加压条：有天花板以后墙顶看不见了，
            // 而压条在镜头贴墙升高的时候会被拉成横穿画面的亮条。
            if (box.kind === "wall") continue;
            const trim = new THREE.Mesh(
                new THREE.BoxGeometry(box.width + 0.05, 0.1, box.depth + 0.05),
                trimMaterial,
            );
            trim.position.set(box.x, box.height + 0.05, box.z);
            this.levelGroup.add(trim);
        }
    }

/** 跑酷平台 + 弹跳板。 */
    private buildPlatforms(layout: LevelLayout): void {
        const slabMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color(layout.theme.wall).offsetHSL(0, 0, 0.24),
            roughness: 0.72,
        });
        const edgeMaterial = new THREE.MeshStandardMaterial({
            color: layout.theme.glow,
            emissive: new THREE.Color(layout.theme.glow),
            emissiveIntensity: 0.75,
            roughness: 0.35,
        });

        for (const platform of layout.platforms ?? []) {
            const baseY = platform.baseY ?? 0;
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(platform.width, platform.height, platform.depth),
                slabMaterial,
            );
            mesh.position.set(platform.x, baseY + platform.height / 2, platform.z);
            this.levelGroup.add(mesh);
            this.blockers.push(mesh);

            // 边沿发光：远处也能看清该往哪儿跳
            const edge = new THREE.Mesh(
                new THREE.BoxGeometry(platform.width + 0.08, 0.12, platform.depth + 0.08),
                edgeMaterial,
            );
            edge.position.set(platform.x, baseY + platform.height + 0.06, platform.z);
            this.levelGroup.add(edge);
        }

        // 弹跳板：矮墩 + 发光顶面
        for (const pad of layout.boxes.filter((box) => box.kind === "bounce")) {
            const group = new THREE.Group();
            const base = new THREE.Mesh(
                new THREE.BoxGeometry(pad.width, pad.height, pad.depth),
                new THREE.MeshStandardMaterial({ color: 0x3c2350, roughness: 0.8 }),
            );
            base.position.y = pad.height / 2;
            group.add(base);

            const glow = new THREE.Mesh(
                new THREE.PlaneGeometry(pad.width * 0.9, pad.depth * 0.9),
                // 顶面用画好的「能量环 + 箭头」，比一块纯色方块更像机关
                new THREE.MeshBasicMaterial({
                    map: this.bounceTexture,
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                }),
            );
            glow.rotation.x = -Math.PI / 2;
            glow.position.y = pad.height + 0.04;
            group.add(glow);

            // 底座边缘一圈冷光，让板子在暗房间里也能被认出来
            const rim = new THREE.Mesh(
                new THREE.BoxGeometry(pad.width + 0.12, 0.06, pad.depth + 0.12),
                new THREE.MeshBasicMaterial({
                    color: 0xc060a0,
                    transparent: true,
                    opacity: 0.5,
                }),
            );
            rim.position.y = pad.height - 0.02;
            group.add(rim);

            group.position.set(pad.x, 0, pad.z);
            this.levelGroup.add(group);
            this.bouncePads.push({ group, glow });
        }
    }

    /** 彩蛋：空中浮动的问号方块 + 跑酷顶端的祭坛。 */
    private buildEasterEggs(layout: LevelLayout): void {
        for (const egg of layout.eggs ?? []) {
            const group = new THREE.Group();

            if (egg.kind === "altar") {
                const ring = new THREE.Mesh(
                    new THREE.TorusGeometry(1.15, 0.1, 12, 36),
                    new THREE.MeshBasicMaterial({ color: 0xffd76a }),
                );
                ring.rotation.x = Math.PI / 2;
                group.add(ring);

                const obelisk = new THREE.Mesh(
                    new THREE.OctahedronGeometry(0.52, 0),
                    new THREE.MeshStandardMaterial({
                        color: 0xffe9a8,
                        emissive: new THREE.Color(0xffc94d),
                        emissiveIntensity: 1.2,
                        roughness: 0.25,
                    }),
                );
                obelisk.position.y = 0.72;
                group.add(obelisk);

                const light = new THREE.PointLight(0xffc94d, 1.5, 10);
                light.position.y = 1;
                group.add(light);
            } else {
                const cube = new THREE.Mesh(
                    new THREE.BoxGeometry(0.78, 0.78, 0.78),
                    new THREE.MeshStandardMaterial({
                        color: 0xfff1c9,
                        emissive: new THREE.Color(0xffc94d),
                        emissiveIntensity: 0.95,
                        roughness: 0.35,
                    }),
                );
                group.add(cube);

                const mark = this.makeMarkSprite("?", new THREE.Color(0x6b3f04));
                mark.position.y = 0.02;
                group.add(mark);

                const halo = new THREE.Sprite(
                    new THREE.SpriteMaterial({
                        map: this.glowTexture,
                        color: 0xffd76a,
                        transparent: true,
                        depthWrite: false,
                        blending: THREE.AdditiveBlending,
                    }),
                );
                halo.scale.set(3.4, 3.4, 1);
                group.add(halo);

                const light = new THREE.PointLight(0xffd76a, 0.9, 7);
                group.add(light);
            }

            group.position.set(egg.x, egg.y, egg.z);
            this.levelGroup.add(group);
            this.eggMeshes.push({ mesh: group, spec: egg });
        }
    }

    /** 彩蛋判定：碰到就收集，收集后隐藏。 */
    private updateEasterEggs(): void {
        for (const entry of this.eggMeshes) {
            if (this.collectedEggs.has(entry.spec.id)) continue;
            const egg = entry.spec;
            const radius = egg.kind === "altar" ? 2.3 : 1.2;
            const dx = this.position.x - egg.x;
            const dy = this.position.y + 0.9 - egg.y;
            if (!Number.isFinite(dy)) continue;
            const dz = this.position.z - egg.z;
            if (Math.hypot(dx, dy, dz) > radius) continue;
            this.collectedEggs.add(egg.id);
            entry.mesh.visible = false;
            this.callbacks.onEasterEgg?.(egg, egg.kind);
        }
    }

    /** 四角火盆：给冷色调的房间补一点暖光，也给玩家一个方位参考。 */
    private buildBraziers(layout: LevelLayout): void {
        const halfWidth = layout.width / 2 - 2.4;
        const halfDepth = layout.depth / 2 - 2.4;
        const spots: Array<[number, number]> = [
            [-halfWidth, -halfDepth],
            [halfWidth, -halfDepth],
            [-halfWidth, halfDepth],
            [halfWidth, halfDepth],
        ];
        const stone = new THREE.MeshStandardMaterial({ color: 0x2b3352, roughness: 0.85 });
        const flame = new THREE.MeshStandardMaterial({
            color: 0xffb765,
            emissive: new THREE.Color(0xff9a3c),
            emissiveIntensity: 1.4,
            roughness: 0.4,
        });
        for (const [x, z] of spots) {
            const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 1.5, 10), stone);
            base.position.set(x, 0.75, z);
            this.levelGroup.add(base);
            this.blockers.push(base);
            const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), flame);
            bowl.position.set(x, 1.72, z);
            this.levelGroup.add(bowl);
            const light = new THREE.PointLight(0xffa347, 14, 12, 2);
            light.position.set(x, 2, z);
            this.levelGroup.add(light);
        }
    }

    /** 把房间里的所有面板建出来：线索碑、训练碑、解密台。 */
    private buildPanels(layout: LevelLayout, contents: Map<number, PanelContent>): void {
        for (const panel of layout.panels) {
            const content = contents.get(panel.id);
            if (content) this.buildPanel(layout, panel, content);
        }
    }

    private buildPanel(layout: LevelLayout, panel: PanelSpec, content: PanelContent): void {
        const group = new THREE.Group();
        group.position.set(panel.x, 0, panel.z);
        group.rotation.y = panel.rotation;

        // 三种面板各有各的配色：线索青、训练琥珀、解密金。
        const isClue = panel.kind === "clue";
        const isDecrypt = panel.kind === "decrypt";
        const accent = isDecrypt ? 0xffd76a : isClue ? layout.theme.accent : 0xffb347;
        const glowColor = isDecrypt ? 0xffe9a8 : isClue ? layout.theme.glow : 0xffd9a0;

        const pedestal = new THREE.Mesh(
            isDecrypt
                ? new THREE.CylinderGeometry(1.15, 1.25, 0.24, 24)
                : isClue
                  ? new THREE.CylinderGeometry(0.5, 0.68, 0.5, 16)
                  : new THREE.CylinderGeometry(0.62, 0.82, 0.62, 18),
            new THREE.MeshStandardMaterial({ color: 0x1d2440, roughness: 0.65 }),
        );
        pedestal.position.y = isDecrypt ? 0.95 : isClue ? 0.25 : 0.31;
        group.add(pedestal);
        // 底座也算障碍，相机别钻进模型里
        this.blockers.push(pedestal);

        // 线索碑：一根窄高的碑身，顶上浮着档案屏。
        if (isClue) {
            const shaft = new THREE.Mesh(
                new THREE.BoxGeometry(0.46, 1.9, 0.46),
                new THREE.MeshStandardMaterial({
                    color: new THREE.Color(layout.theme.wall).offsetHSL(0, 0, 0.1),
                    roughness: 0.8,
                }),
            );
            shaft.position.y = 1.2;
            group.add(shaft);
            this.blockers.push(shaft);

            const cap = new THREE.Mesh(
                new THREE.CylinderGeometry(0.36, 0.46, 0.16, 16),
                new THREE.MeshStandardMaterial({
                    color: accent,
                    emissive: new THREE.Color(accent),
                    emissiveIntensity: 0.5,
                    roughness: 0.4,
                }),
            );
            cap.position.y = 2.2;
            group.add(cap);
        }

        // 解密台：三条腿撑起一张圆桌，桌面上悬着线索盘。
        if (isDecrypt) {
            for (let leg = 0; leg < 3; leg += 1) {
                const angle = (leg / 3) * Math.PI * 2;
                const pillar = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.09, 0.09, 0.9, 10),
                    new THREE.MeshStandardMaterial({ color: 0x1d2440, roughness: 0.6 }),
                );
                pillar.position.set(Math.cos(angle) * 0.72, 0.45, Math.sin(angle) * 0.72);
                group.add(pillar);
            }
        }

        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(isDecrypt ? 1.16 : 0.68, 0.05, 8, 26),
            new THREE.MeshStandardMaterial({
                color: accent,
                emissive: new THREE.Color(accent),
                emissiveIntensity: 0.85,
                roughness: 0.35,
            }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = isDecrypt ? 1.1 : isClue ? 0.52 : 0.64;
        group.add(ring);
        if (isDecrypt) this.decryptRing = ring;

        // 解密台：桌面上悬浮的线索盘，还没就绪时是暗的。
        if (isDecrypt) {
            const disc = new THREE.Mesh(
                new THREE.CircleGeometry(1.0, 40),
                new THREE.MeshBasicMaterial({
                    color: 0xffd76a,
                    transparent: true,
                    opacity: 0.12,
                    side: THREE.DoubleSide,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false,
                }),
            );
            disc.rotation.x = -Math.PI / 2;
            disc.position.y = 1.12;
            group.add(disc);
            this.decryptDisc = disc;
        }

        // 站位圈：告诉玩家「站这儿答题」
        const pad = new THREE.Mesh(
            new THREE.TorusGeometry(1.45, 0.045, 8, 44),
            new THREE.MeshBasicMaterial({
                color: glowColor,
                transparent: true,
                opacity: 0.55,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            }),
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(0, 0.03, 1.5);
        group.add(pad);

        const shape: PanelShape =
            panel.kind === "clue" ? "clue" : panel.kind === "decrypt" ? "decrypt" : "train";
        const texture = paintPanelTexture(content, this.pinyinMode, false, shape);

        // 面板本体（屏幕 / 光晕 / 灯光）挂在一个浮动节点上，整体微微上下浮动
        const floatGroup = new THREE.Group();
        group.add(floatGroup);

        // 线索碑的屏小而竖，解密台的盘是横的，训练碑保持原来的横幅。
        const screenWidth = isClue ? 2.1 : isDecrypt ? 3.6 : 4.2;
        const screenHeight = isClue ? 1.5 : isDecrypt ? 2.0 : 1.44;
        const screenY = isClue ? 3.05 : isDecrypt ? 2.5 : 2.15;
        const screenTilt = 0;

        const back = new THREE.Mesh(
            new THREE.PlaneGeometry(screenWidth + 0.4, screenHeight + 0.14),
            new THREE.MeshBasicMaterial({
                color: 0x0a1024,
                transparent: true,
                opacity: 0.62,
                depthWrite: false,
            }),
        );
        back.position.set(0, screenY, -0.04);
        back.rotation.x = screenTilt;
        floatGroup.add(back);

        const screen = new THREE.Mesh(
            new THREE.PlaneGeometry(screenWidth, screenHeight),
            new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
        );
        screen.position.set(0, screenY, 0.02);
        screen.rotation.x = screenTilt;
        floatGroup.add(screen);

        const glow = new THREE.Sprite(
            new THREE.SpriteMaterial({
                map: this.glowTexture,
                color: glowColor,
                transparent: true,
                opacity: isDecrypt ? 0.28 : 0.4,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            }),
        );
        glow.position.set(0, screenY - 0.05, 0);
        glow.scale.set(screenWidth * 1.3, screenHeight * 1.8, 1);
        floatGroup.add(glow);

        const light = new THREE.PointLight(accent, isClue ? 10 : 16, 13, 2);
        light.position.set(0, screenY, isDecrypt ? 0.9 : 0.6);
        floatGroup.add(light);

        // 光柱：远远就能看见这一关要答的面板（做细，别挡住视线）
        if (!isDecrypt) {
            const beacon = new THREE.Mesh(
                new THREE.CylinderGeometry(0.09, 0.26, isClue ? 6.4 : 9, 12, 1, true),
                new THREE.MeshBasicMaterial({
                    color: glowColor,
                    transparent: true,
                    opacity: isClue ? 0.1 : 0.13,
                    side: THREE.DoubleSide,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false,
                }),
            );
            beacon.position.set(0, isClue ? 5.2 : 6.6, 0);
            group.add(beacon);
        }

        this.levelGroup.add(group);
        this.panelVisuals.set(panel.id, {
            group,
            float: floatGroup,
            screen,
            texture,
            glow,
            light,
            ring,
            content,
            kind: panel.kind,
            shape,
        });
    }

    /**
     * 档案柱：房间中央的归档塔。
     *
     * 每归档一条线索，柱子上就亮一盏灯；全部亮起时，柱顶的光环转起来，
     * 告诉玩家「可以解密了」。
     */
    private buildArchive(layout: LevelLayout): void {
        const group = new THREE.Group();
        group.position.set(layout.archive.x, 0, layout.archive.z);

        const column = new THREE.Mesh(
            new THREE.CylinderGeometry(0.5, 0.66, 4.4, 16),
            new THREE.MeshStandardMaterial({
                color: new THREE.Color(layout.theme.wall).offsetHSL(0, 0, 0.06),
                roughness: 0.82,
            }),
        );
        column.position.y = 2.2;
        group.add(column);
        this.blockers.push(column);

        const base = new THREE.Mesh(
            new THREE.CylinderGeometry(0.95, 1.1, 0.34, 20),
            new THREE.MeshStandardMaterial({ color: 0x141a33, roughness: 0.9 }),
        );
        base.position.y = 0.17;
        group.add(base);

        // 指示灯：一条线索一盏
        const clueCount = layout.panels.filter((panel) => panel.kind === "clue").length;
        for (let index = 0; index < clueCount; index += 1) {
            const lamp = new THREE.Mesh(
                new THREE.SphereGeometry(0.14, 12, 10),
                new THREE.MeshStandardMaterial({
                    color: 0x2a3358,
                    emissive: new THREE.Color(layout.theme.accent),
                    emissiveIntensity: 0,
                    roughness: 0.4,
                }),
            );
            lamp.position.set(0, 1.1 + index * 0.62, 0.62);
            group.add(lamp);
            this.archiveLamps.push(lamp);
        }

        const halo = new THREE.Mesh(
            new THREE.TorusGeometry(1.15, 0.06, 8, 40),
            new THREE.MeshBasicMaterial({
                color: layout.theme.glow,
                transparent: true,
                opacity: 0.5,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            }),
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 4.7;
        group.add(halo);
        this.archiveHalo = halo;

        const light = new THREE.PointLight(layout.theme.accent, 6, 12, 2);
        light.position.set(0, 4.2, 0);
        group.add(light);

        this.levelGroup.add(group);
    }

    /** 家具：让房间看着像个地方，而不是个空盒子。 */
    private buildProps(layout: LevelLayout): void {
        const wallColor = new THREE.Color(layout.theme.wall);

        for (const prop of layout.props ?? []) {
            const group = new THREE.Group();
            group.position.set(prop.x, 0, prop.z);
            group.rotation.y = prop.rotation;

            if (prop.kind === "shelf") {
                const body = new THREE.Mesh(
                    new THREE.BoxGeometry(prop.width, prop.height, prop.depth),
                    new THREE.MeshStandardMaterial({ color: wallColor.clone().offsetHSL(0, 0, -0.06), roughness: 0.9 }),
                );
                body.position.y = prop.height / 2;
                group.add(body);
                this.blockers.push(body);
                // 三层档案盒
                for (let row = 0; row < 3; row += 1) {
                    for (let slot = 0; slot < 4; slot += 1) {
                        const box = new THREE.Mesh(
                            new THREE.BoxGeometry(0.5, 0.44, 0.5),
                            new THREE.MeshStandardMaterial({
                                color: new THREE.Color(layout.theme.accent).offsetHSL(0, 0, -0.42 + row * 0.08),
                                roughness: 0.85,
                            }),
                        );
                        box.position.set(
                            -prop.width / 2 + 0.5 + slot * (prop.width / 4.4),
                            0.7 + row * 0.92,
                            prop.depth / 2 + 0.12,
                        );
                        group.add(box);
                    }
                }
            } else if (prop.kind === "cabinet") {
                const body = new THREE.Mesh(
                    new THREE.BoxGeometry(prop.width, prop.height, prop.depth),
                    new THREE.MeshStandardMaterial({ color: wallColor.clone().offsetHSL(0, 0, 0.04), roughness: 0.85 }),
                );
                body.position.y = prop.height / 2;
                group.add(body);
                this.blockers.push(body);
                for (let drawer = 0; drawer < 4; drawer += 1) {
                    const line = new THREE.Mesh(
                        new THREE.BoxGeometry(prop.width * 0.86, 0.05, 0.06),
                        new THREE.MeshStandardMaterial({ color: 0x0d1226, roughness: 0.9 }),
                    );
                    line.position.set(0, 0.45 + drawer * 0.55, prop.depth / 2 + 0.02);
                    group.add(line);
                }
            } else if (prop.kind === "desk") {
                const top = new THREE.Mesh(
                    new THREE.BoxGeometry(prop.width, 0.12, prop.depth),
                    new THREE.MeshStandardMaterial({ color: 0x2b3352, roughness: 0.7 }),
                );
                top.position.y = prop.height;
                group.add(top);
                this.blockers.push(top);
                for (const side of [-1, 1]) {
                    const leg = new THREE.Mesh(
                        new THREE.BoxGeometry(0.12, prop.height, 0.12),
                        new THREE.MeshStandardMaterial({ color: 0x1b2140, roughness: 0.8 }),
                    );
                    leg.position.set(side * (prop.width / 2 - 0.14), prop.height / 2, 0);
                    group.add(leg);
                }
                // 桌上摊着几页纸
                const paper = new THREE.Mesh(
                    new THREE.PlaneGeometry(0.8, 0.6),
                    new THREE.MeshBasicMaterial({ color: 0xd8dff0, transparent: true, opacity: 0.7 }),
                );
                paper.rotation.x = -Math.PI / 2;
                paper.position.set(0.3, prop.height + 0.08, 0);
                group.add(paper);
            } else if (prop.kind === "tank") {
                const shell = new THREE.Mesh(
                    new THREE.CylinderGeometry(prop.width / 2, prop.width / 2, prop.height, 18, 1, true),
                    new THREE.MeshStandardMaterial({
                        color: layout.theme.accent,
                        transparent: true,
                        opacity: 0.24,
                        side: THREE.DoubleSide,
                        roughness: 0.2,
                    }),
                );
                shell.position.y = prop.height / 2;
                group.add(shell);
                const core = new THREE.Mesh(
                    new THREE.SphereGeometry(prop.width * 0.3, 14, 12),
                    new THREE.MeshBasicMaterial({ color: layout.theme.glow, transparent: true, opacity: 0.75 }),
                );
                core.position.y = prop.height * 0.55;
                group.add(core);
                this.blockers.push(shell);
            } else if (prop.kind === "pipe") {
                const pipe = new THREE.Mesh(
                    new THREE.CylinderGeometry(prop.width / 2, prop.width / 2, prop.depth, 12),
                    new THREE.MeshStandardMaterial({ color: 0x4a5468, roughness: 0.6, metalness: 0.35 }),
                );
                pipe.rotation.x = Math.PI / 2;
                pipe.position.y = prop.height;
                group.add(pipe);
                this.blockers.push(pipe);
            } else {
                // 吊灯：从天花板垂下来的一盏灯
                const cord = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6),
                    new THREE.MeshStandardMaterial({ color: 0x1b2140, roughness: 0.9 }),
                );
                cord.position.y = prop.height + 1.1;
                group.add(cord);
                const shade = new THREE.Mesh(
                    new THREE.ConeGeometry(0.62, 0.55, 16, 1, true),
                    new THREE.MeshStandardMaterial({
                        color: 0x2a3358,
                        emissive: new THREE.Color(layout.theme.accent),
                        emissiveIntensity: 0.3,
                        side: THREE.DoubleSide,
                        roughness: 0.6,
                    }),
                );
                shade.position.y = prop.height + 2.2;
                group.add(shade);
                const bulb = new THREE.Mesh(
                    new THREE.SphereGeometry(0.16, 12, 10),
                    new THREE.MeshBasicMaterial({ color: layout.theme.glow }),
                );
                bulb.position.y = prop.height + 2.05;
                group.add(bulb);
                const lampLight = new THREE.PointLight(layout.theme.glow, 9, 11, 2);
                lampLight.position.y = prop.height + 1.9;
                group.add(lampLight);
            }

            this.levelGroup.add(group);
        }
    }

    private buildDoor(layout: LevelLayout): void {
        const door = layout.door;
        const group = new THREE.Group();
        group.position.set(door.x, 0, door.z);

        const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x28304f, roughness: 0.7 });
        const accentMaterial = new THREE.MeshStandardMaterial({
            color: layout.theme.accent,
            emissive: new THREE.Color(layout.theme.accent),
            emissiveIntensity: 0.55,
            roughness: 0.4,
        });

        for (const side of [-1, 1]) {
            const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 0.9), frameMaterial);
            pillar.position.set(side * (door.width / 2 + 0.25), 2.5, 0);
            group.add(pillar);
            const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.6, 1.0), accentMaterial);
            strip.position.set(side * (door.width / 2 + 0.02), 2.5, 0);
            group.add(strip);
        }
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(door.width + 1, 0.6, 0.9), frameMaterial);
        lintel.position.set(0, 5, 0);
        group.add(lintel);

        const slab = new THREE.Mesh(
            new THREE.BoxGeometry(door.width, 4.6, 0.45),
            new THREE.MeshStandardMaterial({
                color: 0x303a60,
                emissive: new THREE.Color(layout.theme.accent).multiplyScalar(0.12),
                roughness: 0.55,
            }),
        );
        slab.position.set(0, 2.3, 0);
        group.add(slab);
        this.doorSlab = slab;

        const portal = new THREE.Mesh(
            new THREE.PlaneGeometry(door.width, 4.6),
            new THREE.MeshBasicMaterial({
                color: layout.theme.glow,
                transparent: true,
                opacity: 0.32,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            }),
        );
        portal.position.set(0, 2.3, -0.3);
        group.add(portal);
        this.doorPortal = portal;

        this.levelGroup.add(group);
    }

    /**
     * 门外的走廊。
     *
     * 以前推开门就是黑的，玩家会以为「出门没东西」。这里在门外补一段
     * 10 米长的短廊，尽头是一扇关着的舱门，灯光一路铺过去，
     * 推开门能看见「后面还有地方」，而不是虚空。
     */
    private buildCorridor(layout: LevelLayout): void {
        const door = layout.door;
        const group = new THREE.Group();
        group.position.set(door.x, 0, door.z);
        group.rotation.y = door.rotation;

        const length = 10;
        // 走廊宽度跟门洞一致，正好从墙上的缺口伸出去
        const width = door.width;
        const wallMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color(layout.theme.wall).offsetHSL(0, 0, -0.05),
            roughness: 0.88,
        });
        const floorMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color(layout.theme.floor).offsetHSL(0, 0, -0.04),
            roughness: 0.92,
        });

        const floor = new THREE.Mesh(new THREE.BoxGeometry(width, 0.2, length), floorMaterial);
        floor.position.set(0, -0.1, length / 2 + 0.1);
        group.add(floor);

        const ceiling = new THREE.Mesh(new THREE.BoxGeometry(width, 0.3, length), wallMaterial);
        ceiling.position.set(0, 5, length / 2 + 0.1);
        group.add(ceiling);

        for (const side of [-1, 1]) {
            const wall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, length), wallMaterial);
            wall.position.set((side * width) / 2, 2.5, length / 2 + 0.1);
            group.add(wall);
        }

        // 尽头那扇关着的舱门：给玩家一个「还有下一间」的暗示
        const farDoor = new THREE.Mesh(
            new THREE.BoxGeometry(width - 0.9, 4.2, 0.35),
            new THREE.MeshStandardMaterial({
                color: 0x2a3152,
                emissive: new THREE.Color(layout.theme.accent).multiplyScalar(0.16),
                roughness: 0.6,
            }),
        );
        farDoor.position.set(0, 2.1, length + 0.1);
        group.add(farDoor);

        // 走廊里的两盏顶灯，把纵深照出来
        for (let index = 0; index < 2; index += 1) {
            const z = 3 + index * 4.2;
            const strip = new THREE.Mesh(
                new THREE.BoxGeometry(width * 0.5, 0.08, 0.5),
                new THREE.MeshBasicMaterial({ color: layout.theme.glow }),
            );
            strip.position.set(0, 4.85, z);
            group.add(strip);
            const light = new THREE.PointLight(layout.theme.glow, 6, 9, 2);
            light.position.set(0, 4.4, z);
            group.add(light);
        }

        this.levelGroup.add(group);
    }

    /**
     * 任务指引标：悬浮在当前目标上方的菱形信标。
     *
     * 房间越往后越大，光靠「在房间里找到线索碑」这句话人会迷路。
     * 这个标记穿墙也能看见，是任务系统里常见的目标指示器。
     */
    private buildWaypoint(): void {
        const solid = new THREE.MeshBasicMaterial({
            color: 0x7ef9e4,
            transparent: true,
            opacity: 0.92,
            depthTest: false,
            depthWrite: false,
        });
        const glow = new THREE.MeshBasicMaterial({
            color: 0x7ef9e4,
            transparent: true,
            opacity: 0.24,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
        });
        this.waypointMaterials.push(solid, glow);
        this.waypointOpacityBase.push(solid.opacity, glow.opacity);

        const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.34), solid);
        diamond.position.y = 2.6;
        diamond.renderOrder = 999;
        this.waypoint.add(diamond);
        this.waypointSpin = diamond;

        const halo = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 24), solid);
        halo.renderOrder = 999;
        this.waypoint.add(halo);
        this.waypointHalo = halo;

        const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.32, 3.4, 12, 1, true),
            glow,
        );
        beam.position.y = 1.7;
        beam.renderOrder = 998;
        this.waypoint.add(beam);

        const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.22, 32), glow);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.06;
        ring.renderOrder = 998;
        this.waypoint.add(ring);

        this.waypoint.visible = false;
        this.scene.add(this.waypoint);
    }

    /** 把指引标挪到当前目标上。 */
    setWaypoint(x: number, z: number, kind: "clue" | "decrypt" | "door"): void {
        const color =
            kind === "decrypt" ? 0xffc46b : kind === "door" ? 0x8affa8 : 0x7ef9e4;
        this.waypoint.position.set(x, 0, z);
        this.waypoint.visible = true;
        this.waypointMaterials.forEach((material) => material.color.setHex(color));
    }

    /** 收起指引标。 */
    hideWaypoint(): void {
        this.waypoint.visible = false;
    }

    /** 场景里的所有面板（指引标和验收脚本都要用）。 */
    panels(): PanelSpec[] {
        return this.layout?.panels ?? [];
    }

    /** 玩家位置（指引标挑最近的目标用）。 */
    playerPosition(): { x: number; z: number } {
        return { x: this.position.x, z: this.position.z };
    }

    private buildPlayer(): void {
        const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xe6ecfa, roughness: 0.66 });
        // 潜水服：深靛蓝的底子，配青色荧光条。
        // 之前整个身子是一个白盒子，从背后看像个没做完的模型。
        const suitMaterial = new THREE.MeshStandardMaterial({ color: 0x39456f, roughness: 0.84 });
        const accentMaterial = new THREE.MeshStandardMaterial({
            color: 0x2fd2c0,
            emissive: new THREE.Color(0x2fd2c0),
            emissiveIntensity: 0.55,
            roughness: 0.35,
        });
        const visorMaterial = new THREE.MeshStandardMaterial({
            color: 0xa8fff4,
            emissive: new THREE.Color(0x4fe8da),
            emissiveIntensity: 1.6,
            roughness: 0.16,
        });
        const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x232a48, roughness: 0.8 });

        const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.42), bodyMaterial);
        body.position.y = 1.06;
        this.playerModel.add(body);

        // 腰封 + 肩甲：把剪影撑开，站着不动也有轮廓
        const belt = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.46), suitMaterial);
        belt.position.y = 0.74;
        this.playerModel.add(belt);

        const chest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.1), suitMaterial);
        chest.position.set(0, 1.2, -0.22);
        this.playerModel.add(chest);

        const collar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.34), accentMaterial);
        collar.position.y = 1.45;
        this.playerModel.add(collar);

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.44, 0.44), bodyMaterial);
        head.position.y = 1.68;
        this.playerModel.add(head);

        // 头盔后盖 + 通风槽：背对着镜头的时候，后脑勺不能是一块白板
        const helmetBack = new THREE.Mesh(
            new THREE.BoxGeometry(0.52, 0.2, 0.46),
            suitMaterial,
        );
        helmetBack.position.set(0, 1.82, 0.01);
        this.playerModel.add(helmetBack);
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), accentMaterial);
        vent.position.set(0, 1.78, 0.24);
        this.playerModel.add(vent);

        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.06), visorMaterial);
        visor.position.set(0, 1.7, -0.23);
        this.playerModel.add(visor);

        // 背上的采集罐：两根气瓶 + 一块工具板。
        // 之前是一块黑板贴在背上，正面看像破了个洞。
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.1), suitMaterial);
        pack.position.set(0, 1.16, 0.26);
        this.playerModel.add(pack);
        for (const side of [-1, 1]) {
            const tank = new THREE.Mesh(
                new THREE.CylinderGeometry(0.1, 0.1, 0.48, 10),
                accentMaterial,
            );
            tank.position.set(side * 0.18, 1.2, 0.32);
            this.playerModel.add(tank);
        }
        const packLight = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), visorMaterial);
        packLight.position.set(0, 1.44, 0.32);
        this.playerModel.add(packLight);

        // 供氧管：从后脑勺绕到背包，剪影上多一条线，人物更有细节
        const hose = new THREE.Mesh(
            new THREE.TorusGeometry(0.16, 0.028, 6, 16, Math.PI * 1.3),
            darkMaterial,
        );
        hose.position.set(0.13, 1.5, 0.18);
        hose.rotation.set(0.4, 0.6, 0.9);
        this.playerModel.add(hose);

        // 四肢挂在枢轴上：绕髋 / 肩转，而不是绕几何中心转。
        // 绕中心转的话腿会像钟摆一样甩出去，看着很假。
        for (const side of [-1, 1]) {
            const legPivot = new THREE.Group();
            legPivot.position.set(side * 0.18, 0.6, 0);
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.6, 0.25), darkMaterial);
            leg.position.y = -0.3;
            legPivot.add(leg);
            const boot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.34), suitMaterial);
            boot.position.set(0, -0.56, -0.04);
            legPivot.add(boot);
            this.playerModel.add(legPivot);
            this.limbs.push(legPivot);

            const armPivot = new THREE.Group();
            armPivot.position.set(side * 0.44, 1.34, 0);
            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.18), bodyMaterial);
            arm.position.y = -0.26;
            armPivot.add(arm);
            const glove = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.2), suitMaterial);
            glove.position.y = -0.5;
            armPivot.add(glove);
            this.playerModel.add(armPivot);
            this.limbs.push(armPivot);

            // 肩甲：让上半身有个倒角，转身的时候轮廓更清楚
            const pad = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.34), suitMaterial);
            pad.position.set(side * 0.38, 1.36, 0);
            this.playerModel.add(pad);
        }

        // 头盔工作灯：真人照射 + 一段假体积光。
        // 玩家往前看的时候，光会跟着走，房间一下就有纵深了。
        const lamp = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.08, 0.1, 10),
            visorMaterial,
        );
        lamp.rotation.x = Math.PI / 2;
        lamp.position.set(0, 1.86, -0.16);
        this.playerModel.add(lamp);

        // 工作灯的光束：同样用交叉贴图面，跟着人物朝前照出去
        const beamMaterial = new THREE.MeshBasicMaterial({
            map: this.shaftTexture,
            color: 0x9ff5e6,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
        });
        for (const angle of [0, Math.PI / 2]) {
            const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 4.4), beamMaterial);
            beam.position.set(0, 1.35, -2.2);
            beam.rotation.y = angle;
            this.playerModel.add(beam);
        }

        const spot = new THREE.SpotLight(0xdffcf4, 11, 15, 0.5, 0.8, 1.4);
        spot.position.set(0, 1.7, -0.3);
        const spotTarget = new THREE.Object3D();
        spotTarget.position.set(0, 1.1, -8);
        this.playerModel.add(spotTarget);
        spot.target = spotTarget;
        this.playerModel.add(spot);

        const shadow = new THREE.Mesh(
            new THREE.PlaneGeometry(1.5, 1.5),
            new THREE.MeshBasicMaterial({ map: this.shadowTexture, transparent: true, depthWrite: false }),
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.02;
        this.blobShadow = shadow;

        this.player.add(this.playerModel);
        this.player.add(shadow);
    }

    /** 脚下能踩到的最高平面（地面算 0）。 */
    private supportHeight(nextY?: number): { height: number; box: BoxSpec | null } {
        const layout = this.layout;
        let best = 0;
        let bestBox: BoxSpec | null = null;
        if (!layout) return { height: best, box: bestBox };
        // 正在往下落：这一帧会穿过的平台也算脚下，不然会从平台里掉穿过去
        const falling = nextY !== undefined && nextY < this.position.y;
        const candidates = [...layout.boxes, ...(layout.platforms ?? [])];
        for (const box of candidates) {
            const top = (box.baseY ?? 0) + box.height;
            if (top <= best + 0.001) continue;
            // 太高了踩不上去，得先跳
            if (top > this.position.y + STEP_UP) {
                // 正在往这一层下落：仍然算脚下（不然会穿过去）
                if (!falling || nextY === undefined || top > nextY) continue;
            }
            const overlapX =
                Math.abs(this.position.x - box.x) <= box.width / 2 + PLAYER_RADIUS * 0.5;
            const overlapZ =
                Math.abs(this.position.z - box.z) <= box.depth / 2 + PLAYER_RADIUS * 0.5;
            if (!overlapX || !overlapZ) continue;
            best = top;
            bestBox = box;
        }
        return { height: best, box: bestBox };
    }

    /** 玩家撞到方块时把它推出去。 */
    private resolveCollisions(): void {
        const layout = this.layout;
        if (!layout) return;
        for (const box of [...layout.boxes, ...(layout.platforms ?? [])]) {
            const baseY = box.baseY ?? 0;
            const topY = baseY + box.height;
            // 悬空平台是「单向」的：可以从下面跳穿上去，落下来才会踩住
            if (box.kind === "platform") continue;
            // 站在方块顶上：随便走
            if (this.position.y >= topY - 0.02) continue;
            // 从方块底下钻过去：也放行
            if (baseY >= this.position.y + PLAYER_HEIGHT - 0.02) continue;
            const halfWidth = box.width / 2;
            const halfDepth = box.depth / 2;
            const closestX = Math.max(box.x - halfWidth, Math.min(this.position.x, box.x + halfWidth));
            const closestZ = Math.max(box.z - halfDepth, Math.min(this.position.z, box.z + halfDepth));
            const deltaX = this.position.x - closestX;
            const deltaZ = this.position.z - closestZ;
            const distance = Math.hypot(deltaX, deltaZ);

            if (distance >= PLAYER_RADIUS) continue;
            // 小台阶（弹跳板、矮沿）：直接踩上去，而不是把玩家推开
            if (this.grounded && topY > this.position.y && topY - this.position.y <= STEP_UP) {
                this.position.y = topY;
                continue;
            }

            if (distance > 0.0001) {
                const push = (PLAYER_RADIUS - distance) / distance;
                this.position.x += deltaX * push;
                this.position.z += deltaZ * push;
            } else {
                // 人在方块正中间：往最近的一条边推
                const toLeft = Math.abs(this.position.x - (box.x - halfWidth));
                const toRight = Math.abs(box.x + halfWidth - this.position.x);
                const toBack = Math.abs(this.position.z - (box.z - halfDepth));
                const toFront = Math.abs(box.z + halfDepth - this.position.z);
                const smallest = Math.min(toLeft, toRight, toBack, toFront);
                if (smallest === toLeft) this.position.x = box.x - halfWidth - PLAYER_RADIUS;
                else if (smallest === toRight) this.position.x = box.x + halfWidth + PLAYER_RADIUS;
                else if (smallest === toBack) this.position.z = box.z - halfDepth - PLAYER_RADIUS;
                else this.position.z = box.z + halfDepth + PLAYER_RADIUS;
            }
        }
    }

    /**
     * 答对了：面板变绿。
     *
     * 线索碑解开后会往中央档案柱射一道光，表示这一条已经归档。
     * 门不由这里开——要等解密台也解开，才由 setDecryptReady / openDoor 接手。
     */
    solvePanel(panelId: number): void {
        const visual = this.panelVisuals.get(panelId);
        if (!visual || this.solvedPanels.has(panelId)) return;
        this.solvedPanels.add(panelId);

        const texture = paintPanelTexture(visual.content, this.pinyinMode, true, visual.shape);
        visual.texture.dispose();
        visual.texture = texture;
        const material = visual.screen.material as THREE.MeshBasicMaterial;
        material.map = texture;
        material.needsUpdate = true;
        visual.light.color.setHex(0x7bffb2);
        (visual.glow.material as THREE.SpriteMaterial).color.setHex(0x7bffb2);
        const ringMaterial = visual.ring.material as THREE.MeshStandardMaterial;
        ringMaterial.color.setHex(0x7bffb2);
        ringMaterial.emissive.setHex(0x7bffb2);

        // 线索碑归档：往档案柱射一道光
        if (visual.kind === "clue") this.spawnClueBeam(panelId);
    }

    /** 线索碑归档成功：从碑顶连到档案柱的一道光束。 */
    private spawnClueBeam(panelId: number): void {
        const layout = this.layout;
        const visual = this.panelVisuals.get(panelId);
        if (!layout || !visual) return;
        const panel = layout.panels.find((item) => item.id === panelId);
        if (!panel) return;

        const from = new THREE.Vector3(panel.x, 3.2, panel.z);
        const to = new THREE.Vector3(layout.archive.x, 3.6, layout.archive.z);
        const distance = from.distanceTo(to);
        const mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.05, distance, 8, 1, true),
            new THREE.MeshBasicMaterial({
                color: layout.theme.glow,
                transparent: true,
                opacity: 0.75,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            }),
        );
        mesh.position.copy(from).lerp(to, 0.5);
        mesh.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            to.clone().sub(from).normalize(),
        );
        this.levelGroup.add(mesh);
        this.clueBeams.push({ mesh, panelId });
    }

    /** 档案柱的进度灯：归档几条就亮几盏。 */
    setArchiveProgress(done: number): void {
        this.archiveLamps.forEach((lamp, index) => {
            const material = lamp.material as THREE.MeshStandardMaterial;
            material.emissiveIntensity = index < done ? 1.4 : 0;
            material.color.setHex(index < done ? 0x8dffc0 : 0x2a3358);
        });
    }

    /**
     * 换掉某块面板的内容（题库晚到时用）。
     *
     * 只重画贴图，不重建场景，玩家不会看到画面闪一下。
     */
    updatePanelContent(panelId: number, content: PanelContent): void {
        const visual = this.panelVisuals.get(panelId);
        if (!visual) return;
        visual.content = content;
        const texture = paintPanelTexture(
            content,
            this.pinyinMode,
            this.solvedPanels.has(panelId),
            visual.shape,
        );
        visual.texture.dispose();
        visual.texture = texture;
        const material = visual.screen.material as THREE.MeshBasicMaterial;
        material.map = texture;
        material.needsUpdate = true;
    }

    /** 解密台就绪：悬浮环转起来，线索盘亮起。 */
    setDecryptReady(ready: boolean): void {
        if (this.decryptRing) {
            const material = this.decryptRing.material as THREE.MeshBasicMaterial;
            material.opacity = ready ? 0.85 : 0.25;
        }
        if (this.decryptDisc) {
            const material = this.decryptDisc.material as THREE.MeshBasicMaterial;
            material.opacity = ready ? 0.55 : 0.12;
        }
        const visual = this.layout?.panels.find((panel) => panel.kind === "decrypt");
        if (visual) {
            const panelVisual = this.panelVisuals.get(visual.id);
            if (panelVisual) panelVisual.light.intensity = ready ? 26 : 8;
        }
    }

    /** 门打开：出口缓缓升起，可以走进下一间房。 */
    openDoor(): void {
        this.doorOpen = true;
    }

    /** 玩家是否已经走到门口并且门开着。 */
    private checkDoor(): void {
        const layout = this.layout;
        if (!layout || !this.doorOpen) return;
        // 一扇门只能进一关。换关的那一帧场景还没重建完，
        // 这里再触发一次就会白白跳过一关，所以用过就作废。
        if (this.doorConsumed) return;
        const door = layout.door;
        if (
            this.position.z > layout.depth / 2 + 0.4 &&
            Math.abs(this.position.x - door.x) < door.width / 2 + 1.6
        ) {
            this.doorConsumed = true;
            this.callbacks.onReachDoor();
        }
    }

    private updateCamera(delta: number): void {
        const layout = this.layout;
        if (!layout) return;

        if (this.overviewMode) {
            this.updateOverviewCamera(delta);
            return;
        }

        if (this.view === "first") {
            this.camera.position.set(this.position.x, this.position.y + 1.62, this.position.z);
            const look = new THREE.Vector3(
                -Math.sin(this.yaw) * Math.cos(this.pitch),
                Math.sin(this.pitch),
                -Math.cos(this.yaw) * Math.cos(this.pitch),
            );
            this.camera.lookAt(this.camera.position.clone().add(look));
            return;
        }

        // 竖屏时水平视野很窄，相机要往后拉一点才看得清整个房间
        const portrait = Math.max(0, 1 - this.aspect());
        const distance = CAMERA_DISTANCE * (1 + portrait * 1.15);
        const height = CAMERA_HEIGHT * (1 + portrait * 0.55);
        const wantedHeight = this.position.y + height;
        const offset = new THREE.Vector3(
            Math.sin(this.yaw) * distance,
            0,
            Math.cos(this.yaw) * distance,
        );
        const desired = this.position.clone().add(offset);

        // 别把镜头塞进墙里或面板模型里
        const rayOrigin = new THREE.Vector3(this.position.x, wantedHeight, this.position.z);
        const rayDirection = desired.clone().sub(rayOrigin);
        const rayLength = rayDirection.length();
        rayDirection.normalize();
        const raycaster = new THREE.Raycaster(rayOrigin, rayDirection, 0.1, rayLength);
        const hits = raycaster.intersectObjects(this.blockers, false);
        let cameraHeight = wantedHeight;
        if (hits.length) {
            const hit = hits[0];
            // 留够 1 米的余量：贴到墙面上时墙上的装饰会被放大成横穿画面的亮条
            const allowed = Math.max(3.4, hit.distance - 1);
            desired
                .copy(rayOrigin)
                .add(rayDirection.clone().multiplyScalar(allowed));
            // 靠墙的时候镜头退不开，那就升高一点俯视过去。
            // 直接压到人物身上会挡住整个画面，看着很糟。
            const squeeze = Math.max(0, distance - allowed);
            // 但不能升到天花板以上：穿出天花板以后画面会缺一块
            cameraHeight = Math.min(ROOM_HEIGHT - 0.35, wantedHeight + squeeze * 0.62);
        }
        // 高度按上面的碰撞结果定，水平位置只改前后
        desired.y = cameraHeight;

        // 镜头必须留在房间里面。出生点在南墙附近，镜头往后一退就会
        // 穿到墙外去，从外面看进来就是一片糊，所以要卡在墙内 0.6 米。
        const halfWidth = layout.width / 2 - 0.6;
        const halfDepth = layout.depth / 2 - 0.6;
        desired.x = Math.max(-halfWidth, Math.min(halfWidth, desired.x));
        desired.z = Math.max(-halfDepth, Math.min(halfDepth, desired.z));

        this.camera.position.lerp(desired, Math.min(1, delta * CAMERA_FOLLOW_RATE));
        // 镜头被拉得很近的时候，视线要往上抬一点，
        // 否则画面下半部分全是地板，看着像在俯视地图。
        const horizontal = Math.hypot(
            this.camera.position.x - this.position.x,
            this.camera.position.z - this.position.z,
        );
        const lift = Math.max(0, distance - horizontal) * 0.45;
        const focus = this.position.clone().setY(this.position.y + CAMERA_LOOK_HEIGHT + lift);
        this.camera.lookAt(focus);
    }

    /** 出生点选择：镜头拉到房间上方，所有光环一次看全。 */
    private updateOverviewCamera(delta: number): void {
        const options = this.spawnOptions;
        let minX = 0;
        let maxX = 0;
        let minZ = 0;
        let maxZ = 0;
        if (options.length) {
            minX = Math.min(...options.map((option) => option.x));
            maxX = Math.max(...options.map((option) => option.x));
            minZ = Math.min(...options.map((option) => option.z));
            maxZ = Math.max(...options.map((option) => option.z));
        }
        const centerX = (minX + maxX) / 2;
        const centerZ = (minZ + maxZ) / 2;
        const spreadX = Math.max(8, maxX - minX);
        const spreadZ = Math.max(8, maxZ - minZ);
        const portrait = Math.max(0, 1 - this.aspect());
        const distance = (Math.max(spreadX, spreadZ) * 1.2 + 9) * (1 + portrait * 0.7);
        const desired = new THREE.Vector3(
            centerX,
            distance * 0.58,
            centerZ - distance * 0.78,
        );
        this.camera.position.lerp(desired, Math.min(1, delta * CAMERA_OVERVIEW_RATE));
        this.camera.lookAt(new THREE.Vector3(centerX, 0, centerZ));
    }

    private updateMovement(delta: number): void {
        const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const desired = new THREE.Vector3()
            .add(forward.multiplyScalar(this.input.forward))
            .add(right.multiplyScalar(this.input.right));
        if (desired.lengthSq() > 1) desired.normalize();

        const speed = this.input.run ? RUN_SPEED : WALK_SPEED;
        const target = desired.multiplyScalar(speed);
        const blend = Math.min(1, ACCELERATION * delta);
        this.velocity.lerp(target, blend);

        // ---- 跳跃：地面一次 + 空中再蹬一次 ----
        if (this.grounded) {
            this.coyoteTimer = COYOTE_TIME;
        } else {
            this.coyoteTimer = Math.max(0, this.coyoteTimer - delta);
        }
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - delta);
        if (this.jumpBufferTimer > 0) {
            if (this.grounded || this.coyoteTimer > 0) {
                this.verticalVelocity = JUMP_VELOCITY;
                this.grounded = false;
                this.coyoteTimer = 0;
                this.jumpsLeft = MAX_JUMPS - 1;
                this.jumpBufferTimer = 0;
            } else if (this.jumpsLeft > 0) {
                this.verticalVelocity = JUMP_VELOCITY * 0.92;
                this.jumpsLeft = 0;
                this.jumpBufferTimer = 0;
            }
        }

        // ---- 水平移动 ----
        this.position.addScaledVector(this.velocity, delta);

        // 万一算出非法值（NaN），把玩家放回出生点，别让整个场景卡死
        if (
            !Number.isFinite(this.position.x) ||
            !Number.isFinite(this.position.y) ||
            !Number.isFinite(this.position.z)
        ) {
            const spawn = this.layout?.spawn;
            this.position.set(spawn?.x ?? 0, 0, spawn?.z ?? 0);
            this.velocity.set(0, 0, 0);
            this.verticalVelocity = 0;
            this.grounded = true;
        }

        // ---- 竖直积分 + 落地 ----
        this.verticalVelocity = Math.max(
            -MAX_FALL_SPEED,
            this.verticalVelocity - GRAVITY * delta,
        );
        const nextY = this.position.y + this.verticalVelocity * delta;
        const support = this.supportHeight(nextY);
        this.position.y = nextY;
        const onBouncePad = support.box?.kind === "bounce";
        // 不在弹跳板上时重新武装：走下来再踩上去还能再弹一次
        if (!onBouncePad) this.bounceArmed = true;
        if (this.position.y <= support.height && this.verticalVelocity <= 0) {
            this.position.y = support.height;
            this.verticalVelocity = 0;
            this.grounded = true;
            this.jumpsLeft = MAX_JUMPS;
            if (onBouncePad && this.bounceArmed) {
                // 弹跳板：直接给一个向上的冲量
                this.bounceArmed = false;
                this.verticalVelocity = BOUNCE_VELOCITY;
                this.grounded = false;
                this.jumpsLeft = 1;
                this.callbacks.onBouncePad?.();
            }
        } else {
            this.grounded = false;
        }

        this.resolveCollisions();

        this.walking = this.velocity.lengthSq() > 0.6;
        if (this.walking) {
            this.walkPhase += delta * (this.input.run ? 13 : 9);
            // 人物朝向跟着视角走（第三人称射击游戏的标准做法）：
            // 侧面平移时身体不转，只有转视角才转身。
            // 模型的正面是局部 -Z，正好跟视角前方一致。
            const current = this.playerModel.rotation.y;
            let diff = this.yaw - current;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            this.playerModel.rotation.y += diff * Math.min(1, delta * 12);
        }
    }

    private updateNearPanel(): void {
        const layout = this.layout;
        if (!layout) return;
        // 找最近的一块面板：线索碑、训练碑、解密台都算
        let nearest: PanelSpec | null = null;
        let nearestDistance = Infinity;
        for (const panel of layout.panels) {
            const distance = Math.hypot(this.position.x - panel.x, this.position.z - panel.z);
            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearest = panel;
            }
        }
        const inside = nearest !== null && nearestDistance < PANEL_REACH;
        const id = inside ? nearest!.id : null;
        if (id !== this.nearPanelId || nearest?.kind !== this.nearPanelKind) {
            this.nearPanelId = id;
            this.nearPanelKind = inside ? nearest!.kind : null;
            this.callbacks.onNearPanel(inside ? nearest : null, nearestDistance);
        }
    }

    private updateAnimations(delta: number, elapsed: number): void {
        // 彩蛋：自转 + 上下浮动
        this.eggMeshes.forEach((entry, index) => {
            entry.mesh.rotation.y += delta * 1.1;
            entry.mesh.position.y = entry.spec.y + Math.sin(elapsed * 2 + index) * 0.18;
        });

        // 弹跳板：一直呼吸，踩上去时更亮
        this.bouncePads.forEach((pad) => {
            const material = pad.glow.material as THREE.MeshBasicMaterial;
            material.opacity = 0.7 + Math.sin(elapsed * 6) * 0.3;
        });

        // 四肢交替摆动：腿和手反着来，走起来才有节奏。
        this.limbs.forEach((limb, index) => {
            const isLeg = index % 2 === 0;
            const phase = isLeg ? this.walkPhase : this.walkPhase + Math.PI;
            const swing = isLeg ? 0.62 : 0.42;
            if (this.walking) {
                limb.rotation.x = Math.sin(phase) * swing;
            } else {
                limb.rotation.x *= 0.85;
            }
        });

        const bob = this.walking ? Math.abs(Math.sin(this.walkPhase)) * 0.08 : Math.sin(elapsed * 2.2) * 0.03;
        this.playerModel.position.y = bob;
        if (this.blobShadow) this.blobShadow.scale.setScalar(1 - bob * 0.5);

        // 每块面板都微微上下浮动，光晕也在呼吸
        this.panelVisuals.forEach((visual, index) => {
            visual.float.position.y = Math.sin(elapsed * 1.6 + index * 0.5) * 0.09;
            const glowMaterial = visual.glow.material as THREE.SpriteMaterial;
            glowMaterial.opacity = 0.3 + Math.sin(elapsed * 2.6 + index * 0.8) * 0.1;
        });

        // 档案柱：光环慢慢转，指示灯呼吸
        if (this.archiveHalo) {
            this.archiveHalo.rotation.z += delta * 0.7;
            const material = this.archiveHalo.material as THREE.MeshBasicMaterial;
            material.opacity = 0.4 + Math.sin(elapsed * 2) * 0.12;
        }
        this.archiveLamps.forEach((lamp, index) => {
            const material = lamp.material as THREE.MeshStandardMaterial;
            if (material.emissiveIntensity <= 0) return;
            material.emissiveIntensity = 1.1 + Math.sin(elapsed * 3 + index) * 0.35;
        });

        // 解密台：悬浮环自转，线索盘呼吸
        if (this.decryptRing) {
            this.decryptRing.rotation.z += delta * 1.4;
        }
        if (this.decryptDisc) {
            const material = this.decryptDisc.material as THREE.MeshBasicMaterial;
            material.opacity = Math.min(0.85, material.opacity + delta * 0.5);
        }

        // 归档光束：往档案柱方向流动，暗示「这条已经收进去了」
        this.clueBeams.forEach((beam, index) => {
            const material = beam.mesh.material as THREE.MeshBasicMaterial;
            material.opacity = 0.4 + Math.sin(elapsed * 2.4 + index * 0.7) * 0.25;
        });

        const targetProgress = this.doorOpen ? 1 : 0;
        this.doorProgress += (targetProgress - this.doorProgress) * Math.min(1, delta * 2.2);
        if (this.doorSlab) {
            this.doorSlab.position.y = 2.3 + this.doorProgress * 4.9;
        }
        if (this.doorPortal) {
            const material = this.doorPortal.material as THREE.MeshBasicMaterial;
            material.opacity =
                0.16 + this.doorProgress * 0.4 + Math.sin(elapsed * 3) * 0.05 * this.doorProgress;
        }

        // 指引标：菱形自转、光环始终朝着镜头。
        // 玩家走近目标时整个标缩小，免得挡住要看的面板。
        if (this.waypoint.visible) {
            if (this.waypointSpin) {
                this.waypointSpin.rotation.y += delta * 1.6;
                this.waypointSpin.rotation.x += delta * 0.8;
                this.waypointSpin.position.y = 2.6 + Math.sin(elapsed * 2.4) * 0.16;
            }
            if (this.waypointHalo) {
                this.waypointHalo.quaternion.copy(this.camera.quaternion);
                this.waypointHalo.position.y = this.waypointSpin?.position.y ?? 2.6;
            }
            const gap = Math.hypot(
                this.position.x - this.waypoint.position.x,
                this.position.z - this.waypoint.position.z,
            );
            const scale = Math.max(0.35, Math.min(1, (gap - 2.4) / 4));
            this.waypoint.scale.setScalar(scale);
            // 走到跟前就淡掉：不然信标会贴在人物身上，像背了个灯
            const fade = Math.max(0, Math.min(1, (gap - 1.8) / 1.6));
            this.waypointMaterials.forEach((material, index) => {
                material.opacity = (this.waypointOpacityBase[index] ?? 1) * fade;
            });
        }
    }

    private loop = () => {
        if (this.disposed) return;
        this.frame = requestAnimationFrame(this.loop);
        const now = performance.now();
        const delta = Math.min((now - this.lastFrameTime) / 1000, 0.05);
        this.lastFrameTime = now;
        this.elapsedTime += delta;
        const elapsed = this.elapsedTime;

        this.checkPerformance(now);
        this.updateMovement(delta);
        this.updateCamera(delta);
        this.updateNearPanel();
        this.updateEasterEggs();
        this.updateAnimations(delta, elapsed);
        this.checkDoor();

        this.player.position.copy(this.position);
        this.renderer.render(this.scene, this.camera);
        if (process.env.NODE_ENV !== "production") this.captureSample();
    };

    /** 读一小块画面像素，给自动化验收判断「画面是不是空的」。 */
    private captureSample(): void {
        const gl = this.renderer.getContext();
        const width = gl.drawingBufferWidth;
        const height = gl.drawingBufferHeight;
        if (!width || !height) return;
        const pixels = new Uint8Array(4 * 16);
        gl.readPixels(
            Math.max(0, Math.floor(width / 2) - 2),
            Math.max(0, Math.floor(height / 2) - 2),
            4,
            4,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            pixels,
        );
        this.debugSample = Array.from(pixels);
    }

    dispose(): void {
        this.disposed = true;
        cancelAnimationFrame(this.frame);
        const canvas = this.renderer.domElement;
        canvas.removeEventListener("pointerdown", this.handlePointerDown);
        window.removeEventListener("pointerup", this.handlePointerUp);
        window.removeEventListener("pointermove", this.handlePointerMove);
        canvas.removeEventListener("contextmenu", this.handleContextMenu);
        window.removeEventListener("resize", this.handleResize);

        this.scene.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (mesh.geometry) mesh.geometry.dispose();
            const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
            if (Array.isArray(material)) material.forEach((item) => item.dispose());
            else if (material) material.dispose();
        });
        this.floorTexture.dispose();
        this.glowTexture.dispose();
        this.shadowTexture.dispose();
        this.renderer.dispose();
        if (canvas.parentElement) canvas.parentElement.removeChild(canvas);
    }
}

/** 给定关卡盒子，测试用：判断一个点是否落在方块里。 */
export function pointInsideBox(x: number, z: number, box: BoxSpec): boolean {
    return Math.abs(x - box.x) <= box.width / 2 && Math.abs(z - box.z) <= box.depth / 2;
}
