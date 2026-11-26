# 资产许可与来源登记

本目录下所有**原创** 3D 模型、贴图、图鉴插画、头像、UI 装饰，按 **CC BY 4.0** 发布
（与仓库代码的 MIT 许可相互独立）。

## 登记要求

1. 每个新增素材写入 `assets/manifest.csv`，至少包含：
   `path,kind,source,author,license,created_at,prompt,seed,workflow_version,model_hash`
2. 生成类素材必须记录 prompt、seed、工作流版本与模型哈希，保证可复现。
3. 第三方素材（字体、音效、外部模型）单独列出，保留原始许可，不默认 CC BY 4.0。
4. 禁止放入来源不明、版权不清或含真实个体隐私信息的素材。

## 当前状态

P0 阶段无真实资产入库；占位几何体由代码生成，不占用本目录。
