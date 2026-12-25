# Mikiko Gallery Studio 全平台体验审查与 React Bits 重构需求及技术设计方案

## 1. 背景与需求目标（Requirement Source）

针对线上用户端（`https://mikiko.studio`）与管理端（`https://mikiko.studio/admin`）的全量审查发现：
1. **用户端**：缺乏具有艺术感与规范结构的企业官网（无开场过场、对比度翻车、锚点覆盖路由、Footer 协议不可点）；生图/生视频工作台存在半透明下拉漏字、参数被级联重置、SSE 强制滚动、图片与视频详情抽屉分裂；无限画布存在 `+/-` 缩放向 `(0,0)` 跑偏、右键菜单随世界坐标缩成微缩方块、底部悬浮 Dock 遮挡生成按钮；图库分组仅从当前分页推导导致筛选后分组丢失。
2. **管理端**：手搓表单体系失控（两套 Field 组件混用、并排字段因 Grid Stretch 错位、无层 CSS 覆盖 Tailwind v4 `@layer utilities` 导致主按钮黑字叠深蓝底与复选框拉满 100% 宽度、`FieldHint` 在暗色模式下白底白字隐形、全站 `<select>` 双下拉箭头、分页“每页”竖排折字）。

### 重构核心目标
- 引入 **React Bits** 表现层动效组件体系（着色器背景、文字解码/拆分动效、聚光灯卡片、磁吸按钮、弹性滑块、悬浮放大 Dock），重塑用户端**黑曜石棱镜（Obsidian Prism）**高奢艺术视觉与丝滑状态流转。
- 建立标准化无头表单与表格原语体系，重塑管理端**钛金精密账本（Titanium Command Ledger）**后台，彻底解决表单并排对齐、字号统一、图标规范、Hover 气泡高对比度展示及抽屉/表格复用问题。
- 在 `web/redesign-demo` 中率先交付可完整交互的高保真双端原型 Demo。

## 2. 技术架构与组件设计（Technical Design Source）

### 2.1 技术栈与工程隔离
- **承载位置**：`web/redesign-demo`（React 19 + TypeScript 5.8 + Tailwind CSS v4 + `motion` + `lucide-react`），与旧生产包的 5 层历史 CSS 完全隔离，不破坏现有 228 个 `*.contract.ts` 校验。
- **CSS 层级规范**：全面使用 Tailwind CSS v4 `@import "tailwindcss";`，所有基础重置严格置于 `@layer base`，杜绝未分层标签选择器覆盖 `@layer utilities`。

### 2.2 React Bits 核心组件集（`src/components/reactbits/`）
1. `AuroraCanvas` / `SilkBeamsBackground`：基于 Canvas 2D / GPU 合成的流体极光与棱镜光束背景，用于开场帷幕、官网 Hero 及登录页视觉舱。
2. `DecryptedText` & `BlurSplitText`：字符级矩阵解码与高斯模糊逐词显影动效，用于华丽开场过场与章节主标题。
3. `SpotlightCard` & `TiltedCard`：跟随光标实时计算径向高光折射与 3D 微倾角的双层倒角（Double-Bezel）容器。
4. `MagnetButton` & `StarBorderButton`：基于 `useMotionValue` 物理弹簧的磁吸主行动按钮与流光描边胶囊按钮。
5. `FloatingDock`：类 macOS 物理放大曲线悬浮导航 Dock，支持与画布底部生成控制台动态避让。
6. `CountUpNumber`：支持 `tabular-nums` 的弹簧插值数字滚动器。

### 2.3 双端核心模块覆盖范围
1. **华丽开场过场（Cinematic Intro Curtain）**：品牌棱镜徽标能量充能 + `DecryptedText` 解码 + 算力引擎自检进度计数 + 双层帷幕弹簧揭幕（支持右上角随时重播）。
2. **用户端（User Portal - 6 大完整高保真模块）**：
   - **企业级艺术官网（Official Website）**：悬浮毛玻璃导航、交互式实时生图预览 Hero、合作品牌流光带、Spotlight 核心能力不对称 Bento、四步多模态工作流交互切换、Open API & MCP 接入舱、阶梯算力价格方案、完整企业级多栏 Footer + 政策法规弹窗（服务协议 / 隐私条款 / 安全合规）。
   - **丝滑认证页（Auth Portal）**：左舱流体着色器 + 实时作品展播，右舱统一“验证码免密登录（自动注册）/ 密码登录 / Mikiko OIDC SSO”，带实时内联校验与丝滑登录跳转过场。
   - **生图 & 生视频一体化工作台（Creation Studio）**：共享 `layoutId` 模式切换、不漏字高不透明度模型组选择器、无损参数保持、支持动态点击“开始创作”实时模拟 `排队脉冲 -> 光栅扫描显影 -> 高清成片弹簧揭晓` 全流程动画、统一媒体详情抽屉。
   - **无限创意画布（Infinite Canvas）**：支持拖拽平移、**视口中心锚定缩放**、**屏幕坐标系独立右键节点菜单**（缩放至 25% 或 250% 菜单字号恒定清晰）、动态脉冲贝塞尔连线、以及与底部生成控制台自动避让的 React Bits `FloatingDock`。
   - **持久化分组资产图库（Asset Vault）**：左侧一级分组管理树（支持实时新建自定义分组、切换分组绝不丢失其他分组选项、展示项目全量真实统计）+ 瀑布流/网格切换 + 统一图片/视频详情抽屉。
   - **一体化开发者文档中心（Docs & API Explorer）**：同源品牌视觉、一键复制 Endpoint 胶囊、可交互切换并在线试跑响应的 OpenAPI 接口沙盒（彻底替代卡死的旧参考页）。
3. **管理端（Admin Console - 5 大核心模块与标准化表单示范）**：
   - **标准化表单与弹层原语库**：锁定 `36px` 控件高度、`20px` Label 行高与 `align-content: start` 双列网格（左列报错/带提示时右列输入框像素级对齐）、带 150ms 延迟与箭头的明暗高对比 SVG `InfoPopover`、单一箭头自定义 `Select`、胶囊 `Switch`、不折行紧凑分页 `DataTable`。
   - **业务示范页面**：运营实时总览（Overview）、收银台与支付渠道实例三步抽屉（重构对比示范）、模型账号与路由像素定价矩阵（隔离图片/视频路由状态，消除 `undefined` 范围）、用户与兑换码管理（准确核销状态联动）、系统设置（SMTP 行内按钮零错位校验示范 + OIDC + 存储实例抽屉）。


## 9. Gemini Nano Banana 原生生图架构设计（`gemini_banana`）

1. **领域层能力契约（`internal/domain/nativeimage` & `web/shared/native-image.ts`）**：
   - 新增 `AdapterBanana = "gemini_banana"`（管理端枚举 `AdapterTypeGeminiBanana = "gemini_banana"`）与 `BananaOptions`（`temperature`, `response_modalities`, `route_mode`, `auth_mode`）。
   - `CapabilityProfile` 扩展 `AspectRatios []string`，为全部 7 个 Banana 型号内置精确预设（最大像素 `17,203,200` 覆盖 4K `4800×3584` 与 `5440×3060`、最多 14 张参考图、`SizeModes: ["1K", "2K", "4K"]`、对应模型画幅集合）及 AGY 实测 CNY 成本档位（`PricingForModel`）。
2. **上游客户端（`internal/provider/geminibanana`）**：
   - 构建 `POST {endpoint}/models/{model}:generateContent`（自动识别 `/antigravity` 前缀或按 `route_mode` 拼接 `/antigravity/v1beta` / `/v1beta`），显式携带 `User-Agent: MikikoStudio/1.0` 及配置的鉴权头（默认 `x-goog-api-key`）。
   - 组装 `contents[0].parts`（多参考图纯 Base64 `inlineData` + `text`）与 `generationConfig`（`responseModalities`、`imageConfig.{aspectRatio, imageSize}` 大写 `1K`/`2K`/`4K`、可选 `temperature`，严禁发送 `maxOutputTokens`）。
   - 解析 `candidates[].content.parts[].inlineData` 解码实际宽高与 MIME 格式，支持多张并发/循环聚合，并提取 `usageMetadata` 计量信息。
3. **路由解析、计费与任务执行（`modelhub`, `billing`, `imagetask`, `modeladmin`）**：
   - `modelhub`: 支持带 `AspectRatios` 的原生图片路由向工作台暴露 `size_modes: ["ratio"]`、`aspect_ratios` 与已定价 `base_resolution`（`1k`/`2k`/`4k`），同时兼容显式 `WxH` 请求映射。
   - `billing`: `estimateNative` 增加 `4K` 档位像素预算与 Banana `1K`/`2K`/`4K` 分辨率计价。
   - `imagetask`: 支持原生 `ratio` 快照校验并将 `AspectRatio` 与大写 `1K`/`2K`/`4K` 传入 `provider.ImageRequest`。
4. **管理端与用户端 UI**：
   - 管理端接入账号支持 `Gemini Banana 原生图片` 适配器、型号一键预设、协议路由/鉴权/返回模态/温度默认项配置及真实上游测试；用户端生图操作台与无限画布自动联动 Banana 全画幅比例、1K/2K/4K 档位与多参考图编辑。

## 10. Worker 启动强校验、上游传输修复与首页/图视融合工作台技术设计

1. **Worker 协同启动强校验（`internal/config`, `internal/app/run.go`, `scripts/dev/start-local.sh`）**：
   - `RuntimeConfig` 支持 `REQUIRE_WORKER_ON_STARTUP`（在 `runtime-local/runtime.env` 中默认开启）：`runNormalStartupWithOptions` 在连接数据库后轮询 `cluster_nodes` 中当前 `installation_id` 下角色为 `worker` 的最近健康心跳（阈值 30s，等待窗口最高 12s 以兼容并发拉起）；超时未检测到活跃 Worker 则返回明确启动错误退出，保持单元测试与 `api-smoke.sh` 100% 兼容。
   - 新增 `./scripts/dev/start-local.sh` 一键开发启动脚本：依次拉起 PostgreSQL/Redis -> 编译并启动 `worker` -> 校验 `19091` 探针与数据库心跳 -> 编译并启动 `api`（开启 `REQUIRE_WORKER_ON_STARTUP=true`）-> 拉起三端 Vite。
2. **上游生图适配器修复（`internal/provider/openai`, `internal/provider/geminibanana`, `internal/provider/qwenimage`）**：
   - `openai.Client.endpoint` 自动识别已带 `/v1` 后缀的 `baseURL`，避免与 `/v1/images/generations`、`/v1/images/edits` 重复拼接。
   - `geminibanana` 与 `qwenimage` 优化 HTTP Transport（兼容 Cloudflare 网关流式大包读取与超时错误精确归类为 `timeout`/`transport`）及百炼专属网关地址归一化。
3. **首页与一体化图视创作台（`web/user/src/pages/HomePage.tsx`, `CreationPage.tsx`, `WorkspacePage.tsx`, `VideoCreationPanel.tsx`, `ModelGroupSelect.tsx`, `radix-primitives.tsx`）**：
   - `CreationPage` 保持单一稳定工作台外壳，切换“图片生成 / 视频生成”不触发整页重挂载闪烁；通过共享视频任务流与图片任务流融合渲染右侧“当前创作 / 历史创作 / 最近创作”统一队列。
   - `WorkspacePage` 选中已有 `records` 内的最近任务时静默同步路由，不触发 `initialTaskLoading` 骨架屏瞬闪；`GenerationOutput` 废除 10s 本地 `setTimeout` 重置状态，基于 `task.created_at` 真实耗时驱动连续光学光栅显影动效。
   - `ModelGroupSelect` 与 `PrismSelect` 补充渐入渐出开合过渡动画，模型列表项实现“默认仅主标题居中、Hover 主标题平滑上移并展开副标题”的 CSS/Motion 微交互；参考图采用固定 `aspect-square` + `object-cover` 卡片；历史与单图详情统一对齐高保真抽屉布局。


## 11. Clean-Slate Studio V2 全新组件体系技术设计（`web/user/src/studio/`）

1. **`LiquidAuroraStage.tsx`**：基于 Canvas 2D 多极流彩网格与同心扩散波纹（60fps）实现生成态流彩荡漾着色器；监听任务从运行态进入完成态时预解码图像，执行 `blur(32px) -> blur(0px)`、`scale(1.09) -> scale(0.985) -> scale(1.0)` 与流彩层 `opacity: 1 -> 0` 的交叉溶解显影，支持一键重播显影与基于 `created_at` 的连续计时。
2. **`ExpandableIconActionGroup.tsx`**：采用零间隙外层命中槽（`gap-0` + `2px` 内嵌视觉胶囊间距）与统一展开宽度（`36px -> 96px`），保证任意方向移动光标切换按钮时，新悬停按钮展开区间恒为原图标命中区间的严格超集，彻底杜绝鼠标焦点错位。
3. **`StudioModelPicker.tsx`**：锁定每个模型行固定高度 `56px`（`min-h-[56px] max-h-[56px]`），内部绝对层叠主标题与副标题，Hover 时主标题 `translateY(-8px)`、副标题 `opacity: 0 -> 1` 且外框高度恒定不变。
4. **`StudioPromptComposer.tsx`**：极简一体化输入卡 + 视口双向绝对居中（`fixed inset-0 grid place-items-center`）的 100% 全宽提示词弹窗，参考图收纳为顶部紧凑横向 `1:1` 胶片条，内置真实 `estimatePromptOptimization` / `optimizePrompt` 对比润色。
5. **`StudioLightboxModal.tsx` & `StudioArtworkInspector.tsx`**：全站单层作品详情面板（多图任务通过舞台底部胶片条单层切换，绝不叠开第二层抽屉）与支持滚轮光标缩放、拖拽平移、键盘翻页的光学灯箱弹窗。
6. **`StudioCreationWorkbench.tsx`、`StudioAssetVault.tsx`、`StudioCanvasHub.tsx` & `StudioInfiniteCanvas.tsx`**：在 `web/user/src/studio/` 下彻底脱离旧版 CSS 与旧组件重写统一图视创作台、持久化分组资产库及无限创意画布（脉冲贝塞尔连线、视口/光标锚定缩放、屏幕级恒定字号右键菜单、React Bits `FloatingDock` 与节点推演控制台）。


## 12. LibTV 级无边框无限画布与 120fps 渲染引擎技术方案（`web/user/src/studio/canvas/`）

1. **零重绘手势与视口合成引擎**：
   - 使用 SVG `<pattern>` 绘制自适应点阵背景，彻底消除全屏 CSS `radial-gradient` 在 `background-position/size` 变化时的 CPU 光栅化重绘。
   - 平移、滚轮光标锚定缩放、单节点拖拽与分组批量拖拽全程在 `requestAnimationFrame` 中通过 DOM 引用直接写入 `translate3d(...) scale(...)`、CSS 变量 `--canvas-zoom` 及关联边 `<path d="...">`，手势期间 React 渲染次数为 `0`，在 `pointerup` / 滚轮静止时一次性落盘状态并触发防抖云端同步。
   - 缩略小地图采用独立 `<canvas>` 绘制，避免多 DOM 节点同步开销。
2. **无边框短边基准归一化（`canvasEngineMath.ts`）**：
   - 媒体节点按真实宽高或设定比例将短边归一化至 `340px`（长边上限 `612px`），移除单节点缩放手柄；顶部标题使用 `scale(clamp(1, 1 / var(--canvas-zoom, 1), 2.1))` 保持低缩放倍率下的清晰可读性。
3. **分状态屏幕级悬浮菜单（`CanvasCreationChecklist.tsx` & `CanvasFloatingToolbars.tsx`）**：
   - 通过视口坐标实时追踪选中节点包围盒（手势期间经 `rAF` 同步平移），在屏幕 HUD 层渲染恒定字号的已完成节点顶部操作栏、未创作节点下方创作清单（含风格/配色/构图预设器、参数矩阵气泡、积分合一按钮）、分组工具栏及端口拖放派生菜单。
4. **画布列表真实空间缩略图（`StudioCanvasHub.tsx`）**：
   - 解析 `CreativeCanvas.document` 内的媒体节点与分组坐标，异步加载节点资产 `thumbnail`/`poster` 投影，按真实相对空间拓扑或高质感多图拼贴直接渲染画布缩略图。


## 13. 视觉预设库全栈架构、无边框提示词撤销栈与画布磁吸高亮技术方案（2026-12-23）

1. **后端 `moderation is unsupported` 根因修复（`internal/domain/modelhub/resolver.go`）**：
   - `internal/service/canvas/generator.go` 会为画布图像节点默认标记 `Operation = generate/edit`；当路由模型为非原生标准模型（`!hasNativeRoute(routeModel, routing)`，如 `gpt-image-2`）且未携带 `NativeOptions` 时，在 `ResolveRoute` 进入 `NormalizeResolveRequest` 前清除通用 `Operation` 标记，使 `Moderation`（`"" -> "auto"`）、`Quality`、`OutputFormat`、`OutputCompression` 正常执行标准归一化。
2. **视觉预设库（`internal/domain/directorpreset` + `adminconfig` + REST API）**：
   - 定义 `directorpreset.Preset` 模型（`id`, `category`, `name`, `badge`, `description`, `prompt_fragment`, `sample_image_url`, `swatches`, `sort_order`, `enabled`），内置 8 款风格、6 款配色、8 款构图及高清示例样图端点 `GET /api/public/v1/director-presets/samples/{sample_key}`。
   - 持久化复用 `system_configs`（`adminconfig` `director_presets` 分区，支持乐观锁版本号），提供管理端 `GET/PUT /api/ops/admin/v1/director-presets` 与用户端实时查询 `GET /api/public/v1/director-presets`。
   - 提交时拼接：`internal/service/canvas/generator.go` 在 `imageRequest` 与 `videoRequest` 组装下游任务请求时读取 `draft.director_style_id / director_palette_id / director_comp_id` 并动态拼接 `prompt_fragment`，画布文档中的 `prompt_template` 保持纯净用户输入。
3. **无边框多行提示词组件与确定性 Undo/Redo 栈（`StudioBorderlessTextarea.tsx`）**：
   - 隔离全局 `:focus` 黄色 `box-shadow` 样式，采用 4–8 行自适应多行文本域，内置按停顿/词块聚合的 `Undo/Redo` 历史栈并阻断 `⌘Z` 冒泡至画布。
4. **画布拉线实时可连接态校验与磁吸高亮（`StudioInfiniteCanvas.tsx`）**：
   - 在 `wire` 手势的 `rAF` 帧循环中对指针下的 `[data-studio-canvas-node]` 执行 `canConnectCanvasNodes` 实时判定（非自身、源节点含有效资产、无拓扑环、无重复边、满足 `pickLegalEdgeRole`），命中合法目标时即时点亮翠绿/青色发光磁吸边框并将动态贝塞尔终点吸附至目标输入端口。


## 14. 画布实时计费、多 Agent 文字引擎与 `script_v2` / `audio_v2` / `clip_editor_v2` 技术方案

1. **空提示词实时计费解耦**：
   - 后端 `internal/service/canvas/generator.go` 将 `PrepareCanvasImageRequest` 拆分为支持 `Estimate` 空提示词占位计价（`Generate` 仍强校验非空提示词）；前端 `StudioInfiniteCanvas.tsx` 移除 `if (!promptStr)` 拦截并排除 `quote_token` 自触发循环，结合无状态 `/api/agent/v1/billing/estimate` 与模型基础积分兜底，实现参数切换零延迟积分展示。
2. **多 Agent 文字大模型路由与结构化执行层**：
   - 扩展 `internal/provider/text/contracts.go` 与 `openai/client.go`，兼容标准 `max_tokens`、`temperature`、`response_format: json_object` 及 `<think>` / Markdown JSON 代码块安全剥离，原生适配千问 `qwen3.8-flash` 与 DeepSeek（`deepseek-chat` / `deepseek-reasoner`）。
   - 新增 `internal/domain/textagent` 与 `adminconfig` 持久化配置（`GET/PUT /api/ops/admin/v1/text-agents`、`POST /api/ops/admin/v1/text-agents:test`），支持内置 6 大 Agent 场景与无限自定义 Agent；新增用户端剧本 AI 接口（`POST /api/agent/v1/script/generate`、`POST /api/agent/v1/script/synthesize-prompts`）。
3. **画布图模型扩展（`script_v2` / `audio_v2` / `clip_editor_v2`）**：
   - 在 `internal/domain/canvas/document.go`、`graph.go`、`canvas_store.go`、`api/openapi/openapi.yaml` 与 `web/shared/` 同步注册 `script_v2`、`audio_v2`（集成媒体节点，支持空草稿与 `audio` 媒体校验）、`clip_editor_v2` 及 `script_context`、`clip_track` 输入角色；提升单节点上限至 `256 KiB`；扩展 `ExtractAssetReferences` 保护剧本与剪辑器内部引用的 `asset_id`，严守 `rejectUnsafeDocument` 零 URL 字段持久化规则。
4. **前端组件体系**：
   - `CanvasStoryboardModal.tsx`：全屏三步递进工作台（`1 确认镜头` 含 `@` 变量补全与 12 档景别/运镜操作 → `2 准备资产` 角色/场景/道具一键生图并自动落盘连线回脚本节点 → `3 合成提示词` 与一键生成分镜图组 / 分镜视频组）。
   - `CanvasAudioNode` & `CanvasAudioChecklist.tsx`：内联波形播放器（支持 `preview -> content` 零等待降级流式播放）+ 配音/配乐/音效预留创作抽屉。
   - `CanvasClipEditorModal.tsx`：单 `<video>` + `<audio>` 解码器池化的双轨时间轴剪辑器，支持拖拽排序、起止点裁剪、播放头分割、连续预览及 `<canvas>` + `MediaRecorder` 合成导出到本地或画布。


## 15. 触控板手势、2D 矢量重栅格化、视频候选组合自适应与全宽一体化脚本工作台技术方案

1. **触控板手势与 Retina 矢量重栅格化（`StudioInfiniteCanvas.tsx`）**：
   - 将 `loading` 纳入非被动 `wheel` + Safari `gesturestart/gesturechange/gestureend` 副作用依赖，并在画布根节点捕获所有 `ctrlKey` 捏合事件执行 `preventDefault()` 与光标锚点指数缩放。
   - 动态管理 `worldLayerRef` 的 `will-change` 与 `transform`：交互帧使用 `translate3d(...) scale(...)` 保帧率，静止帧（`syncCameraToReactState`）切换为 `willChange: 'auto'` + 2D `translate(x, y) scale(zoom)` 触发浏览器按当前 `zoom * DPR` 重新栅格化全部矢量字体与边框；同时为已完成媒体节点并行拉取 `content` 原始媒体访问投影。
2. **视频候选组合智能吸附与本地首帧兼容（`internal/service/canvas/generator.go`）**：
   - 为 `TaskGenerator` 注入 `VideoCapabilitySource`（`videoRoutingSvc`），在画布视频 `Estimate` 与 `Generate` 入口执行统一的 `normalizeCanvasVideoRequest`：自动匹配目标路由模型 `Combinations` 中画幅、分辨率、音频模式最接近且时长差值最小（如 `6s -> 5s`、`8s -> 10s`）的合法组合，并在本地磁盘存储搭配仅公网拉取型供应商（如本地 `127.0.0.1` `wan-video`）时保留画布 `first_frame` 连线拓扑并安全回退执行模式，彻底消除 `422 VIDEO_CAPABILITY_MISMATCH` 与本地 `provider_input_unavailable`。
3. **原片高清预览灯箱与右键节点菜单（`CanvasFloatingToolbars.tsx` + `StudioLightboxModal.tsx`）**：
   - 新增 `NodeContextMenu`（右键命中节点时提供全屏高清预览、打开工作台、聚焦放大、参数详情、引用生图/生视频、复制、下载、删除）；双击已完成媒体节点直达 `StudioLightboxModal` 播放完整 `contentUrl` 视频并标注时长与音轨信息。
4. **全宽一体化脚本执行工作台（`CanvasStoryboardModal.tsx`）**：
   - 重构为全视口宽度双主视图（`全宽分镜生产总表` + `2/3 栏自适应分镜卡片网格`）+ 分页控制器 + 原生拖拽换序 + 独立顶部悬浮 `AI 剧本生成器` 浮层 + `资产设定库`（支持点击大图灯箱预览）。
   - 每个镜头行/卡内聚展示全部 8 大字段、复合提示词与 `@参考图` 微缩头像标签，以及实时同步的 **分镜图成品槽** 与 **分镜视频成品槽**，支持在脚本执行器内直接单镜或批量触发后台画布生成并按需自动跳过未就绪镜头。


## 16. 管理后台 Radix UI 全组件重构、多厂商模型协议适配与实时毛利率测算技术方案（2026-12-24）

1. **Radix `Dialog` 抽屉/弹窗与浮层栈隔离（`web/admin/src/components.tsx` & `web/admin/src/ui/adminPrimitives.tsx`）**：
   - 废弃手写 `<div className="a-layer" onMouseDown={onClose}>` 与捕获期 `document.addEventListener('keydown', ..., true)`，统一基于 `@radix-ui/react-dialog` 重构 `Drawer` 与 `Modal`（配合 `modal={true}` 与 Radix `DismissableLayer` 栈），使抽屉内嵌套的 `@radix-ui/react-select`、`@radix-ui/react-popover`、`@radix-ui/react-dropdown-menu` 在点击外部或按 `Escape` 时仅关闭当前子菜单，彻底杜绝父抽屉连带弹回。
   - 新增 `AdminNumberInput`（支持 `integer` / `decimal` 严格字符过滤、`min`/`max` 边界约束与粘贴清洗）、基于 `@radix-ui/react-popover` 的多选器 `MultiSelect`、基于 `@radix-ui/react-tooltip` / Portal 的 `TooltipIconButton`、基于 `@radix-ui/react-dropdown-menu` 的 `ActionMenu`，以及带 `motion/react` 平滑指示条的 `AdminTabs` 与 `MetricStrip`。
2. **多厂商视频适配器升级与实机模型联调（`internal/provider/video/{bailian,seedance,minimax}` & `internal/domain/video/native_pricing.go`）**：
   - **阿里百炼 (`bailian`)**：按模型族智能分流请求体——全能模型（`happywan`、`happywan-prime`）发送 `input.media[]`（支持 `first_frame`、`last_frame`、`reference_image`、`reference_video`、`reference_audio`）与 `parameters.{resolution, ratio, duration, audio, reference_task_type}`（不发送已废弃的 `prompt_extend`）；Wan 2.5 / 2.6 分离模型（`wan2.6-t2v`、`wan2.6-i2v`、`wan2.6-i2v-flash`、`wan2.6-r2v`、`wan2.6-r2v-flash`、`wan2.5-t2v-preview`、`wan2.5-i2v-preview`）按任务形态精确映射 `input.img_url` / `input.reference_urls` / `parameters.size` 或 `parameters.resolution`、`prompt_extend`、`audio`、`shot_type`，同时保留 `wan3.0-video` 契约测试兼容。
   - **字节火山方舟 (`seedance`)**：支持 `doubao-seedance-2-6-*`、`doubao-seedance-2-5-*`、`doubao-seedance-2-0-*`、`doubao-seedance-1-5-*`、`doubao-seedance-1-0-*` 全分辨率（`480p`/`720p`/`1080p`/`4k`）Token 计价预设及 `watermark`、`seed`、`camera_fixed`、`draft`、`omni_reference_task_type` 参数透传。
   - **MiniMax (`minimax`)**：双协议自适应——当模型为 `MiniMax-H3*` 或 V2 路径时走 `/v2/video_generation`（支持 `generate_audio`、`aigc_watermark`）；当模型为 `MiniMax-Hailuo-2.3*`、`MiniMax-Hailuo-02`、`T2V-01-Director`、`I2V-01-Director`、`S2V-01` 时自动路由至 `/v1/video_generation` + `/v1/query/video_generation` + `/v1/files/retrieve` 解析下载直链，并在 `native_pricing.go` 扩展全型号与 `480p/720p/768p/1080p/2k` 费率校验。
3. **前端厂商感知模型能力注册表（`web/admin/src/pages/providerCapabilityProfiles.ts`）**：
   - 为图片适配器（`gemini_banana`、`openai_compatible`、`qwen_image`、`seedream_image`、`openrouter`）与视频适配器（`bailian`、`seedance`、`minimax`、`gasic`）定义精确的能力矩阵与官方推荐型号预设（含任务类型、分辨率、时长约束、比例、音频、单价参考），在模型编辑抽屉中仅渲染当前账号平台支持的配置项并提供一键预设填充。
4. **路由模型「视频」崩溃修复与实时毛利率测算引擎（`routeImagePricing.ts`、`RoutingPage.tsx`、`RouteProfitCalculatorPanel.tsx`）**：
   - 在 `routeImageCapabilities` 与 `RoutingPage` 中按 `media_type === 'image'` 隔离图片能力推导并对 `model.base_resolution ?? []`、`group.route_model_ids ?? []` 做空安全兜底，根治点击「视频」Tab 的 `null.filter` 崩溃。
   - 构建 `RouteProfitCalculatorPanel.tsx`：读取全局 `billing_pricing.cny_per_point`（默认 `0.01` CNY/积分，支持汇率联动微调），针对图片（按张 / 像素 Token + 免费参考图规则 + USD/CNY 折算）与视频（按秒 / 按百万视频 Token + 分辨率×时长×参考图/视频附加费）实时展示「上游成本 ¥ / 用户扣费积分（折合营收 ¥） / 单笔净利 ¥ / 毛利率 % / 盈亏状态徽章」，并支持按目标毛利率一键反推积分售价。
5. **全模块无闪烁交互与页面级重构**：
   - 统一保留已加载数据的 `isRefreshing` 非阻塞刷新态，杜绝切换筛选项或子页签时卸载 `PageHeader` / `AdminMediaTabs` / `DataTable`。
   - 重构 `TextModelsPage.tsx` + `TextAgentRoutingPanel.tsx`（账号模型库与固定业务场景路由矩阵双页签）、`CashierPage.tsx`（一体化支付方式与渠道实例配置矩阵）、`DirectorPresetsPage.tsx`（统一 Radix 按钮、筛选栏与侧滑编辑抽屉）以及 `CallRecordsPage.tsx`、`VideoTasksPage.tsx`、`AuditPage.tsx`、`UserGroupsPage.tsx`、`ReviewPage.tsx`。


## 17. 管理后台 React Bits 视觉体系与零闪烁/极简配置技术方案

1. **零闪烁原地更新机制（Zero-Flash In-Place Mutation）**：
   - 移除 `DataTable`、`ListPage`、`RoutingPage`、`VideoTasksPage`、`DirectorPresetsPage`、`CashierPage` 中的 `.a-refresh-bar` 与 `opacity-75`/`opacity-80` 透明度跳变。
   - 移除 `UsersPage`、`SystemUsersPage`、`OrdersPage`、`RedeemPage`、`PackagesPage` 中在 `loading && rows.length` 时插入导致高度抖动的 `InlineFeedback` 刷新提示横幅。
   - 所有列表与配置页引入 `bootstrapped`（首屏完成标记）：一旦首屏初始化完成，后续任何筛选（哪怕上一次筛选结果为 0 条）、翻页、重置或手动刷新均不再回退到 `LoadingBlock`，保持输入框焦点与页面几何布局 100% 静止，新结果返回后直接原子替换 `rows`。
2. **Admin React Bits 原语层（`web/admin/src/ui/reactbits.tsx`）与全局列表架构升级**：
   - 实现 `AdminSpotlightCard`（基于 `motion/react` `useMotionValue` + `useMotionTemplate` 的光标跟随聚光灯双倒角 Bento 卡片，自适应亮色/暗色双主题）、`AdminAnimatedValue`（数值与货币/百分比智能解析弹簧跳字）、`AdminPillNav`（带 `layoutId` 弹簧胶囊高亮的分组/状态切换条）。
   - 重构 `MetricStrip`（`components.tsx`）：4 张独立悬浮 `AdminSpotlightCard` Bento 指标卡，配备语义状态光点、胶囊趋势徽章与 `AdminAnimatedValue` 原地平滑跳字。
   - 重构 `FilterBar` / `FilterToolbar` / `ListPage` / `DataTable` / `Pager`（`ui/dataTable.tsx` & `redesign.css`）：废除旧版“X 个筛选条件”灰底底栏与割裂三段框，升级为紧凑单行高质感胶囊命令栏（主筛选项内联排布 + 激活筛选计数 + `AnimatePresence` 丝滑展开高级筛选 + 右侧结果统计胶囊与操作按钮），表格升级为现代高呼吸感悬浮卡片列表与圆润胶囊分页器。
3. **收银台单屏一体化净化（`CashierPage.tsx` & `App.tsx`）**：
   - 修复 `CashierPage.tsx` 中 `visibleTabs` 忽略 `allowedTabs` 强行塞入 `methods`/`instances`/`orders`/`events` 的逻辑缺陷；在 `#/cashier-config` 传入 `allowedTabs={['overview']}`，彻底隐藏顶部冗余遗留 Tab，并将「自定义充值金额与积分汇率」与「新用户注册赠送体验额度」整合为一体化矩阵下方的并排双 Bento 配置卡。
4. **全面裁剪反射配置与冗余表单（`ImageConfigurationFields.tsx`、`ProviderModelsPage.tsx`、`VideoProviderAccountsPanel.tsx`、`RouteModelGroupsPanel.tsx`、`RoutingPage.tsx`）**：
   - 从 `ImageConfigurationFields.tsx` 移除 `FormSection title="配置摘要"`、`能力 profile 覆盖` 重复输入框与 `<details><summary>` `ConfigTree` JSON 反射树；账号抽屉仅在折叠高级区按需暴露协议默认项，模型抽屉将细粒度尺寸/格式/协议微调收拢进带实时摘要的 `AdminCollapsibleSection`（校验异常时自动展开）。
   - 路由分组新建支持由分组名称自动生成合法 `code` 并折叠排序值；路由候选弹窗将优先级/权重/兜底顺序收拢至默认折叠高级区；图片路由在使用统一售价或原生模型时默认隐藏过时的传统分辨率价格兼容表。
5. **路由模型工作台重构（`RoutingPage.tsx` & `RouteModelGroupsPanel.tsx`）**：
   - 顶部将 `RouteModelGroupsPanel` 升级为集成分组筛选胶囊栏（`全部路由` / 各模型分组图标胶囊 / `未分组` + `管理分组` 侧滑抽屉触发器），与单搜索框融合进统一的 `FilterToolbar`；移除左侧列表内部重复搜索框与伪分页器；右侧 `RouteDetailWorkspace` 采用聚焦双 Tab（`candidates`: 候选真实模型与映射；`pricing`: 定价规则与 `RouteProfitCalculatorPanel` 实时毛利测算面板）。


## 18. 管理后台输入框层级修复、模型参数差异化裁剪、文本场景 Schema 锁定与全局双汇率技术方案

1. **CSS Cascade Layer 输入框内边距修复（`redesign.css` & `adminPrimitives.tsx`）**：
   - `styles.css` 基于 Tailwind v4 `@layer utilities` 生成 `pl-8`/`pr-8`，被后加载的非分层 `.a-input { padding: 0 12px }` 覆盖。在 `redesign.css` 中声明显式修饰类 `.a-input--with-lead`（`padding-left: 36px`）与 `.a-input--with-trail`（`padding-right: 32px`），并在 `AdminSearchInput` 中绑定，彻底消除搜索图标和清空按钮与文字的重叠。
2. **图片与视频模型参数按「适配器 × 具体型号 × 已选任务类型」三维差异化（`providerCapabilityProfiles.ts`、`VideoProviderAccountsPanel.tsx`、`ProviderModelsPage.tsx`、`ImageConfigurationFields.tsx`）**：
   - 移除 `VideoProviderAccountsPanel.tsx` 中手动「能力验证状态」下拉框与「待验证」状态噪音，保存时统一写入 `validation_status: "verified"`；为视频适配器引入 `supportsNativeBatchN`（百炼/火山/海螺/GASIC 均为 `false`，底层自动写入 `provider_native_max_n: 1` 并隐藏表单项）。
   - 新增型号级规则解析器 `resolveVideoModelCapabilityRules` 与 `resolveImageModelCapabilityRules`：按型号锁定可选任务类型、时长、分辨率、比例、音频能力（如 Hailuo 2.3/02 锁定静音并隐藏音频多选）、最大出图数（如 Seedream / FLUX 锁定 `1` 并隐藏批量出图框）；当未勾选图像输入任务时自动隐藏输入图片体积/格式/参考图上限字段，当未勾选视频输入任务时自动隐藏原生费率表中的输入视频单价列；区分账号级连接协议字段与模型级生成默认字段（`ImageConfigurationFields` `scope: 'account' | 'model'`），并为全部保留字段补齐精准中文 `hint` 说明。
3. **文本 Agent 内置场景 1:1 映射与严格 JSON Schema 提示词（`TextAgentRoutingPanel.tsx` & `internal/domain/textagent/agents.go`）**：
   - 将 `PLATFORM_SCENARIO_CATALOG` 的 `code` 与 `internal/domain/textagent` 常量 1:1 对齐；新增抽屉仅允许选择未配置的内置场景或自定义扩展场景，已配置内置场景不再可重复新增；在编辑抽屉支持一键恢复官方标准提示词。
   - 升级 `DefaultAgents()` 与前端预设提示词，明确规定首尾 `{...}` 纯 JSON 输出契约、字段类型、12 种标准景别枚举、`@资产` 命名与无 `@` 资产名映射及参考图锚定规范。
4. **全局美元汇率（`billing_pricing.usd_to_cny`，默认 `6.8`）与只读成本测算（`internal/config`、`internal/service/adminconfig`、`SystemSettingsPage.tsx`、`configRows.ts`、`RouteProfitCalculatorPanel.tsx`）**：
   - 在 `BillingConfig` 与 `adminconfig` `billing_pricing` 分区新增 `usd_to_cny`（默认 `"6.8"`），在「系统设置 → 积分换算」中与 `cny_per_point` 同屏维护并校验正数。
   - `RouteProfitCalculatorPanel.tsx` 通过 `adminApi.listConfig()` + `extractConfigValue` 准确读取全局 `cny_per_point` 与 `usd_to_cny`（默认回退 `6.8`），移除可编辑输入框，改为只读全局汇率胶囊与跳转系统设置快捷入口。

## 19. 三方视频模型全量目录、能力矩阵与适配器协议对齐方案

1. **领域能力与原生计价扩展（`internal/domain/video/` & `internal/service/adminvideo/`）**：
   - `TaskCapability` 新增可选字段 `ResolutionDurations map[Resolution]IntValues`（`resolution_durations`），用于在 `Capability.Match`、`BuildVisibleCapability` 与 `SaveCapability` 中精确表达诸如 MiniMax Hailuo V1「`768p` 支持 `6/10s`、`1080p` 仅支持 `6s`」的分辨率×时长耦合约束，杜绝用户选出上游必然报错的组合。
   - 更新 `native_pricing.go`：
     - `miniMaxPricingResolutions`：修正 `minimax-h3` 仅允许 `768p, 2k`（剔除官方 V2 不存在的 `1080p`），`minimax-h3-highspeed` / `minimax-h3-lite` / `minimax-h3-max` 允许 `480p, 768p`，`minimax-hailuo-*` 允许 `480p, 720p, 768p, 1080p`（兼顾 `512p` 映射），`t2v-01*` / `i2v-01*` / `s2v-01*` 允许 `720p, 768p, 1080p`。
     - `seedanceModelSupportsResolution`：精细区分 `seedance-2-6-flash`（`480p, 720p, 1080p`）、`seedance-2-6`（`720p, 1080p, 4k`）、`seedance-2-5-flash` / `seedance-2-0-fast` / `seedance-2-0-mini`（`480p, 720p`）、`seedance-2-5` / `seedance-2-0`（`480p, 720p, 1080p, 4k`）与 `seedance-1-5` / `seedance-1-0`（`480p, 720p, 1080p`），并同步更新 2.6/2.5/2.0 官方像素表（如 `480p 21:9 = 992x432`、`720p 4:3 = 1112x834`、`1080p 21:9 = 2206x946`、`4k 21:9 = 4398x1886`）。
2. **三家上游适配器协议精准对齐（`internal/provider/video/{bailian,seedance,minimax}/client.go`）**：
   - **阿里百炼（`bailian/client.go`）**：
     - 协议分流修正：仅 `wan2.6` 及更早版本（`wan2.6*`、`wan2.5*`、`wan2.2*`、`wanx2.1*`、`wan2.1*`）走旧版分流协议（`size` / `img_url` / `first_frame_url` / `reference_urls`）；`happywan*`、`wan3.0-video*`、`wan2.7-*` 全部走新版 `input.media` + `parameters.{resolution, ratio, duration}` 协议，且不在新版模型上发送已弃用的 `shot_type`。
     - HappyWan 特殊规则：`video_edit` 自动设置 `reference_task_type: "edit"`、`ratio: "adaptive"`、`duration: -1`（满足官方强校验）；`video_extend` 自动设置 `reference_task_type: "extend"`、`ratio: "adaptive"`；`text_to_video` 若收到 `adaptive` 自动回退为 `16:9`；支持 `dynamic_range`（`4K` 下 `sdr | hdr`）；`Get` 响应兼容 `usage.output_video_duration`。
     - Wan 3.0 & Wan 2.7 特殊规则：`wan3.0-video*` 支持 `audio`、`prompt_extend` 与首尾帧/编辑/延长 `ratio: "adaptive"`；`wan2.7-i2v` 支持首帧（`first_frame`）、首尾帧（`first_frame` + `last_frame`）、驱动音频（`driving_audio`）与视频续写（`reference_video` 自动映射为 `first_clip`），且不传不支持的 `ratio` 字段；`wan2.6-i2v-flash` 在无声模式下显式传递 `audio: false`。
   - **字节火山方舟（`seedance/client.go`）**：
     - `Seedance 2.6 / 2.5` 系列：仅在 2.5/2.6 系列传递 `output_format`（避免 2.0/1.x 强校验拒绝未知字段）；在 `video_edit` 任务自动注入 `omni_reference_task_type: "edit"`、`ratio: "adaptive"`、`duration: -1`；在 `video_extend` 自动注入 `omni_reference_task_type: "extend"`、`ratio: "adaptive"`；允许 `duration == -1` 通过请求校验；`inlineLimitFor("video")` 与官方单视频 `200MB` 公网直传和内网内联策略衔接，状态机额外兼容 `expired` -> `StateFailed`。
   - **MiniMax（`minimax/client.go`）**：
     - V2 接口仅透传 V2 OpenAPI 合法可选参数（`aigc_watermark` 及 `MiniMax-H3-Max` 专属 `extra.prompt_expansion_mode`），不再将 V1 的 `prompt_optimizer` / `fast_pretreatment` 混入 V2 请求体；针对 `MiniMax-H3-Lite` 在 `reference_to_video` 下不支持 `adaptive` 的限制，当比例为 `adaptive` 时自动转换为 `16:9` 具体比例；V1 接口补充 `512P` 分辨率映射与 `S2V-01` `subject_reference` 支持。
3. **管理后台模板、连续时长配置与用户端交互（`web/admin` & `web/user`）**：
   - `providerCapabilityProfiles.ts` 录入三家全量官方模型预设（新增 `durationMode: 'range' | 'discrete'`、`durationMin`、`durationMax`、任务级比例/输入规格与分辨率×时长约束）；`VideoProviderAccountsPanel.tsx` 支持「连续时长区间（`min ~ max` 秒）」与「离散时长枚举」双模式保存（生成 `{ min, max, step: 1 }` 或 `{ values }`）及无损编辑回显，同时按任务类型精细化写入 `aspect_ratios`、`resolution_durations` 与多模态 `inputs` 上限。
   - 用户端 `StudioCreationWorkbench.tsx` 与 `CanvasCreationChecklist.tsx`：当可选时长数量超过 6 个（如 `2~45` 秒、`4~30` 秒、`4~15` 秒）时，提供常用快捷秒数胶囊 + 精确整数滑杆/步进输入组件；将 `adaptive` 渲染为直观的「自适应」标签；为 `reference_to_video` 与 `video_edit` 开放多参考图/视频/音频灵活绑定。

## 20. 无限画布高频操作防回滚、串行远端队列与三向状态对账方案

1. **根因剖析**：
   - **根因一（`unplaced` 运行无坐标挂载引发每 `2.4s` 全量画布覆盖）**：`StudioInfiniteCanvas.tsx` 在检测到 `r.status === 'unplaced'` 时启动 `2400ms` 定时器，调用 `userApi.attachCanvasRun(canvasID, u.id)` 时未传 `recovery_position`，而后端 `Service.AttachResults` 在 `RecoveryPosition == nil` 时直接原样返回 `unplaced` 状态；随后定时器因 `unplaced.length > 0` 每 `2.4s` 永久调用 `getCanvas` 并无条件执行 `setDoc(norm); latestDocRef.current = norm`，在用户连续操作 3~4 次（处于 `600ms` 防抖窗口或 `PUT /document` 在途期间）时将本地未落库的参数与节点坐标直接覆盖回旧版快照。
   - **根因二（非串行保存/刷新、快照闭包过期与 `dirtyRef` 过早清零）**：`scheduleSave(nextDoc)` 将旧时刻快照闭包传入定时器而非在执行时刻读取最新 `latestDocRef.current`；`saveNow` 在 HTTP `PUT` 返回后无条件将 `dirtyRef.current = false`，忽略了请求在途期间产生的新本地编辑；且 `409` 重试与运行轮询刷新均未跟踪 `baseDocRef` 做三向合并。
   - **根因三（渲染期 `latestDocRef.current = doc` 覆盖同步提交引用）**：组件渲染体每次重绘（如 `estimatingQuote`、`nodeQuote`、`syncState`、`isGestureActive` 变化）将 `latestDocRef.current` 重置为当前渲染帧 `doc`，与异步/防抖读取交织时可能读到旧帧文档；同时画布初次加载 `useEffect` 误将 `app.featureFlags.video_creation` 纳入依赖数组。
2. **技术方案（`web/user/src/studio/canvas/studioCanvasSync.ts` & `StudioInfiniteCanvas.tsx`）**：
   - 抽离纯函数与同步原语模块 `studioCanvasSync.ts`：
     - `reconcileStudioCanvasRemoteDocument(baseDoc, localDoc, remoteDoc, liveViewport)`：按 `id` 对 `nodes`、`edges`、`groups` 及节点内 `position`、`size`、`payload`、`payload.draft`、`asset_id` 递归做三向字段合并。凡本地相对 `baseDoc` 未改动的字段接收 `remoteDoc` 更新（如异步生成完成的 `asset_id`、天然宽高、恢复出的新节点）；凡本地相对 `baseDoc` 已改动的字段（如快速连点的 `duration_seconds`、`resolution`、拖拽后的 `position`、新增/删除节点）严格保留 `localDoc`；始终保留 `liveViewport` 并清理悬空连线与空分组，返回 `{ merged, hasUnsavedGraphChanges }`。
     - `computeUnplacedRecoveryPosition(run, doc, getNodeSize, fallbackCenter)`：计算位于 `[-900_000, 900_000]` 合法边界内且自动避让已有节点重叠的恢复坐标。
     - 复用单会话串行队列 `createCanvasRemoteOperationQueue()` 统一调度 `saveNow` 与运行轮询中的 `attachCanvasRun + getCanvas` 对账。
   - 重构 `StudioInfiniteCanvas.tsx` 状态提交与同步链路：
     - 移除渲染体中的 `latestDocRef.current = doc`，改为在 `commitDocumentMutation`、`handleUndo`、`handleRedo`、`syncCameraToReactState`、初始加载及串行远端对账中基于 `latestDocRef.current` 同步计算新快照、递增 `mutationSeqRef.current` 并原子更新 `latestDocRef.current` 与 `setDoc`。
     - `scheduleSave()` 不再携带快照参数；`saveNow` 在串行队列启动时记录 `seqAtStart = mutationSeqRef.current` 与 `submittedDoc = latestDocRef.current`：保存成功后更新 `baseDocRef.current = submittedDoc`，仅当 `mutationSeqRef.current === seqAtStart` 时才将 `dirtyRef.current = false` 与 `syncState = 'synced'`，否则保持 `dirty` 并自动续排下一次防抖保存；遇到冲突时拉取远端执行三向合并后重试保存。
     - 运行轮询仅针对 `ACTIVE_RUN_SET` 或尚未尝试恢复的 `unplaced` 运行生效，传入合法 `recoveryPosition` 完成一次性挂载恢复，并在同一串行队列内执行三向合并对账。
3. **创作工作台图片任务补拉防风暴（`StudioCreationWorkbench.tsx`）**：
   - 使用 `hydratedTaskDetailIdsRef` 记录已补拉过完整结果的任务 ID，仅在 `target?.status === 'succeeded'` 且缺少 `results[0]?.url` 时发起单次 `userApi.getTask`，彻底消除非成功任务选中时的循环请求。

## 21. 长剧本（20+ 镜）分镜解析 `SCRIPT_PARSE_FAILED` 根因与高可靠加固方案

1. **根因确认**：
   - **Token 上限截断（核心根因）**：`DefaultAgents()` 中 `script_storyboard` 的 `MaxOutputTokens` 仅为 `4096`。实测 `qwen3.8-flash` 在多行缩进 JSON 下仅 16 镜即消耗 `3688` 输出 Token（占比 90%），当输入 12KB 的 20 镜企业宣导片脚本时，输出达到 `4096` 硬上限被中途截断（耗时约 41s，`finish_reason = "length"`），导致末尾缺失 `]}`，`json.Unmarshal` 失败并抛出 `502 SCRIPT_PARSE_FAILED`。
   - **镜头数与秒数硬钳制冲突**：`BuildStoryboardUserPrompt` 将 `targetShotCount > 16` 强制钳制为 `16`（与前端可选 `20` 镜及用户原稿 `S01~S20` 冲突），且 `ParseStoryboardResponse` 将 `duration_sec > 15` 钳制为 `15`。
   - **严格类型反序列化与无重试兜底**：`ParseStoryboardResponse` 直接反序列化到严格 `int` / `string` 结构体，无法容忍 `"S01"`、`"12s"`、字符串内未转义双引号、尾随逗号或 `assets` 尾部截断，且首次失败后无紧凑降温度重试与结构化错误日志。
2. **技术加固设计**：
   - **文本 Provider 层（`internal/provider/text/`）**：`OptimizeResponse` 新增 `FinishReason` 解析；OpenAI 兼容适配器在遇到上游 `400`（如部分模型 `max_tokens` 上限为 `8192`）时采用分级回退策略（先将 `max_tokens` 降至 `8192` 并保留 `json_object`，仍失败再回退纯文本模式）。
   - **领域解析与自愈层（`internal/domain/textagent/agents.go`）**：
     - 放开 `NormalizeTargetShotCount` 至 `2 ~ 30` 镜，单镜时长放宽至 `2 ~ 45` 秒；将 `script_storyboard` / `shot_prompt_synthesizer` 默认 `MaxOutputTokens` 提升至 `12288`（`Temperature: 0.35`），`script_asset_extractor` 提升至 `8192`，配置校验上限放宽至 `32768`，并在提示词中要求紧凑单行 JSON 与中文直角引号「」。
     - 新增 `RepairAndExtractJSONObject` 与柔性字段解码器（兼容 `"S01"`、`"12s"`、`11.5`、字符串数组、尾随逗号、字符串内换行及内嵌未转义 `"` 修复，以及基于括号栈的尾部截断安全闭合恢复）。
   - **HTTP 处理器与重试层（`internal/http/handlers/text_agents.go`）**：
     - 动态计算本次请求保底 `MaxOutputTokens`（如 20 镜自动保底 `>= 13472`），超时放宽至 `180s`；若首次返回 JSON 损坏或因 `length` 截断导致有效镜头数不足目标数的 80%，记录 `slog.WarnContext` 诊断日志并自动以 `Temperature=0.2` + 紧凑修正指令重试一次；若重试异常但首次已抢救出有效分镜，则优先返回抢救结果。
   - **前端与管理后台同步（`TextAgentRoutingPanel.tsx` & `CanvasStoryboardModal.tsx`）**：同步更新后台内置场景默认 Token、温度与提示词模板（最大 `32768`），用户端剧本节点支持最高 `30` 镜选择。

## 22. 批量 20+ 镜生图/生视频根因修复、并发排队门控、超时隔离与排队取消技术方案

1. **批量 20 镜分镜生图异常与批量生视频隐患根因总结**：
   - **画布渐进回填缺失与撤销快照覆盖（核心根因）**：`StudioInfiniteCanvas.tsx` 轮询 `listCanvasRuns(refresh=true)` 时，服务端每完成 1 镜即刻递增画布 `revision` 并写入 `asset_id`，但前端 `shouldReconcileDocument` 仅在 `!stillActive`（全部 20 镜结束）时才拉取画布，导致生成过程中已完成的前序分镜长达 60s+ 不显示，且用户在此期间拖动节点再按 `Cmd+Z` 时，`pastRef` 中旧快照（`asset_id: undefined`）直接把服务端已挂载的前 8 镜 `asset_id` 覆盖清空。
   - **`CanAttachToSource` 过度校验关联节点**：`internal/service/canvas/service.go` 中 `CanAttachToSource` 对所有入边源节点（含 `script_context` 剧本节点与 `@资产` 参考图节点）做了全量 `payload` JSON 签名比对；一旦剧本节点 `payload` 或参考图 `width/height` 水合更新，在途分镜任务即无法原位回填而被降级为 `unplaced` 游离节点。
   - **批量生视频三大隐患**：① 视频 Worker `ClaimDue` 此前未限制非终态在途任务总数，`video_concurrency=2` 仅限制单步 HTTP 协程数，导致 20 镜视频会在数秒内被全部认领提交至上游触发 429 限流且无法停留在 `queued` 队列；② 本地存储模式下 `video/runner.go:signInputs` 未放行 `bailian` 读取本地图片字节，`bailian/client.go:resolveAssetURL` 未消费 `input.Data` 上传 DashScope OSS，且 `canvas/generator.go` 对 `wan-video` 强行清空了 `Inputs`；③ 前端批量发起 20 镜视频串行执行 40 次 `PUT /document` 写 `quote_token`，且 `TaskGenerator.Status` 未映射视频失败 `ErrorCode/ErrorMessage`。
2. **后端技术架构设计**：
   - **图片任务取消、超时隔离与时间字段透出（`internal/domain/imagetask`, `internal/service/imagetask`, `internal/repository/entstore`）**：
     - 新增 `StatusCanceled = "canceled"` 与 `ProgressStageCanceled = "canceled"`；在 `domainimagetask.Task` 透出 `StartedAt` / `FinishedAt`。
     - `ImageTaskStore` 与 `MemoryStore` 实现原子 `CancelQueuedTask`（支持取消 `status = queued` 及尚未发起上游请求的 `UpstreamStartedAt == nil` 任务），`Service.CancelTask` 立即将 `ActualPoints` 置零并调用 `settleTaskBilling` 100% 释放预留积分；新增 `POST /api/agent/image/v1/tasks/{task_id}:cancel`（兼容 `/cancel`）并接入 `canvas.TaskGenerator.Cancel`。
     - 将 `acquireProviderConcurrency` 调整至写入 `UpstreamStartedAt` 之前，并在真正获取并发令牌开始请求上游时刷新实际执行起点，默认回退 HTTP 超时提升至 `180s`（优先采用账号 `timeout_ms`），确保 DB 排队与并发门控等待完全不消耗最大生成超时。
   - **视频任务在途并发排队门控、本地首帧直传与即时排队取消（`internal/worker/video`, `internal/repository/entstore`, `internal/provider/video/bailian`）**：
     - `VideoTaskStore.ClaimDue` 区分「已认领在途任务轮询/取消/落盘/结算」与「新认领 `queued` 任务」：已认领任务不受并发上限阻塞；新认领 `queued` 任务严格校验全局活跃在途视频项数 `< MaxActiveItems`（对齐 `WORKER_VIDEO_CONCURRENCY`）且对应 `model_account_id` 活跃在途项数 `< account.concurrency_limit`，超限任务安全保留在 `queued` 队列（`started_at = nil`），排队时长不计入上游超时；`PrepareAttempt` 首次认领时同步写入 `VideoTask.StartedAt` 与 `running` 状态。
     - `RequestCancel` 对 `queued` 未提交视频任务立即流转至 `cancelled` 并写入 `progress_stage = "cancelled"`、原子退还全部预留积分。
     - `video/runner.go:signInputs` 允许 `bailian` 读取本地图片 `input.Data`，`bailian/client.go:resolveAssetURL` 支持直接将 `input.Data` 通过 `uploadToDashScope` 上传换取临时 URL，移除 `canvas/generator.go` 对 `wan-video` 本地参考图的清空降级。
   - **画布运行挂载与自动核价加固（`internal/service/canvas`）**：
     - `CanAttachToSource` 忽略 `title/width/height/quote_token` 等非破坏性元数据及 `script_context` 剧本节点内部变动；`Run` 与 `TaskStatus` 透出 `StartedAt` 并补齐视频失败 `ErrorCode/ErrorMessage`；`TaskGenerator.Generate` 在视频 `QuoteToken` 缺失或过期时自动调用 `Estimate` 签发令牌。
3. **前端技术架构设计（`studioCanvasSync.ts`, `StudioInfiniteCanvas.tsx`, `CanvasStoryboardModal.tsx`, `StudioCreationWorkbench.tsx`）**：
   - `studioCanvasSync.ts` 新增节点已挂载 `asset_id` 单调粘性保护与历史快照 `propagateAttachedAssetsToHistory` 变基函数；`StudioInfiniteCanvas.tsx` 基于 `seenAttachedRunIdsRef` 在任意子任务变为 `attached` 时立即增量对账，并在批量发起分镜图/视频时执行单次 `saveNow` + 并发/静默提交及参考图上限裁剪。
   - 抽取统一排队/运行计时与状态判断工具：当任务处于 `queued` 时实时渲染 `排队等待中 · 已等待 mm:ss（不计入超时）` 与一键 `取消排队` 按钮；认领进入 `running` 后基于 `started_at` 渲染 `生成中 · mm:ss`，覆盖无限画布节点卡片、剧本分镜工作台（含一键取消全部排队任务）与统一创作工作台。


## 23. 剧本 @资产 引用链路修复与模型传图能力分级技术方案（2026-12-25）

1. **根因诊断结论**：
   - AI 拆解剧本阶段后端已预填初始 `final_prompt`（此时 `@资产` 尚未生成，`reference_idx = 0` 且无 `asset_id` / `canvas_node_id`）。待用户批量生成全部 `@资产` 后，前端 `handleRunScriptShotsKeyframes` 仅在 `!s.final_prompt.trim()` 时才重跑绑定合成，且直接读取陈旧的 `sp.synthesized_bindings[shot.id]`，导致所有分镜均以 `reference_image_count = 0`、`task_type = text_to_image` 纯文生图提交，完全未传入资产图。
   - 「不生分镜图 · 直接生视频」模式原先固定写死 `text_to_video` 且未建立 `reference_image` 连线；后端 `normalizeCanvasVideoRequest` 对仅含 `reference_image` 输入且初始草稿为 `text_to_video` 的画布节点未自动切至 `reference_to_video`，会在组合匹配后清空 `request.Inputs`。
   - `BuildDeterministicCompositePrompts` 在回退字面匹配时直接 `strings.Contains`，当存在包含关系资产名（如 `移动数据看板` 与 `数据看板`）时会误把短名资产也算入同一镜头。
2. **后端改进（Go）**：
   - `internal/domain/textagent/agents.go`：字面回退匹配按资产名字符长度降序并在克隆文本上遮罩已命中区间，消除长短资产名子串误匹配。
   - `internal/service/canvas/generator.go`：`normalizeCanvasVideoRequest` 新增 `hasRefMedia` 判定——当无 `first_frame` 但存在 `reference_image` / `reference_video` / `reference_audio` 且模型支持 `reference_to_video` 时，自动提升 `request.TaskType = reference_to_video`，保留全部参考输入。
3. **前端改进（React / TypeScript）**：
   - 新增纯函数模块 `web/user/src/studio/canvas/storyboardAssets.ts` 与契约测试 `storyboardAssets.contract.ts`：
     - `resolveShotLiveAssetBindings`：实时从镜头文本 `@标签` + 防子串冲突字面匹配 + `sp.assets` + `doc.nodes` 解析就绪资产节点。
     - `buildAnchoredPromptForReferences`：剥离过期锚定前缀，严格按实际传入的 `1..K` 顺序生成 `【参考图强锚定：参考图1=…】` 提示词头。
     - `describeImageModelReferenceCapability` / `describeVideoModelReferenceCapability`：统一输出生图与生视频模型的传图能力分级元数据与徽章文案。
   - 更新 `StudioInfiniteCanvas.tsx`、`CanvasStoryboardModal.tsx`、`CanvasCreationChecklist.tsx`、`StudioModelPicker.tsx`、`StudioCreationWorkbench.tsx`，打通分镜生图 `reference` 连线、直出视频 `reference_to_video` 多资产连线，以及全端模型选择器传图能力标签与不兼容预警。

## 24. 阿里百炼 HappyWan 临时存储 `oss://` 协议与 `X-DashScope-OssResourceResolve` 修复方案（2026-12-25）

1. **根因确认**：
   - DashScope 临时上传策略接口 `GET /api/v1/uploads?action=getPolicy&model=<model>` 下发的上传目录位于 `dashscope-file-mgr` 桶，且强制携带 `x_oss_object_acl: private`。
   - 原 `internal/provider/video/bailian/client.go` 的 `uploadToDashScope` 上传成功后直接拼接返回了未签名的 `https://dashscope-file-mgr.../dashscope-instant/...` 地址，且在 `Submit` 调用 `video-synthesis` 时未携带 `X-DashScope-OssResourceResolve: enable` 请求头（之前误以为 `ws-*.maas.aliyuncs.com` 不支持 `oss://`，实则是缺少 `X-DashScope-OssResourceResolve: enable` 时网关不执行 OSS 预签名替换从而报 `scheme must be http/https`）。未签名 HTTPS URL 虽然绕过了同步参数校验，但异步生成节点的 Foundation 下载器访问 `private` 对象直接遭遇 OSS 403，导致 `media[0]: Foundation FileDownload failed`。
2. **修复设计**：
   - `uploadToDashScope`（`internal/provider/video/bailian/client.go`）：
     - Multipart 表单字段统一使用 OSS `PostObject` 标准小写 `key`（置于 `file` 字段之前），并对上传文件名做安全 ASCII 规整。
     - 返回标准 `"oss://" + strings.TrimLeft(objectKey, "/")` URI。
     - 扩展 `extensionByMIME` 支持常见图片、视频、音频格式后缀映射。
   - `Submit`（`internal/provider/video/bailian/client.go`）：
     - 当存在通过 DashScope 临时上传生成的 `oss://` 资源（`len(uploadedIdx) > 0` 或输入包含 `oss://`）时，自动在异步提交请求头中附加 `"X-DashScope-OssResourceResolve": "enable"`（与 `"X-DashScope-Async": "enable"` 并列）。
     - 保持 `buildSubmitPayload` 与 `buildWan2SplitPayload` 中对非 `uploadedIdx` 私有内网 URL 的快速拦截（`TestClientRejectsPrivateInputAssetsFast`）。
   - `signInputs`（`internal/worker/video/runner.go`）：
     - 除本地图片外，针对 `bailian` 适配器放开本地 `video`（上限 100 MiB，用于 `HappyWan` `video_edit` / `video_extend` / `reference_video`）与 `audio`（上限 20 MiB，用于 `reference_audio`）的有界读取与校验，使本地开发/单机存储下百炼全模态能力闭环可用；内联 Base64 供应商（`minimax` / `seedance` / `gasic`）维持原有的仅图片与 20 MiB 请求预算约束。

## 25. 剧本生视频声音开关、画布分组感知一键整理与多轨在线剪辑台技术方案（2026-12-25）

1. **剧本生视频 `audio_mode` 透出与能力联动**：
   - 在 `StoryboardScriptPayload` 中新增 `shot_video_audio_mode?: 'generated' | 'silent'`（默认 `'generated'`，由 `buildVideoModelCompatibleDraftPatch` 根据模型真实 `combinations` 自动降级不支持生音的模型为 `'silent'`）。
   - 在 `CanvasStoryboardModal.tsx` 批量视频控制栏增加显式「有声 / 静音」切换按钮（当模型仅支持 `silent` 时禁用并提示），并在 `StudioInfiniteCanvas.tsx` 的 `handleRunScriptShotsVideos`（单镜、批量与画布卡片快捷入口）中废除硬编码 `'silent'`，统一透传用户所选 `audioMode`。
2. **画布分组感知排布算法（`arrangeCanvasDocumentGroupAware` in `canvasEngineMath.ts`）**：
   - 区分单组局部整理与全画布一键整理：全画布整理时先将未分组上游导览节点（`note`、`script_v2`）排在左侧导览列，再将 `doc.groups` 按流水线语义（资产组 → 分镜图组 → 分镜视频组 → 自定义组按组名字典序）分块横向/纵向排布；每组内部按镜头号/自然数字序做紧凑多列网格排布并预留 `34px` 分组框边距 + `160px` 组间安全间距，剩余未分组媒体/剪辑节点独立排在下方工作区，数学上保证任意分组框与节点零重叠。
3. **资源受控的后端 FFmpeg 自动探测与流式合成接口（`internal/http/handlers/canvas_clip_export.go` + `api/openapi/openapi.yaml`）**：
   - 新增已纳入 OpenAPI 路由契约的两个接口：
     - `GET /api/agent/canvas/v1/canvases/{canvas_id}/clip-export`：探测 `exec.LookPath(ffmpeg)` 可用性、编码器与最大允许时长/片段上限。
     - `POST /api/agent/canvas/v1/canvases/{canvas_id}/clip-export`：校验用户对画布及全部引用 `asset_id` 的所有权，使用全局并发信号量（上限 1 路并发导出）与 `io.Copy` 磁盘流式落地临时输入文件（避免 Go 堆内存膨胀），构造无 Shell 注入的参数化 `ffmpeg -nostdin -threads 2 -filter_complex ... -c:v libx264 -preset veryfast -pix_fmt yuv420p -movflags +faststart -c:a aac` 合成多轨视频/图片叠层、转场淡入淡出、裁剪变速与多轨音频混音，流式返回标准 `.mp4` 并用 `defer os.RemoveAll` 立即清理临时目录。
4. **专业级多轨在线剪辑台（`clipEditorEngine.ts` + `CanvasClipEditorModal.tsx`）**：
   - 严格遵循 `DocumentV1` `rejectUnsafeDocument` 规范（持久化 JSON 键名不含任何 `url` 子串），向后兼容升级旧版 `clips` / `audio_clips` 至多轨结构（`video_tracks` 1~5 轨、`audio_tracks` 1~5 轨）。
   - 采用严格 `h-screen overflow-hidden` 上下双层弹性骨架：上层 `min-h-0 flex-1` 三栏（左素材库 `overflow-y-auto` + 类型 Tab + 名称搜索 + HTML5 拖拽入轨；中 `<canvas>` 60fps 实时多轨图片/视频/转场/调色预览监视器 + 多轨音频同步混音；右属性面板含时间变速、缩放位移填充调色、7 种转场、音量与淡入淡出），下层固定高度可调时间轴工作区（支持拖拽放置、左右裁切拉伸手柄、实时浮动时间码 HUD、播放头分割 `S` / 切除左半段 / 切除右半段、片段交换排序），以及「FFmpeg 极速无损 MP4 / 浏览器本地零服务器损耗合成」双引擎导出（支持下载到本地或一键导回当前画布）。

## 26. 剪辑台预览/光标/快捷键隔离/右键菜单与全端音频播放器修复方案（2026-12-25）

1. **视频缩略图破损根因与修复**：
   - 根因：`StudioInfiniteCanvas.tsx` 水合视频资产时跳过了 `thumbnail` 请求但回退将 `thumbUrl` 赋值为 `.mp4` 的 `previewUrl || contentUrl`，导致剪辑器卡片、左侧素材库与时间轴片段把 `.mp4` URL 赋给 `<img src>` 触发浏览器破损图片图标。
   - 修复：在 `StudioInfiniteCanvas.tsx` 中视频 `thumbUrl` 仅使用真实图片类型的 `posterUrl`（音频不使用非图片流作为 `thumbUrl`）；并在 `CanvasClipEditorModal.tsx` 与 `StudioAssetThumb` 中封装带 `onError` 守卫的多媒体缩略图组件（视频无 `poster` 时使用 `<video preload="metadata" muted playsInline>` 渲染首帧，音频使用专属波形视觉卡 + 内联试听按钮）。
2. **时间轴播放头光标无法前移根因与修复**：
   - 根因：`CanvasClipEditorModal.tsx` 的 `scrubTimelineClientX` 中误写为 `Math.min(Math.max(totalDurationMs, targetMs), rulerSpanSec * 1000)`，将任意小于 `totalDurationMs` 的目标时刻强制钳制到了 `totalDurationMs`；同时播放头手柄为 `pointer-events-none` 不可直接拖拽，且点击片段本体时未触发播放头定位。
   - 修复：修正 `scrubTimelineClientX` 钳制公式为 `Math.max(0, Math.min(targetMs, rulerSpanSec * 1000))`；为播放头顶部手柄与竖线增加 `pointer-events-auto cursor-ew-resize` 交互拖拽；并在点击轨道片段（未发生 `<4px` 拖拽位移）时同步将播放头精准定位至点击时刻。
3. **退格键删除穿透双层防护**：
   - 在 `StudioInfiniteCanvas.tsx` 全局 `keydown` 监听入口检测 `openClipEditorNodeId`、`openStoryboardNodeId`、`assetPickerMode`、`lightboxSlides`、`inspectorRecord` 及任意活动 `[role="dialog"]` 浮层，存在浮层时直接退出画布快捷键处理；同时 `CanvasClipEditorModal.tsx` 采用捕获阶段 `addEventListener('keydown', ..., true)` 并调用 `e.stopImmediatePropagation()` 阻断事件外泄。
4. **轨道片段右键上下文菜单（`data-clip-context-menu`）**：
   - 在 `clipEditorEngine.ts` 新增 `setClipTargetDurationMs` 与 `duplicateTimelineClip`，在 `CanvasClipEditorModal.tsx` 为视频、图片、音频片段绑定 `onContextMenu` 弹出视口自适应右键菜单，覆盖分割、切除左右半段、快速时长设定/延长（2s/3s/5s/8s/+1s/+2s/恢复原长）、向后复制片段、前后交换顺序、快捷转场、静音切换与删除片段。
5. **全端音频预览与在线试听闭环**：
   - 扩展 `StudioArtworkInspector.tsx` 与 `StudioLightboxModal.tsx` 的 `mediaType` 支持 `'audio'`，渲染带动态波形进度条、播放/暂停、进度拖拽、静音与时间码的专属音频播放器。
   - 更新 `StudioAssetVault.tsx` 增加「音频」类型筛选 Tab、音频数量统计、资产卡片内联一键试听按钮、正确的 `mediaType: 'audio'` 详情透传及推入画布时按媒体类型创建 `audio_v2` / `video_v2` / `image_v2` 节点。

---

## 27. 云效（Yunxiao Flow）打包与 `159.195.14.17` 线上 Docker Compose 部署技术方案（2026-12-25）

1. **云效构建与推送驱动（`scripts/devops/yunxiao-ci.sh`）**：
   - 在云效 `public/cn-hangzhou`（`alinux3:latest`）构建容器内使用国内阿里云 / `npmmirror` 镜像缓存 Go `1.26.0` 与 Node.js `22.14.0`。
   - 后端使用 `CGO_ENABLED=0 GOOS=linux GOARCH=amd64` 交叉编译静态二进制（`mikiko-gallery-studio-api`、`db-migrate`、`media-backfill`、`local-bootstrap`、`worker`）；前端按线上 Docker 网关路径规范编译 `user-web`（`VITE_BASE_PATH=/`）、`admin-web`（`VITE_BASE_PATH=./`）与 `docs-web`（`VITE_BASE_PATH=./`），产出 `release/mgs-*.tar.gz` 与 `checksums.txt` 并归档至云效 Packages（`flow_generic_repo`）。
2. **远端原子镜像构建与数据库迁移（`scripts/devops/remote-deploy-docker.sh`）**：
   - 通过 SSH 流式上传至 `159.195.14.17` 临时目录并做 SHA-256 完整性校验。
   - 基于轻量运行时镜像（`alpine:3.22` + `ffmpeg` 用于 `api` / `worker`，`nginx:1.27-alpine` 用于三端前端）秒级组装本地 Docker 镜像，零线上编译负载；部分组件发布时自动继承其余组件当前镜像 Tag。
   - 自动备份 `/home/mikiko/config/runtime.env` 与 `/home/mikiko/deployment.json`，原子更新 `APPLICATION_VERSION` / `IMAGE_TAG`，调用 `mikiko-gallery-studio-db-migrate --reconcile-legacy-setup-binding` 执行迁移（若失败自动回滚配置），再通过 `MGSCTL_RUNTIME_DIR=/home/mikiko MGSCTL_RUNTIME_USER=0:0 docker compose ... up --detach --wait --force-recreate` 滚动更新应用服务并校验 `/readyz` 与 `https://mikiko.studio`。
3. **Pipeline-as-Code 定义（`scripts/devops/yunxiao-pipeline.yml`）**：
   - 绑定 GitHub App 连接 `abioo5s9pqgikmtj`（`FatBallFish/mikiko-gallery-studio.git` `main` 分支）、Packages 连接 `c5fzjraimf3qb6xf` 与加密变量组 `2555`（`sub2api-overseas-deploy`），全部作业设为 `driven: manual` 支持按需零空耗触发。

---

## 28. 原生图像模型（`gemini_banana` / `qwen_image` / `seedream_image`）扩展比例保存与生图链路技术修复方案（2026-12-25）

1. **根因分析**：
   - **后台保存拦截根因**：`modeladmin.Service.CreateModelAccountModel` / `UpdateModelAccountModel` 在加载所属 `ModelAccount` 判断是否为原生图像适配器前，无条件调用了传统 OpenAI 兼容网格校验函数 `modelhub.NormalizeCapability`（硬编码 `imageMaxAspectRatio = 3.0` 且要求所有 `(base_resolution, ratio)` 组合能在 `3840x3840` 16px 网格下求解），导致 `gemini-3.1-flash-image` 的官方扩展比例 `1:4`、`4:1`、`1:8`、`8:1`（`max_aspect_ratio = 8`）在保存时立即抛出 `400 BAD_REQUEST: supported_ratios contains an invalid ratio`。
   - **下游生图与前端展示隐患**：
     - `imagetask.Service` 的 `CreateTask`、`prepareRequest`（`Preflight` / `PreflightMetadata`）与 `Execute` 在请求未显式传入 `operation` 字段（如用户创作工作台 `StudioCreationWorkbench.tsx` 提交的常规 `createTask` 请求）时，会先走 `modelhub.NormalizeResolveRequest` 触发 `max_ratio > 3` 拦截，早于 `Resolver.ResolveContext` 的 `hasNativeRoute` 分流。
     - `StudioCreationWorkbench.tsx` 与 `CanvasCreationChecklist.tsx` 对图片模型的 `aspect_ratios` 使用了 `.slice(0, 8)`，导致第 9~14 项比例（`5:4`、`21:9`、`1:4`、`4:1`、`1:8`、`8:1`）在前端面板被截断隐藏；且切换模型时未收敛 `imgFormat` 到目标模型的 `output_format` 列表。
2. **修复设计**：
   - **原生能力感知的后台保存校验**：
     - 在 `internal/domain/modelhub/capability.go` 新增 `NormalizeCapabilityForNativeProfile(raw ImageModelCapability, profile nativeimage.CapabilityProfile)`：依据 `profile.MaxAspectRatio`（如 Banana 3.1 Flash 的 `8`、Seedream 的 `16`）与 `profile.AspectRatios` 白名单校验 `supported_ratios`，跳过传统 `3840` 16px 网格求解，同时完整保留非原生模型的 `NormalizeCapability` 行为与单测契约。
     - 在 `internal/service/modeladmin/service.go` 的 `CreateModelAccountModel` / `UpdateModelAccountModel` 中先读取 `account`；当 `IsNativeImageCandidate` 成立时解析并校验 `modelhub.NativeConfig(candidate)`，并使用 `NormalizeCapabilityForNativeProfile` 完成能力归一化。
   - **生图与预检路由级原生识别**：
     - 在 `internal/domain/modelhub/resolver.go` 新增 `IsNativeRouteContext(ctx, routeModelCode)`；在 `internal/service/imagetask/` 的 `CreateTask`、`prepareRequest`、`Execute` 及 `TestModelAccount` 中，若目标路由为原生图像路由（或候选为原生图像适配器），自动补齐原生 `Operation` 并绕过传统 `3:1` 网格预归一化，交由 `resolveNativeRoute` 与 `nativeimage.ValidateRequest` 按真实模型档案严格校验。
   - **用户端全比例透出与参数自适应**：
     - 移除 `StudioCreationWorkbench.tsx` 与 `CanvasCreationChecklist.tsx` 中的 `.slice(0, 8)` 比例截断，补充 `4:5`、`5:4`、`1:4`、`4:1`、`1:8`、`1:8`、`8:1` 的比例缩略框几何尺寸映射，并在 `StudioCreationWorkbench.tsx` 切换模型时自动收敛 `output_format` 且对原生图像模型携带 `operation`。

---

## 29. 非 Gemini 模型（万相生图/视频、千问、即梦、海螺）保存比例修复与 Codex GPT Image 2 / 2.5 / 2.6 适配技术方案（2026-12-25）

1. **多厂商非 Gemini 模型根因与修复设计**：
   - **通义万相原生生图（`wan2.7-image` / `wan2.7-image-pro` / `wan2.6-image` / `wan2.6-t2i`）及百炼 `usage.size` 计量解析**：
     - 在 `internal/domain/nativeimage/contracts.go`（`ProfileForModel`）与 `web/shared/native-image.ts`（`nativeImagePresets`、`nativeImageProfile`）注册 `wan2.7-image`（最高 2K、`4194304` 像素、`8:1` 比例）、`wan2.7-image-pro`（最高 4K、`16777216` 像素、`8:1` 比例）、`wan2.6-image`、`wan2.6-t2i`（`4:1` 比例）与 `qwen-image-2.0`、`qwen-image-2.0-pro`，统一复用 `qwen_image` 多模态同步端点 `/api/v1/services/aigc/multimodal-generation/generation`。
     - 实测百炼 `wan2.7-image` 返回 `usage.size = "1024*1024"` 而非 `width/height` 数值字段：在 `internal/provider/qwenimage/client.go` 与 `internal/domain/nativeimage/usage.go`（`MeteringUsage`）增加 `size` 字符串宽高回填，保障计费结算与媒体资产宽高精确落库。
     - 在 `web/admin/src/pages/ProviderModelsPage.tsx` 抽离统一的 `defaultNativeModelPricing(profile)`，切换任意 `qwen_image`（含千问与万相型号）、`seedream_image` 或 `gemini_banana` 预设时自动注入匹配的 `CNY` `output_tiers`（及 Seedream `layer_tiers`）并默认启用，消除空白成本阻断保存。
   - **全链路 `21:9` 比例免约分与 `SizeModePixel` 预检放行**：
     - 修复 `internal/domain/modelhub/capability.go` 的 `NormalizeRatio`、`web/admin/src/pages/ProviderModelsPage.tsx` 的 `normalizeRatio` 与 `web/admin/src/pages/VideoProviderAccountsPanel.tsx` 的 `normalizeRatio`：对标准宽银幕比例 `21:9`（含 `9:21`）保持原始字面量不约分为 `7:3`，并在视频面板中保留 `adaptive` 字面量。
     - 在 `capability.go` 的 `normalizeResolveRequestWithMaxAspectRatio`（`SizeModePixel` 分支）中，当 `maxAllowedAspectRatio > imageMaxAspectRatio`（即路由快照查询前的预归一化阶段）时放宽像素下界至 `262144`、上界至 `17203200`、比例至 `maxAllowedAspectRatio`（`16.0`），单快照路由解析后再对非原生路由严格执行 `IsLegalCustomImageSize`（`3:1` 与 `655360~8294400`）。
   - **视频模型保存事务补偿、费率兜底与百炼 BaseURL 清洗**：
     - 在 `internal/provider/video/bailian/client.go` 的 `NewClient` 中兼容剥离 `/compatible-mode/v1`、`/compatible-mode` 与 `/api/v1`，防止误填 OpenAI 兼容模式后缀导致 404。
     - 在 `internal/domain/video/native_pricing.go` 的 `seedanceModelSupportsResolution` 兼容火山方舟推理接入点 `ep-*` 前缀。
     - 在 `web/admin/src/pages/VideoProviderAccountsPanel.tsx`：① Seedance 费率 `with_input_video_million_tokens_cny` 缺省自动回退至 `primary` 单价，避免勾选参考视频/视频编辑时触发 `422`；② `editModel` 将历史 MIME 格式（如 `image/png`）归一化为扩展名（`png`）并在前端提前提示型号不支持的历史遗留分辨率；③ `saveModel` 记录原模型/原能力启用状态，一旦中途保存能力或费率报错立即自动恢复原启用态，杜绝线上模型被意外留置为停用。
2. **Codex `GPT Image 2 / 2.5 / 2.6` 全栈适配方案**：
   - **后端 `imagetask` 家族匹配**：在 `internal/service/imagetask/service.go` 将 `isGPTImage2Model` 升级为匹配 `gpt-image-2`、`gpt-image-2-*` 与 `gpt-image-2.*` 前缀，使 `gpt-image-2-zx`、`gpt-image-2.5-flare`、`gpt-image-2.5-sunburst`、`gpt-image-2.5-*-zx`、`gpt-image-2.6-flare`、`gpt-image-2.6-sunburst` 全部获得 `images` / `codex_responses` 协议兼容与 `1K/2K/4K` 比例尺寸计算能力。
   - **前端 `providerCapabilityProfiles.ts` 预设与规则拆分**：在 `OPENAI_IMAGE_PRESETS` 置顶新增 `gpt-image-2`、`gpt-image-2.5-flare`、`gpt-image-2.5-sunburst`、`gpt-image-2.6-flare`、`gpt-image-2.6-sunburst` 五款 Codex 预设（支持 `auto / ratio / pixel`、`1K / 2K / 4K` 与 `1:1 / 16:9 / 9:16 / 4:3 / 3:4 / 3:2 / 2:3 / 21:9`）；在 `resolveImageModelCapabilityRules` 中仅对 `gpt-image-1` 系列限制 `['auto', 'pixel']`，对 `gpt-image-2*` 系列完整保留 `['auto', 'ratio', 'pixel']`。
   - **线上发布与数据同步**：通过云效流水线 `1466486` 部署至 `https://mikiko.studio` 后，通过管理端标准 API 在 `Mikiko Image Low / Medium / High` 账号补齐 `gpt-image-2.5*`、`gpt-image-2.6*` 真实模型，并在 `GPT Image` 分组创建 `GPT Image 2`、`GPT Image 2.5`、`GPT Image 2.6` 路由模型及统一售价规则。

---

## 30. 软删除模型/路由配置局部唯一索引（Partial Unique Index）与存量迁移技术方案（2026-12-26）

1. **根因分析**：
   - `model_account_models`、`route_models`、`route_model_groups`、`route_model_candidates`、`route_model_prices`、`text_models`、`video_model_capabilities`、`video_model_rate_cards`、`video_route_configs` 均使用 `SoftDeleteMixin`（删除时仅更新 `deleted_at = NOW()` 与停用状态以保留历史任务外键/审计快照），但其 Ent Schema 中的 `.Unique()` 索引未声明 `WHERE deleted_at IS NULL`。
   - 当管理员删除旧模型（例如百炼万相视频账号 `#7` 下的 `wan3.0-video`）后重新添加同 `model_code` 模型时，PostgreSQL 命中全表唯一索引 `modelaccountmodel_account_id_model_code` 并抛出唯一约束冲突，后端将其映射为 `409 model account model already exists`。
   - 此外，Ent `client.Schema.Create(ctx)` 默认不会删除既有数据库中已存在的旧无条件唯一索引，因此在升级存量 PostgreSQL / SQLite 数据库时必须显式执行幂等旧索引清理。
2. **修复架构设计**：
   - **Ent Schema 局部唯一索引化**：为上述 9 张软删除配置表的业务唯一索引统一配置独立 `StorageKey`（如 `model_account_model_active_code`）及 `.Annotations(entsql.IndexWhere("deleted_at IS NULL"))`，并重新执行 `go generate ./internal/repository/ent/...`。
   - **存量数据库幂等索引迁移（`RetireSoftDeletedConfigLegacyUniqueness`）**：在 `internal/repository/db/` 新增迁移步骤并接入 `migrateLocked`（位于 `client.Schema.Create` 建好新局部唯一索引之后），在 PostgreSQL 与 SQLite 下幂等执行 `ALTER TABLE ... DROP CONSTRAINT IF EXISTS ...` 与 `DROP INDEX IF EXISTS ...` 移除旧全表唯一索引（如 `modelaccountmodel_account_id_model_code`、`routemodel_code`、`routemodelgroup_code`、`routemodelcandidate_route_model_id_account_model_id`、`routemodelprice_route_model_id_task_type_base_resolution`、`textmodel_account_id_model_code`、`videomodelcapability_account_model_id`、`videomodelratecard_account_model_id_rate_version`、`videorouteconfig_route_model_id`）。
   - **删除级联软删除与快照过滤**：
     - 在 `ModelAdminStore.deleteModelAccountModel` 事务内同步将关联的未删除 `VideoModelCapability` 与 `VideoModelRateCard` 标记为 `enabled = false, deleted_at = now`。
     - 在 `ModelAdminStore.deleteRouteModel` 事务内同步将关联的未删除 `VideoRouteConfig` 标记为软删除，并清理 `RouteModelGroupMember` 与 `RouteModelVisibilityGroup` 成员关系。
     - 在 `AdminVideoStore.Snapshot` 中先加载未删除的 `ModelAccount` 与 `ModelAccountModel` ID 集合，过滤掉父模型或父账号已软删除的孤儿 `VideoModelCapability` 与 `VideoModelRateCard`；在 `SaveVideoModelRateCard` 中基于全量历史最大 `rate_version` 递增版本号，避免与历史已软删除费率版本冲突。

---

## 31. 单路由跨画质候选分流（Resolution-Partitioned Routing）与线上目录标准化技术方案（2026-12-26）

1. **单路由跨画质候选分流机制（`1K -> Low`、`2K/4K -> Medium/High`）**：
   - **`visibleRouteModelLimits` 分辨率并集兜底**：在 `internal/domain/modelhub/resolver.go` 中，当同一路由下的各候选模型共享兼容的 `SizeModes / AspectRatios / OutputFormat`，但按画质档位拆分（例如 Low 账号候选声明 `SupportedBaseResolution: ["1k"]`，Medium/High 账号候选声明 `["2k", "4k"]`，交集为空）时，`visibleRouteModelLimits` 自动采用各健康候选的 `SupportedBaseResolution` 并集（`["1k", "2k", "4k"]`）及最大像素边界并集，同时对有交集的普通多候选路由保持原有安全交集语义不变。
   - **`CandidateSupportsRequest` 与 Worker 执行期 `candidateWithTrustedSizeCapability` 严格画质隔离**：
     - 在 `CandidateSupportsRequest` 中对 `auto / ratio / pixel` 全模式统一校验 `resolvedBaseResolution` 是否包含于候选的 `SupportedBaseResolution`，杜绝 `auto`（默认 1K）或 `pixel` 模式跨档错配。
     - 在 `candidateWithTrustedSizeCapability`（Worker 执行已锁定尺寸的任务快照时调用）中，仅当候选未显式限制 `SupportedBaseResolution`（`len == 0`）时才补充 `baseResolution`，严禁把 `2k / 4k` 强行注入仅支持 `1k` 的 Low 候选。
   - **`ValidateRouteImagePricing` 路由级档位覆盖校验**：在 `internal/service/modeladmin/image_pricing.go` 中，非原生图片路由校验 `OutputTiers` 时改为验证**每一个价格档位至少被该路由下某一个已启用候选支持**（且每个候选均支持所声明的操作类型），从而允许 `1k` 专属候选与 `2k/4k` 专属候选共存于同一统一售价路由模型下。
2. **线上模型与路由标准化编排**：
   - 部署后端分流能力后，通过管理端标准 API 完成线上图片（`GPT 图像`、`Gemini Banana`、`即梦 Seedream`、`通义万相`、`通义千问`）与视频（`阿里通义万相` 置顶、`字节即梦 Seedance`、`MiniMax 海螺`）的分组命名、模型名称、成本档位、折扣/加成售价及候选优先级配置，并通过用户端预估与生成接口逐项实测。
