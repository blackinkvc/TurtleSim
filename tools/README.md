# 本地工具

所有脚本均可在后台静默运行，不弹出额外终端窗口。

## make_icons.mjs

生成 Tauri 图标（PNG + ICO），零第三方依赖：

```powershell
node tools/make_icons.mjs
```

产物写入 `apps/desktop/src-tauri/icons/`。

## blender/export_turtle.py

用 Blender 无头模式生成低模龟并导出 GLB：

```powershell
blender --background --python tools/blender/export_turtle.py -- --species mauremys_reevesii
```

默认输出 `assets/species/<species>/model.glb`。P0 仅生成占位造型，P1 再补骨骼与动画。

## comfy/gen_assets.py

调用本地 ComfyUI API 批量出图（图鉴插画 / 头像 / UI）：

```powershell
python tools/comfy/gen_assets.py --workflow tools/comfy/workflow_api.json --prompt "..." --seed 20261126 --out assets/species/mauremys_reevesii/portrait.png
```

约定：

- 工作流必须是 ComfyUI 的 **API 格式** JSON。
- 其中可用占位符 `{{PROMPT}}`、`{{NEGATIVE}}`、`{{SEED}}`，脚本会替换。
- 服务地址默认 `http://127.0.0.1:8188`，可用 `--server` 覆盖。
- 结果会追加记录到 `assets/manifest.csv`。
