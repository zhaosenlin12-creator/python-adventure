import type { Metadata, Viewport } from "next";

import Maze3DScene from "./Maze3DScene";

export const metadata: Metadata = {
    title: "3D 编程迷宫 · 编程冒险岛",
    description:
        "在 3D 迷宫里写 Python：用 move()、turn_left() 让角色走出迷宫，撞到陷阱门就答一道 Python 题。",
};

// 根布局为了像素世界用了 initial-scale=0.5，3D 场景这里要按真实比例显示。
export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    maximumScale: 1,
    userScalable: false,
    viewportFit: "cover",
    themeColor: "#07060c",
};

export default function Maze3DPage() {
    return <Maze3DScene />;
}
