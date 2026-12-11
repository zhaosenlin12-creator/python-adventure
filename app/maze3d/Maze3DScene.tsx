"use client";

/**
 * 3D 迷宫的挂载壳。
 *
 * 场景依赖 WebGL，必须等浏览器再挂，所以服务端渲染那一段先跳过。
 */

import dynamic from "next/dynamic";
import GameLoading from "@/components/ui/GameLoading";

const Maze3DGame = dynamic(() => import("@/components/maze3d/Maze3DGame"), {
    ssr: false,
    loading: () => <GameLoading className="bg-[#07060c]" />,
});

export default function Maze3DScene() {
    return <Maze3DGame />;
}
