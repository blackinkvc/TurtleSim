# 工具链与环境记录

## 1. 本机现状（P0 启动时）

| 工具 | 状态 |
| --- | --- |
| Node.js | 26.13.1 |
| npm | 11.20.0 |
| Git | 2.56.0 |
| Rust / cargo | 安装中（并行进行） |
| Blender | 未安装 |
| ComfyUI | 常见路径未发现 |

## 2. 依赖选型

| 用途 | 选择 |
| --- | --- |
| 桌面壳 | Tauri 2 |
| 前端 | React 19 + TypeScript + Vite |
| 3D | three.js + @react-three/fiber + drei |
| 内核 | Rust crate `sim-core` |
| 测试 | vitest（前端）、cargo test（内核） |
| 图标 | `tools/make_icons.mjs`（零依赖生成 PNG/ICO） |

## 3. 常用命令

```powershell
npm --prefix apps/desktop install
npm run dev
npm run typecheck
npm run build
npm test
npm run tauri dev
cargo test -p sim-core
cargo fmt --all --check
cargo clippy -p sim-core --all-targets -- -D warnings
```

Rust 安装完成后需确认：

```powershell
cargo --version
rustc --version
```

Tauri 在 Windows 上还需要 WebView2 与 MSVC 构建工具；Linux 需要
`libwebkit2gtk-4.1-dev` 等（见 CI 配置）。

## 4. 3D 与生图管线

- Blender：`tools/blender/export_turtle.py`，无头模式导出 GLB。
  - 安装后验证：`blender --background --python tools/blender/export_turtle.py -- --species mauremys_reevesii`
- ComfyUI：`tools/comfy/gen_assets.py`，本地 API 批量出图。
  - 需要一个 API 格式的工作流 JSON，路径通过 `--workflow` 传入。
  - 端口默认 `http://127.0.0.1:8188`。
  - 只用于图鉴插画、头像、UI、证书；不替代 3D。

## 5. MCP / Skill 使用清单

| 名称 | 用途 | 状态 |
| --- | --- | --- |
| `game-design-theory` | 数值与循环 | 可用 |
| `game-engine` | WebGL / 循环实现 | 可用 |
| `game-ui-design` / `game-ui-ux` | HUD 与菜单 | 可用 |
| `frontend-design` | 界面视觉 | 可用 |
| `better-ui` | 细节打磨 | 可用 |
| `TRAE-code-review` | PR 审查 | 可用 |
| Blender MCP | Blender 自动化 | 待安装 |
| ComfyUI MCP | 生图调度 | 待安装 |
| Playwright MCP | UI 回归 | 待安装 |
| Context7 | 文档检索 | 待安装 |

引入标准：近 6 个月活跃、MIT/Apache 等兼容许可、权限最小化、安装后留痕版本与哈希。

## 6. 当前阻塞

1. **MSVC 链接器缺失**：Rust 1.100.0 已安装，`cargo check` / `clippy` / `fmt` 均通过，但 `cargo test` 与 `tauri dev` 报 `linker link.exe not found`。已确认 Visual Studio 2022 存在，但未安装 C++ 工作负载。
   - 修复：在 Visual Studio Installer 勾选“使用 C++ 的桌面开发”，或执行：
     ```powershell
     winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
     ```
2. 未安装 Blender → 真实 GLB 未产出，P0 使用占位几何体。
3. 未发现 ComfyUI → 未产出真实生图，仅交付脚本与约定。

## 7. P0 验证记录

| 项目 | 结果 |
| --- | --- |
| `tsc --noEmit` | 通过 |
| `vite build` | 通过（产物约 1.17MB，three.js 主包） |
| `vitest run` | 通过（2 个画质档位用例） |
| `cargo check -p sim-core --all-targets` | 通过 |
| `cargo clippy -p sim-core -- -D warnings` | 通过 |
| `cargo fmt --all --check` | 通过 |
| `cargo test -p sim-core` | 阻塞：缺 MSVC `link.exe` |
| `tauri dev` | 阻塞：同上 |
| 独立窗口预览 | 已用 Chrome `--app` 模式打开 `http://127.0.0.1:5173` |

## 8. 常驻录制（构建过程归档）

- 启动（隐藏窗口）：
  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File tools/live_record.ps1
  ```
- 分段输出：`docs/media/live/session-*.mp4`，每 5 分钟一段，fragmented MP4，录制中可读。
- 叠加信息：`tools/live_overlay.ps1` 每 2 秒把 `tools/live/state.json` 渲染成 `line-0..9.txt`，由 ffmpeg 的 10 个 drawtext 烧录到右上角。
- 叠加内容：任务、提示词、当前动作、代码、改动、tokens（估算）、agent、模型、时间、连续录制时长。
- 说明：
  - 录制为桌面级（窗口开关不影响录制），代价是画面包含桌面其他内容。
  - token 数不是运行时计量，是当前会话的估算值，仅作过程标注。
  - 单段 5 分钟；长期归档需自行清理 `docs/media/live/`。
  - 停止录制：结束 `live_record.ps1`、`live_overlay.ps1` 与 `ffmpeg` 进程即可。
