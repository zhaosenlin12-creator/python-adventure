/**
 * 3D 迷宫的自动解法。
 *
 * 用状态搜索（位置 × 朝向）找到最短通关路线，再翻译成
 * move() / turn_left() / turn_right() 的指令序列。
 *
 * 两个用处：
 * 1. 验收脚本需要一条一定能通关的路线，才能真正跑到结算面板；
 * 2. 玩家卡住时可以给一句提示（比直接给答案更有用）。
 */

import { createRunState, type RunState } from './engine';
import { DIR_VECTORS, type Cell, type Facing, type Level3D, canWalk, cellKey } from './level';

export type SolveCommand = 'move' | 'left' | 'right';

/**
 * 求从当前状态走到指定格子的最短指令序列。
 * 走不通（理论上不会发生，迷宫是连通的）返回空数组。
 */
export function solveTo(
    level: Level3D,
    target: Cell,
    from: RunState = createRunState(level),
): SolveCommand[] {
    const startKey = (x: number, z: number, facing: Facing) => `${x},${z},${facing}`;
    const start = startKey(from.x, from.z, from.facing);

    // 前驱表：key -> { prev, command }
    const cameFrom = new Map<string, { prev: string; command: SolveCommand }>();
    const seen = new Set<string>([start]);
    const queue: Array<{ x: number; z: number; facing: Facing }> = [
        { x: from.x, z: from.z, facing: from.facing },
    ];

    let goalKey: string | null = null;

    for (let head = 0; head < queue.length; head++) {
        const current = queue[head];
        if (current.x === target.x && current.z === target.z) {
            goalKey = startKey(current.x, current.z, current.facing);
            break;
        }

        const forward = DIR_VECTORS[current.facing];
        const fx = current.x + forward.dx;
        const fz = current.z + forward.dz;
        if (canWalk(level, fx, fz)) {
            const key = startKey(fx, fz, current.facing);
            if (!seen.has(key)) {
                seen.add(key);
                cameFrom.set(key, {
                    prev: startKey(current.x, current.z, current.facing),
                    command: 'move',
                });
                queue.push({ x: fx, z: fz, facing: current.facing });
            }
        }

        const turns: Array<[1 | -1, SolveCommand]> = [
            [-1, 'left'],
            [1, 'right'],
        ];
        for (const turn of turns) {
            const facing = (((current.facing + turn[0]) % 4 + 4) % 4) as Facing;
            const key = startKey(current.x, current.z, facing);
            if (seen.has(key)) continue;
            seen.add(key);
            cameFrom.set(key, {
                prev: startKey(current.x, current.z, current.facing),
                command: turn[1],
            });
            queue.push({ x: current.x, z: current.z, facing });
        }
    }

    if (!goalKey) return [];

    const commands: SolveCommand[] = [];
    let cursor: string | undefined = goalKey;
    while (cursor && cursor !== start) {
        const step = cameFrom.get(cursor);
        if (!step) break;
        commands.unshift(step.command);
        cursor = step.prev;
    }
    return commands;
}

/** 求从当前状态走到出口的最短指令序列。 */
export function solveLevel(level: Level3D, from: RunState = createRunState(level)): SolveCommand[] {
    return solveTo(level, level.exit, from);
}

/** 把指令序列翻译成可以贴进代码框的 Python。 */
export function commandsToPython(commands: SolveCommand[]): string {
    return commands
        .map((command) => {
            if (command === 'move') return 'move()';
            if (command === 'left') return 'turn_left()';
            return 'turn_right()';
        })
        .join('\n');
}

/** 走一步后的状态（纯函数，方便测试和复用）。 */
function advance(level: Level3D, state: RunState, command: SolveCommand): RunState {
    if (command === 'left') return { ...state, facing: (((state.facing + 3) % 4) as Facing) };
    if (command === 'right') return { ...state, facing: (((state.facing + 1) % 4) as Facing) };
    const dir = DIR_VECTORS[state.facing];
    const x = state.x + dir.dx;
    const z = state.z + dir.dz;
    if (!canWalk(level, x, z)) return state;
    return { ...state, x, z, steps: state.steps + 1 };
}

/** 从指定状态出发，顺路把金币也捡了，再走到出口。 */
export function solveLevelWithCoins(level: Level3D, from: RunState = createRunState(level)): string {
    const visited = new Set<string>(from.coins);
    const commands: SolveCommand[] = [];
    let state = from;

    const goTo = (target: Cell): void => {
        const plan = solveTo(level, target, state);
        for (const command of plan) {
            if (command === 'move') {
                const dir = DIR_VECTORS[state.facing];
                const nx = state.x + dir.dx;
                const nz = state.z + dir.dz;
                if (!canWalk(level, nx, nz)) break;
                visited.add(cellKey(nx, nz));
            }
            state = advance(level, state, command);
            commands.push(command);
        }
    };

    for (const coin of level.coins) {
        if (visited.has(cellKey(coin.x, coin.z))) continue;
        goTo(coin);
    }
    goTo(level.exit);

    return commandsToPython(commands);
}

/** 这条路线上有没有陷阱门：有就提醒玩家先绕开。 */
export function routeHasTrap(level: Level3D, commands: SolveCommand[]): boolean {
    let state = createRunState(level);
    for (const command of commands) {
        if (command === 'move') {
            const dir = DIR_VECTORS[state.facing];
            const nx = state.x + dir.dx;
            const nz = state.z + dir.dz;
            if (!canWalk(level, nx, nz)) continue;
            const trap = level.doors.find((door) => !door.correct && door.x === nx && door.z === nz);
            if (trap) return true;
        }
        state = advance(level, state, command);
    }
    return false;
}

/**
 * 造一条「专门去撞陷阱门」的路线。
 *
 * 用来验证陷阱门那道 Python 题确实会出现、答对之后会把人弹回来。
 */
export function solveIntoTrap(level: Level3D, from: RunState = createRunState(level)): SolveCommand[] {
    const trap = level.doors.find((door) => !door.correct);
    if (!trap) return [];
    // 陷阱门在死路上，只有一个可走的邻居：从那个邻居走进去
    const neighbour = DIR_VECTORS.map((dir) => ({ x: trap.x + dir.dx, z: trap.z + dir.dz })).find(
        (cell) => canWalk(level, cell.x, cell.z),
    );
    if (!neighbour) return [];
    const approach = solveTo(level, neighbour, from);
    // 站到邻居后转向陷阱门，再迈一步
    const facing = approach.length > 0 ? facingAfter(approach, from.facing) : from.facing;
    const direction = DIR_VECTORS.findIndex((dir) => dir.dx === trap.x - neighbour.x && dir.dz === trap.z - neighbour.z);
    const commands: SolveCommand[] = [...approach];
    let current = facing;
    while (current !== (direction as Facing)) {
        current = (((current + 1) % 4) as Facing);
        commands.push('right');
    }
    commands.push('move');
    return commands;
}

/** 走完一段指令之后的朝向。 */
function facingAfter(commands: SolveCommand[], start: Facing): Facing {
    let facing = start;
    for (const command of commands) {
        if (command === 'left') facing = (((facing + 3) % 4) as Facing);
        else if (command === 'right') facing = (((facing + 1) % 4) as Facing);
    }
    return facing;
}
