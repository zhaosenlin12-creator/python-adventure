"use client";

/**
 * 创意工坊编辑器页面
 * Requirements: 1.2 - 创意工坊入口和编辑器界面
 * 
 * 使用动态导入禁用SSR，因为Phaser需要window对象
 */

import dynamic from "next/dynamic";
import GameLoading from "@/components/ui/GameLoading";

// 动态导入编辑器内容组件，禁用SSR
const EditorPageContent = dynamic(
  () => import("@/components/editor/EditorPageContent"),
  {
    ssr: false,
    loading: () => <GameLoading />,
  }
);

export default function EditorPage() {
  return <EditorPageContent />;
}
