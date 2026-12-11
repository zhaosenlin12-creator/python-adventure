"use client";

/**
 * 全站统一的「加载资源中」画面。
 *
 * 以前每个页面各写一套：有的显示「正在加载战役关卡…」，有的写「加载 3D 场景资源中」，
 * 还有的带个大 emoji。信息越具体越像在暴露资源来源，家长和学生看了反而困惑。
 * 现在统一成一句话 + 一个进度条，谁都一样，干净。
 */

interface GameLoadingProps {
    /** 主标题，默认「加载资源中」 */
    title?: string;
    /** 副标题，留空就不显示 */
    subtitle?: string;
    /** 背景色，默认深蓝夜色 */
    className?: string;
}

export default function GameLoading({
    title = "加载资源中",
    subtitle = "",
    className = "bg-[#0a0e27]",
}: GameLoadingProps) {
    return (
        <div
            className={`flex min-h-screen w-full items-center justify-center px-4 ${className}`}
            data-testid="game-loading"
        >
            <div className="w-full max-w-xs text-center">
                <div className="font-pixel text-lg text-cyan-200">{title}</div>
                <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-1/3 animate-[loading-sweep_1.1s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-cyan-400 to-sky-300" />
                </div>
                {subtitle ? (
                    <p className="mt-3 text-xs text-slate-400">{subtitle}</p>
                ) : null}
            </div>
        </div>
    );
}
