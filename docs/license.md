# 许可说明

## 1. 项目许可

- **代码**：MIT，见根目录 `LICENSE`。
- **原创美术与数据**（模型、贴图、图鉴插画、物种 JSON 等）：CC BY 4.0。

## 2. 第三方组件

| 组件 | 许可 |
| --- | --- |
| Tauri | MIT / Apache-2.0 |
| React / React DOM | MIT |
| Vite | MIT |
| three.js | MIT |
| @react-three/fiber | MIT |
| @react-three/drei | MIT |
| TypeScript | Apache-2.0 |
| Vitest | MIT |

新增依赖必须在 PR 中登记许可证；不兼容 MIT 发布的依赖不得进入主线。

## 3. 生成内容政策

- 所有 2D 生图在本地 ComfyUI 完成，不上传云端。
- 生成记录（prompt、seed、工作流版本、模型哈希）写入 `assets/manifest.csv`。
- 不使用来源不明或版权受限的参考图作为 ControlNet 输入。
- 字体、音频、第三方模型单独登记，不默认套用 CC BY 4.0。

## 4. 贡献规则

- 提交即同意以 MIT（代码）/ CC BY 4.0（美术与数据）授权。
- 引入第三方素材需附来源链接与许可原文。
- 禁止提交真实野生动物交易渠道、盗猎教程或规避法律的内容。
