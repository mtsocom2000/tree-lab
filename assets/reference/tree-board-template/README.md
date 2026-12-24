# 四视建模参考板模板（tree-board-template）

本目录把已验证的 **Google / Gemini 版** 四视建模参考板固化为可复用模板：

- 固定版式、配色、栏目、数量与 API 参数；
- 每个新树种只需填写一份 `species.json`；
- `build-prompt.mjs` 负责校验并生成提示词（**不调用 API**）；
- `generate-image.mjs` 负责按固定参数只生成 **1 张** 图并保存生成记录；
- 图片仍需按本文的验收清单人工看图确认。

> 适用范围：`assets/reference/trees/` 下的树种类参考板系列（云杉 Google 版、美国黄松、橡树/夏栎、后续新树种）。
> 云杉早期的 Seedream 版（`picea-asperata-4view.png`，2048×1152 PNG）属于另一条管线，不纳入本模板的统一规格。

---

## 1. 目录结构

```text
assets/reference/
├── tree-board-template/                 # 模板与脚本（本目录）
│   ├── README.md                        # 本文档
│   ├── prompt-template.txt              # 固定提示词骨架（只有物种字段是占位符）
│   ├── species-template.json            # 已填好的橡树（夏栎）示例；复制后修改
│   ├── build-prompt.mjs                 # 校验 + 渲染提示词（不调用 API）
│   ├── generate-image.mjs               # 固定参数调用 Google API 1 次
│   └── generation-config.json           # 固定模型、参数、预期输出与参考价格
└── trees/
    └── <slug>/                          # 每个树种一个目录，slug 为小写拉丁名
        ├── <slug>-species.json          # 从 species-template.json 复制并修改
        ├── <slug>-prompt.txt            # build-prompt.mjs 生成
        ├── <slug>-4view.jpg             # generate-image.mjs 生成（2720×1530 JPEG）
        ├── <slug>-generation.json       # 生成参数、用量、估算费用、SHA-256
        └── <slug>-modeling-notes.md     # 建模说明（建议同时交付，结构参照橡树/黄松）
```

已有同系列实例：

- `assets/reference/trees/picea-asperata/picea-asperata-4view-google.jpg`（云杉 Google 版）
- `assets/reference/trees/pinus-ponderosa/`（美国黄松）
- `assets/reference/trees/quercus-robur/`（橡树 / 夏栎）
- `assets/reference/trees/cinnamomum-camphora/cinnamomum-camphora-prompt.txt`（香樟；仅提示词）

---

## 2. 固定规格（不要按单个树种改动）

| 项目 | 固定值 |
|---|---|
| 服务 / 接口 | Google AI Studio / Gemini API，`POST https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent` |
| 模型 | `gemini-nano-banana-3` |
| 请求参数 | `responseModalities=["TEXT","IMAGE"]`、`aspectRatio="16:9"`、`imageSize="2K"`，thinking 默认档，每次只请求 1 张 |
| 传输 | `curl --http1.1`（绕开 Node HTTP/2 大响应偶发 `ResponseContentLengthMismatchError`） |
| 预期输出 | JPEG，**2720 × 1530**（16:9，2K） |
| 画面风格 | 白至极浅灰底、中性摄影棚柔光、深松绿色栏目标题条、浅灰分隔线、清晰现代中文无衬线体 |
| 主要分区 | 标题栏、物种信息与主要参数、推荐尺寸 Presets、四视图、4 组局部特写、结构层级与比例、L1–L6 结构拆分、8 条建模要点、8 条质量检查清单、页脚 |
| 固定数量 | 主要参数 7 行；Presets 表 6 列 × 3 行；四视图 4 个；特写 4 组；比例图 4 段 + 3 条引线；结构拆分 L1–L6；建模要点 8 条；质量检查 8 条 |
| 费用 | Google API 不返回美元 `usage.cost`；`<slug>-generation.json` 按 `usageMetadata` 与官方单价估算，实际以 Google 账单为准 |
| 重试原则 | 脚本每次只发 1 次请求，不自动重试、不批量抽卡；失败或无图时先查原因 |

当前单价参考（standard，2K）：输入 $1.50/1M tokens，文本/thinking 输出 $7.50/1M tokens，图像输出 $30/1M tokens（约 $0.0504/张 + 输入/thinking 费用）。

---

## 3. 下次只给树种名称时怎么用

对 AI  Agent / 自己执行时，使用下面这段固定指令即可：

```text
按 assets/reference/tree-board-template/README.md 的流程，为「<中文名>（<拉丁学名>）」制作四视建模参考板：
1. 先查可靠资料核对物种参数，填写 assets/reference/trees/<slug>/<slug>-species.json；
2. 运行 build-prompt.mjs 校验并生成 <slug>-prompt.txt（先不调用生图 API）；
3. 我确认后再运行 generate-image.mjs 生成 1 张，并按 README 的验收清单看图；
4. 不要自动重试、不要一次生成多张候选图；同时写 <slug>-modeling-notes.md。
```

### 3.1 填写物种 JSON

```powershell
# 示例：新树种银杏（slug = ginkgo-biloba）
New-Item -ItemType Directory -Force assets\reference\trees\ginkgo-biloba
Copy-Item assets\reference\tree-board-template\species-template.json assets\reference\trees\ginkgo-biloba\ginkgo-biloba-species.json
```

编辑 `<slug>-species.json`：

- `slug` 改成目录名（小写拉丁名，如 `ginkgo-biloba`）；
- 按第 4 节字段说明替换全部内容；
- 先查可靠植物志 / 树木志 / 大学推广资料，**不要编造参数**；不确定的数值用区间并标注“建模预设/参考”，不要把建模预设写成物种实测值；
- 同一形态不要混入其他科属特征；把最容易混淆的物种/错误写法明确写进 `forbidden` 与 `negativeRules`。

### 3.2 校验并生成提示词（不调用 API）

```powershell
# 默认写入同目录的 <slug>-prompt.txt
node assets/reference/tree-board-template/build-prompt.mjs assets/reference/trees/ginkgo-biloba/ginkgo-biloba-species.json

# 只预览，不写文件
node assets/reference/tree-board-template/build-prompt.mjs assets/reference/trees/ginkgo-biloba/ginkgo-biloba-species.json --stdout

# 指定输出路径
node assets/reference/tree-board-template/build-prompt.mjs assets/reference/trees/ginkgo-biloba/ginkgo-biloba-species.json --out assets/reference/trees/ginkgo-biloba/ginkgo-biloba-prompt.txt
```

脚本会校验并输出统计；任何缺项、数量错误或占位符残留都会直接报错，不生成半成品提示词。

### 3.3 预览配置（不调用 API）

```powershell
node assets/reference/tree-board-template/generate-image.mjs ginkgo-biloba --dry-run
```

### 3.4 生成 1 张图（调用 Google API）

```powershell
# Windows：如果当前 shell 没继承系统变量，可先从系统/用户环境变量取 Key（不会打印 Key）
$env:GEMINI_API_KEY = [Environment]::GetEnvironmentVariable('GEMINI_API_KEY','Machine')
if (-not $env:GEMINI_API_KEY) { $env:GEMINI_API_KEY = [Environment]::GetEnvironmentVariable('GEMINI_API_KEY','User') }

node assets/reference/tree-board-template/generate-image.mjs ginkgo-biloba
```

`generate-image.mjs` 的行为：

- 读取 `assets/reference/trees/<slug>/<slug>-prompt.txt` 与 `generation-config.json`；
- 只发 **1 次** `POST`，保存 `<slug>-4view.jpg` 和 `<slug>-generation.json`（含 `usageMetadata`、估算费用、SHA-256、实际宽高）；
- 若同名参考图已存在，默认拒绝覆盖；确认要重新生成一张时先归档旧图或加 `--force`；
- 若输出不是 `image/jpeg` 或不是 `2720 × 1530`，会写文件但退出码为 `2` 并提示规格不一致，需人工判断是否可用；
- 不自动重试；402/403/超时/无图时直接报错并保留响应信息（Key 不会打印）。

非 Windows 环境：直接 `export GEMINI_API_KEY="..."` 后运行同一脚本即可（需要系统有 `curl`）。

### 3.5 验收与交付

通过第 6 节验收后，交付文件至少包含：

- `<slug>-4view.jpg`
- `<slug>-prompt.txt`
- `<slug>-species.json`（物种数据来源，可复现提示词）
- `<slug>-generation.json`
- `<slug>-modeling-notes.md`（建议：物种信息与依据、参数与预设口径、结构拆分、建模要点、检查清单、对成图的局限说明）

---

## 4. 物种 JSON 字段说明

参考已填示例：`species-template.json`（橡树/夏栎，可直接复制修改）。

### 4.1 标量字段

| 字段 | 用途 / 约定 |
|---|---|
| `slug` | 小写字母/数字/连字符，如 `quercus-robur`；决定目录与文件名 |
| `titleZh` | 标题与开头的展示名；如 `橡树（夏栎）`、`中国云杉`、`美国黄松` |
| `chineseName` | 信息表“中文名称”一行的值；可带别名，如 `美国黄松（西黄松）` |
| `shortName` | 四视图栏目标题“同一棵成年___”；宜短，如 `橡树`、`美国黄松` |
| `latinName` | 完整学名与命名人，如 `Quercus robur L.`；用于信息表、开头、页脚 |
| `titleLatin` | 标题中斜体的拉丁名（不带命名人），如 `Quercus robur` |
| `familyZh` / `familyLatin` | 科中文名与拉丁名，如 `壳斗科` / `Fagaceae` |
| `genusZh` / `genusLatin` | 属中文名与拉丁名，如 `栎属` / `Quercus` |
| `plantType` | 如 `落叶阔叶乔木`、`常绿针叶乔木` |
| `overview` | 接在“只表现 <学名>：”后的主要形态特征；句末不要加 `。`（模板加） |
| `forbidden` | 接在“严禁混入”后的易混类群/错误形态；句末不要加 `。` |
| `negativeRules` | 接在分号后的补充禁令与识别要点；句末不要加 `。`（模板加） |
| `specimen` | 四视图所示个体，如 `约 20–22 m 的成熟、健康、形态典型的夏栎（冠径约 20–22 m，仅作比例示例）` |
| `frontFeatures` | 正视图要完整展示的要素（接在“正视图完整展示…；”后） |
| `sideFeatures` | 侧视图要说明的纵深/枝层/立体伸展 |
| `rearFeatures` | 背视图要说明的差异，强调不是正视图镜像 |
| `topFeatures` | 俯视图的正交水平投影特征（不要写成圆形图标） |
| `canopyRule` | 树冠形态底线，如“必须是……，不能画成尖塔形/伞形……” |
| `mainFootnote` | 信息卡底部小字，完整一句（含句号） |
| `presets.footnote` | Presets 表底部小字，完整一句（含句号） |
| `hierarchy.example` | 比例图标题括号中的示例，如 `18–24 m 成树示例` |
| `hierarchy.diagram` | 比例图中那棵立面小图的描述（接在栏目标题后，句末含句号） |
| `hierarchy.footnote` | 比例图右下角小字（含句号），如 `右下角小字：“比例仅作建模参考”。` |

### 4.2 结构化字段（数量固定，脚本会校验）

| 字段 | 数量 | 每项字段 | 说明 |
|---|---|---|---|
| `mainParams` | 7 | `{label, value}` | 主要参数表 7 行；标签不重复；不写单位符号以外的装饰 |
| `presets.columns` | 6 | 字符串 | 第 1 列固定“类型”，其余 5 列可按物种换成“枝下高/枝层数/叶长/针叶长度”等 |
| `presets.rows` | 3 | `{label, values[5]}` | `label` 建议 `小型（幼树）/中型（成树）/大型（老树）`；`values` 对应后 5 列 |
| `closeups` | 4 | `{title, caption, visual}` | 图下标题、单行短说明、生成画面说明；`caption` 上限 32 字符，建议 ≤ 20；四组比例建议：树皮/枝条/叶或针叶/球果或果 |
| `hierarchy.zones` | 4 | `{name, range}` | 自顶向下四段，如 `树冠上部 / 约占 20–25%` |
| `hierarchy.callouts` | 3 | `{label, desc}` | 如上/中/下部枝的引线标注 |
| `levels` | 6 | `{code, nameZh, nameEn, tag, visual}` | `code` 必须是顺序 `L1`…`L6`；`tag` 是卡片下方极简说明，`visual` 是组件画面描述 |
| `tips` | 8 | 字符串 | 不要自带 `①`–`⑧`（模板自动加）；每条尽量 ≤ 24 个汉字当量，避免小卡片溢出 |
| `checklist` | 8 | 字符串 | 不要自带 `✓`（模板自动加）；每条尽量 ≤ 18 个汉字当量 |
| `sources` | 可选 | 字符串数组 | 仅作数据来源记录，不进入提示词 |

其他约定：

- 正文里不要使用全角竖线 `｜`（它是表格单元格分隔符）或换行符；
- 结构化字段之外的版式文案都在 `prompt-template.txt` 中；**不要为单个树种改模板**，只有系列级改版才改模板并同步更新测试；
- 固定栏目不要增删；如确实需要 8 行参数等新版式，应先改 `prompt-template.txt`、`build-prompt.mjs` 的校验与 `tests/tree-board-template.test.ts`。

---

## 5. 脚本与测试

| 文件 | 作用 | 是否调 API |
|---|---|---|
| `build-prompt.mjs` | 校验物种 JSON、渲染提示词、写 `<slug>-prompt.txt` 或 `--stdout` | 否 |
| `generate-image.mjs` | 按 `generation-config.json` 调用 Google API 1 次，保存图片与生成记录；支持 `--dry-run`、`--force` | 是（`--dry-run` 除外） |
| `generation-config.json` | 固定模型、endpoint、参数、预期输出与价格 | — |
| `tests/tree-board-template.test.ts` | 校验示例物种、字段校验、模板渲染、JPEG/PNG 尺寸读取与固定配置 | 否 |

提交前运行：

```powershell
npm.cmd test
npm.cmd run typecheck
```

---

## 6. 出图验收清单（人工）

- [ ] 规格：`2720 × 1530` JPEG，16:9，画面未裁切；
- [ ] 标题：`<展示名> <拉丁名> 三维建模参考图`，拉丁名斜体；
- [ ] 左侧信息表 4 行 + 主要参数 7 行 + 脚注，数值与 `species.json` 一致；
- [ ] Presets 表 6 列 × 3 行 + 脚注；数值与文字无错位；
- [ ] 四视图：同一棵树的 Front / Side / Rear / Top，三个立面同高、同基线、同比例；背视图不是正视图镜像；俯视图不是对称图标；冠形/树干符合物种；
- [ ] 四组特写：标题、短说明正确；画面表现与 `negativeRules` 不冲突（尤其不要混入其他科属特征）；
- [ ] 比例图：四段比例、三条引线、示例标题正确；比例图树形与四视图不矛盾；
- [ ] L1–L6：6 张卡片齐全，名称/说明与 `levels` 一致；
- [ ] 建模要点 ①–⑧、质量检查清单 ✓×8 完整且无乱码/重复/错字；
- [ ] 成图局限已记录在 `<slug>-modeling-notes.md`（如四视图相似、某结构卡片简化、参数为建模参考等）。

**失败处理**：若出现严重错字、表格数字错位、缺失整栏、四视图明显形态矛盾或混入其他物种，先修 `species.json` / 提示词（必要时改模板并补测试），经确认后再生成；不要在未确认时连续抽卡。脚本本身不自动重试。

---

## 7. 一致性的边界

- 本模板能固定 **规格、版式指令、栏目数量、配色、命名、API 参数与记录格式**，并已通过橡树示例验证（渲染提示词 4,441 字符，与原橡树提示词 4,437 字符基本一致）。
- 生成模型本身仍可能带来：正/侧/背视图相似、俯视图示意化、个别文字笔画错误、L1–L6 图标过于简化。这些不能靠提示词模板 100% 消除，必须看图验收；
- 如果后续要求“版式/文字绝对零漂移”，应升级为混合方案：AI 只生成四视图与特写插图，标题、表格、比例图、L1–L6、要点与清单由固定 HTML/SVG 模板合成；当前尚未实现该合成器。
