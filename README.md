# TurtleSim · 龟纪

龟类养成 / 收集 / 轻经营模拟器。Tauri 2 桌面端，三端（Windows / macOS / Linux）共用一份代码。

当前状态：**P0 骨架阶段**（规划见工作区 `龟类养成模拟器-项目长程规划.md` v1.2）。

## 技术栈

- 壳：Tauri 2（Rust）
- 界面：React 19 + TypeScript + Vite
- 3D：three.js + @react-three/fiber + drei
- 模拟内核：`crates/sim-core`（纯 Rust、确定性、无 IO）
- 资产：Blender 导出 GLB / KTX2；本地 ComfyUI + ZImage 生图（仅 2D 插画/头像/UI）

## 快速开始

```powershell
npm --prefix apps/desktop install
npm run dev          # 浏览器预览（无 Tauri 内核）
npm run tauri dev    # 桌面壳（需 Rust + Windows 的 MSVC C++ 生成工具）
npm run typecheck
npm run build
```

Windows 上运行 `tauri dev` 需要 Visual Studio 2022 的“使用 C++ 的桌面开发”工作负载（提供 `link.exe`）。

Rust 内核测试：

```powershell
cargo test -p sim-core
```

## 目录

```
apps/desktop/          桌面应用（React 界面 + 3D 场景 + src-tauri）
crates/sim-core/       确定性模拟内核（tick / 环境 / 基因 / 经济）
packages/data/         数据驱动内容（物种 JSON）
assets/                3D 模型、生图产物、许可清单
tools/                 Blender 导出、ComfyUI 批处理、图标生成
docs/                  架构、内容、工具链、许可、ADR
```

## 许可

- 代码：MIT（见 `LICENSE`）
- 原创美术与数据：CC BY 4.0（见 `assets/_license.md`）
- 第三方素材与工具：逐项登记在 `assets/_license.md`

## P0 说明

本机尚未安装 Blender 与 ComfyUI，因此：

- 3D 先用 three.js 占位几何体验证场景、相机、画质档位与性能探针；Blender 导出脚本已就绪（`tools/blender/`）。
- 生图只交付批处理脚本与调用约定（`tools/comfy/`），不产出真实图片。
