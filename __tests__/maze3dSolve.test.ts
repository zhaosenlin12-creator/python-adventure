/**
 * 3D 编程迷宫 —— 自动解法
 */
import { applyCommand, createRunState, type RunState } from '@/lib/maze3d/engine';
import { DIFFICULTIES, createLevel, type Level3D } from '@/lib/maze3d/level';
import {
    commandsToPython,
    routeHasTrap,
    solveIntoTrap,
    solveLevel,
    solveLevelWithCoins,
} from '@/lib/maze3d/solve';
import type { SolveCommand } from '@/lib/maze3d/solve';
const COMMANDS = { move: 'forward', left: 'left', right: 'right' } as const;
function simulate(
    level: Level3D,
    commands: SolveCommand[],
): { state: RunState; status: string } {
    let state = createRunState(level);
    for (const command of commands) {
        const outcome = applyCommand(level, state, COMMANDS[command]);
        state = outcome.state;
        if (outcome.kind === 'trap' || outcome.kind === 'exit' || outcome.kind === 'blocked') {
            return { state, status: outcome.kind };
        }
    }
    return { state, status: 'done' };
}
describe('solveLevel', () => {
    it.each(DIFFICULTIES)('$id 的解法能走到出口且不踩陷阱', (config) => {
        const level = createLevel(config.id);
        const commands = solveLevel(level);
        expect(commands.length).toBeGreaterThan(0);
        expect(routeHasTrap(level, commands)).toBe(false);
        const { status, state } = simulate(level, commands);
        expect(status).toBe('exit');
        expect({ x: state.x, z: state.z }).toEqual(level.exit);
    });
    it.each(DIFFICULTIES)('$id 顺路捡金币的解法能拿齐金币并通关', (config) => {
        const level = createLevel(config.id);
        const python = solveLevelWithCoins(level);
        expect(python).toContain('move()');
        const commands = python
            .split('\n')
            .map((line) =>
                line.trim() === 'turn_left()' ? 'left' : line.trim() === 'turn_right()' ? 'right' : 'move',
            ) as SolveCommand[];
        const { status, state } = simulate(level, commands);
        expect(status).toBe('exit');
        expect(state.coins).toHaveLength(level.coins.length);
    });
});
describe('commandsToPython', () => {
    it('翻译成可以直接贴进代码框的 Python', () => {
        expect(commandsToPython(['move', 'left', 'right'])).toBe('move()\nturn_left()\nturn_right()');
    });
});
describe('solveIntoTrap', () => {
    it.each(DIFFICULTIES)('$id 能造出一条真的撞上陷阱门的路线', (config) => {
        const level = createLevel(config.id);
        const commands = solveIntoTrap(level);
        expect(commands.length).toBeGreaterThan(0);
        const { status } = simulate(level, commands);
        expect(status).toBe('trap');
    });
});
