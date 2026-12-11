"use client";

/**
 * 弹窗 / 面板内部统一的「加载中 / 出错 / 空状态」。
 *
 * 之前工坊、社区、代码研究各自写了一套：有的是一行「加载中...」，
 * 有的是红框加原始报错，文案风格也不一样。这里统一成三个小部件，
 * 只保留一句人能看懂的话 + 一个明确的动作。
 */

import { AlertTriangle, Inbox, Loader2, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

interface GamePanelLoadingProps {
    label?: string;
    className?: string;
}

/** 面板加载态：转圈 + 一句话 */
export function GamePanelLoading({ label = "加载资源中", className = "" }: GamePanelLoadingProps) {
    return (
        <div
            className={`flex flex-col items-center justify-center gap-3 py-12 text-center ${className}`}
            data-testid="game-panel-loading"
        >
            <Loader2 className="h-7 w-7 animate-spin text-cyan-300" />
            <span className="text-sm text-slate-300">{label}</span>
        </div>
    );
}

interface GamePanelErrorProps {
    title?: string;
    message?: string;
    onRetry?: () => void;
    retryLabel?: string;
    className?: string;
}

/** 面板错误态：说清楚发生了什么，给一个重试按钮 */
export function GamePanelError({
    title = "出了点小问题",
    message = "请稍后再试",
    onRetry,
    retryLabel = "重试",
    className = "",
}: GamePanelErrorProps) {
    return (
        <div
            className={`flex flex-col items-center justify-center gap-3 py-10 text-center ${className}`}
            data-testid="game-panel-error"
        >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300">
                <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="text-sm font-medium text-slate-100">{title}</div>
            <div className="max-w-xs text-xs leading-5 text-slate-400">{message}</div>
            {onRetry ? (
                <button
                    type="button"
                    onClick={onRetry}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs text-slate-200 transition hover:bg-white/10"
                >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {retryLabel}
                </button>
            ) : null}
        </div>
    );
}

interface GamePanelEmptyProps {
    title: string;
    description?: string;
    action?: ReactNode;
    className?: string;
}

/** 面板空状态：没有内容时也不留一片空白 */
export function GamePanelEmpty({ title, description, action, className = "" }: GamePanelEmptyProps) {
    return (
        <div
            className={`flex flex-col items-center justify-center gap-3 py-12 text-center ${className}`}
            data-testid="game-panel-empty"
        >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/5 text-slate-400">
                <Inbox className="h-5 w-5" />
            </span>
            <div className="text-sm font-medium text-slate-100">{title}</div>
            {description ? <div className="max-w-xs text-xs leading-5 text-slate-400">{description}</div> : null}
            {action}
        </div>
    );
}
