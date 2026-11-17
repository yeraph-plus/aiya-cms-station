# front-station — 视觉契约

> **定位**：视觉层的唯一判据源（`src/styles/tokens.css` 头部注释引用这里）
> ——令牌、刻度、判据原则。**稳定契约：只写「是什么、什么是允许的」**，
> 不写计划、阶段、状态与修订记录（那些一律进 [`HISTORY.md`](./HISTORY.md)）。
> 交互行为与移动端布局判据在 [`UX.md`](./UX.md)，同为准契约；架构分层与
> 实现契约见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)。
>
> **维护约定**：改任何刻度/令牌先改这里、再改代码（顺序见 §1），系统性
> 约定同时落守卫用例（§3）。本文件 §2 是全部刻度与令牌的**唯一出处**——
> 其他文档（含 UX.md）引用刻度时只引用、不复制。

## 1. 判据原则

- **布局不动，收敛默认值**：人工调过的版式一律保留；改动发生在
  `tokens.css` / `ui/` 原件 / 共享 class 配方层面，让页面自动继承。
- **顺序：令牌 → 元件 → 调用点**。反序等于几十个文件改两遍。
- **验收 = `npm run verify` + 浏览器实测**（1440/375 × 明/暗）。
- **壳层零水合边界不动**（vanilla 委托脚本）；动态件以岛为单一事实源，
  不维护 `.astro` 镜像实现。
- **零视觉变化的纯重构优先**：令牌晋升一律沿用原值，把「统一命名」与
  「改外观」拆成两个可独立回滚的提交。

## 2. 现役刻度与令牌（唯一出处）

- **品牌与功能色**：后端六位不透明 RGB 进入 `--brand`，只用于进度条等装饰；
  `--primary` 是分别为明 / 暗表面派生的功能色，供文字链接、选中态和实底动作
  共用。功能色在已登记的 background / surface / popover / secondary / accent /
  discussion 及其功能色轻染底（5% / 10%）上，普通文字对比度至少 4.5:1；实底前景
  `--primary-foreground` 按 WCAG sRGB 相对亮度选择黑或白，同样至少 4.5:1。
  已达标的原色保留，不达标时只向该模式的深 / 浅端点混合到达标；计算与
  表面清单在 `lib/theme.ts`，测试与 tokens.css 的表面声明逐项核对。
  悬停实底走不透明 `--primary-hover`，不以整体 opacity 或背景透明度代替，
  保证前景不因底图 / 表面透出而失去对比度。危险实底同理使用独立前景 / 悬停
  令牌。默认次要文字在登记的不透明表面上也须达到文字对比度目标；禁用态和
  装饰色不冒充可操作文字。图片叠字另由既有遮罩保障，不纳入纯色计算结论。
- **圆角刻度**：`--radius: 6px` 系（`rounded-md` / `rounded-lg`）；
  `rounded-full` 仅限 chip、头像、圆形按钮；**`rounded-xl` 禁止逸出
  `src/components/ui/`**（shadcn 出厂 12px 在刻度外）。图上元素（广告角标底、
  缩略图删除钮）的黑底白字不属于遮罩体系。
- **阴影三档**：`shadow-none` 静止面（卡片默认）/ `shadow-sm` 悬浮面（下拉、
  气泡、悬停卡片）/ `shadow-md` 浮出层（toast、返回顶部、灯箱）。新增阴影
  必须能报出档位。
- **任务控件档位**：Button 的紧凑档 `sm`、普通档 `default` 沿用现有桌面刻度；
  明确触控档 `touch` 高度 44px、最小宽度 44px，`icon-touch` 为 44px 方盒，
  图标继续沿用控件内部刻度。扩大真实布局盒，不用可重叠的透明伪元素扩命中区。
  文字链接与密集表格保留独立语义，不能靠全局放大每个 Button 改写布局。
  原生评分单选在粗指针设备上采用相同最小盒，键盘焦点与视觉星标仍分别表达。
- **模态配方**：Dialog / AlertDialog 使用浮出层阴影 `shadow-md` 与弹出层
  动效 `duration-base`；高度上限 85svh。Dialog 标题和关闭区不随正文滚动，
  正文经 `DialogBody` 独立滚动；关闭钮使用触控方盒。标题为关闭钮预留行内末端
  空间，长说明允许换行。客服保持自有的消息滚动区与固定发送区。
- **卡片配方**：`rounded-lg border border-transparent bg-surface` + 内容内距
  `p-4`（紧凑 `p-3`，列表行 `p-4 sm:p-5`）；静止面**不留可见描边**，靠
  「白纸浮在灰底 + 6px 圆角 + 间距」分隔（纸面配方）；
  可点击卡片加 `transition-shadow duration-base hover:shadow-sm`——悬停**抬一档
  阴影**，不出现描边（`shadow-sm` 档，见上）；需要常态边界的密集面板显式加
  `border-border`，并说明原因。
  `ui/card` 出厂默认已本地化为站点配方（`gap-0 rounded-lg py-0`、去 shadow、
  边框透明但保留 1px 盒），所以去线不会引起任何布局位移。
- **卡片标题悬停**：标题色一律转向**站点主题色**（`group-hover:text-primary`），
  与全站链接同源；不用灰度代替主题色。
- **信息流标题区**：卡片视图的两行标题保留区从顶部对齐，短标题与长标题
  共用起点；列表行的分类前缀最多占文字列三分之一，余量留给标题。
  标题 / 摘要预留行数、媒体比例、内容列数与卡片间距保持各自既有配方。
- **首页区块标题栏**：标题文字采用 20px / 24px，图标为 28px，两者间距 8px。
  文字首行保留 32px 行盒，图标下移 4px，使图标盒底部与装饰线底部对齐；
  长标题时图标跟随末行底部。仅标题文字为归档入口，图标与行内留白无点击或
  hover 响应。标题栏单行总高 48px；装饰线左端对齐标题文字（有图标时缩进 36px），
  宽 50px、厚 4px，使用主题色 `primary`，线顶距文字行框底 2px。线下先留 14px，
  标题栏与卡片再隔 12px，保留完整标题栏高度与下方呼吸空间；长标题可换行，
  装饰线随末行下移。右侧翻页控件沿用 Button 的普通 `icon` 档（36px），与标题栏顶部对齐；
  翻页控件的启用与禁用状态均不另覆写尺寸。
- **卡片媒体**：卡片视图 `aspect-[16/10]`（杂志比例），列表行缩略图
  `aspect-video`；媒体悬停缩放 `group-hover:scale-[1.04]` 且必须包在
  `overflow-hidden` 盒内，缩放不得侵入文字列。
- **正文节奏两档**：文章正文（`prose-content`）的纵向间隔只有两档令牌 ——
  `--prose-gap-text: 0.75rem`（段落、列表项等文本步进）与
  `--prose-gap-block: 1rem`（列表/图片/表格/引用/代码块，以及后端模板零件块：
  折叠、提示、术语表、关联卡、按钮与剪贴板槽）。标题上距从块级档派生
  （h2 ×2、h3 ×1.5、h4 ×1），标题下距用文本档。Tailwind Typography 只负责
  文字语义（字号、颜色、项目符号、引用缩进），**它的 20/32/48px 编辑节奏不
  得生效**；`shell.css` 的 `.prose-content` 段是这些间隔的唯一出处，零件盒
  内距统一 `0.75rem 1rem`（紧凑档），盒内首/末子元素外边距清零、行内表情
  与网格术语列不得继承外边距。解锁后的正文与正常正文走同一条渲染路径
  （同一个 `PROSE_CLASS`），三处门禁状态的起点与正文一致。
- **字号阶梯**：2xs（11px，角标/计数/时间戳等微信息档）/ xs（元信息）/
  sm（正文默认）/ base（详情正文）/ lg（页头标题）；xl 以上仅限首页 banner
  与详情 h1。
- **字体栈**：站点字形 = 自托管 Station Sans——OFL 1.1 的 Noto Sans CJK 派生的三个
  语言族 `Station Sans SC` / `TC` / `JP`，简/繁/日字形由**族**决定，不依赖 `locl`。
  基础栈（`--font-display` 与 `--font-body` 同值）：

  ```css
  'Station Sans SC', 'Station Sans TC', 'Station Sans JP', 'PingFang SC', 'PingFang TC',
    'Hiragino Sans', 'Microsoft YaHei', 'Microsoft JhengHei', 'Yu Gothic UI',
    'Noto Sans CJK SC', 'Noto Sans CJK TC', 'Noto Sans CJK JP', system-ui, sans-serif
  ```

  `:lang(zh-Hant|zh-TW|zh-HK|zh-MO)` 让 TC 族置顶、`:lang(ja)` 让 JP 族置顶：标了
  语言的日文引文取日文字形，未标语言的中日混排按文档语言取字形（假名在三族构建里
  字形一致，混排不缺字）。Regular（400）正文、Medium（500）标题强调，六份分片 css
  由 AppShell 引入；`--font-mono` 不走 Station Sans。零依赖兜底页（gate/500）内联
  同一基础栈，web 字体不达时自然回落栈内系统黑体。手写层禁止新增 `font-family`
  字面量与 `font-[…]` 任意值，字体一律走令牌。

  分片由仓库内管线生成，不依赖任何第三方字体包：`scripts/fonts/` 取源（上游每语言
  OTF 入 `.cache/fonts/`，不入版本管理，镜像 cdn.jsdelivr.net 优先）→ 快照官方覆盖表
  `ranges.json` + 字频顺序 `order.json` → harfbuzz 子集化为
  `src/fonts/station-sans/<族>/` 的 woff2 与分片 css（管线命令 `npm run fonts:fetch`、
  `fonts:snapshot`、`fonts:build`、`fonts:check`，`verify` 已含 check）。SC 族装前段块
  与字频常用字（10,000 码位）；
  TC/JP 族只装与本族字形**实际不同**的码位（5,210 / 8,663 码位，逐字形比对轮廓哈希，
  日文专有汉字含在内），相同字形由 SC 族承担，故不存在风格断裂；三族两字重合计
  9.65MB，纯中文页只拉一两片核心片与自身汉字所在片。emoji/符号块有意排除，以免以
  单色字形遮蔽系统彩色 emoji。

- **遮罩两档**：`--scrim-modal`（模态遮罩，dialog/alert-dialog 消费）与
  `--scrim-immersive`（沉浸遮罩：灯箱、全屏编辑器）。封面文字保障的英雄
  渐变 = `shell.css` 的 `.hero-scrim`（沉浸遮罩同色相的定档透明度），
  详情头图与分类卡共用。手写层禁止 `bg-black/*` 与渐变遮罩字面量。
- **命名容器**：`--container-shell: 1510px`（AppShell/Footer 的
  `max-w-shell`）与 `--container-dialog-sm: 380px`；新增任意 `max-w-[…]`
  禁止，一律走命名容器。存量豁免（一次性宽度，不升容器令牌）：
  SearchBox `20rem`、SmiliesPicker `24rem`、SupportChat `85%`、
  ConfirmPopover `220px`。
  会员方案比较使用标准 `max-w-4xl` 宽档，是紧凑表单容器的明确例外；不新增
  自定义宽度令牌。
- **动效**：`--transition-duration-fast/base/slow`（120/200/300ms 语义：
  微交互 / 弹出层 / 页面级；Tailwind v4 duration 命名空间，生成
  `duration-fast/base/slow` 工具类，壳层 CSS 以 `var(--transition-duration-*)`
  读取）+ `--ease-standard`；组件层时长一律走令牌工具类，字面时长守卫
  禁止。一次性确认脉冲 = `animate-pop`（tokens.css 令牌，动作成功态
  翻转时触发一次，微交互档）。
  视图过渡：侧栏与双壳顶栏/底栏以 `transition:name` 持久匹配（导航时
  壳保持原位，内容区走 shell.css `::view-transition-*` 的方向性淡移，
  降级浏览器回落路由器自带 crossfade）；Toaster 以 `transition:persist`
  跨导航存活。列表入场动画只给客户端追加项（fade-up、页面级档），
  SSR 首屏与翻页/筛选的内容替换不做入场动画。
  `prefers-reduced-motion: reduce` 全局豁免已入 tokens.css（视图过渡由
  路由器自行豁免、含返回顶部 JS 顺从）；存量偏差沿「随触摸归一」政策
  （现余路由进度条循环周期一项）。
- **断点词汇表**：壳层双壳切换唯一断点 **992px**（`min-[992px]:` /
  `max-[991px]:`）；岛内自适应用标准 `sm:`(640) / `lg:`(1024) / `2xl:`(1536)。
  **内容驱动的列数走容器查询**，不走视口断点：`PostLoop` 栅格以 `@container`
  为根，列数为 `@2xl`(672) / `@4xl`(896) / `@6xl`(1152) 三档——190px 壳层侧栏
  会吃掉所有桌面视口宽度，视口断点会把 1280 下的四列压到 230px 以下；容器查询
  让卡片实测度量稳定在 210–270px，侧栏折叠也不需要额外断点。
  两条实测禁令：禁用 `lg:` 做壳切换（992–1023px 区间双壳全隐）；禁用
  `min-[1440px]:`（Tailwind v4 实测不生成）。
- **令牌词汇表映射**：`tokens.css` 的 `@theme inline` 即双词汇表
  （shadcn 系 / 原型语义系）的钉死映射（`muted→secondary`、`input→border`
  等）；新增语义色先进原始属性 + `.dark` 覆写，再挂 `@theme`。在册互动
  语义色：`like`（点赞红）/ `star`（评分星黄）/ `favorite`（收藏橙）——
  手写层禁用 Tailwind 出厂红/黄/橙调色板类，一律走这三枚令牌。

## 3. 防回潮守卫

`tests/style-guard.test.ts` 的 vitest 守卫常驻执法，是本契约的可执行形态：
rounded-xl 限 ui/、禁 `min-[1440px]`、vh 上限禁用（一律 svh）、命名容器
强制、islands 遮罩字面量清零、互动语义色强制（出厂红/黄/橙调色板类禁入
手写层）、字号阶梯强制（任意 `text-[…px]` 禁入手写层）、hex 白名单
（gate/500/theme/page.server 的零依赖兜底页豁免）、字母头像单方（共享
`islands/Avatar.tsx`）、错误码出口
唯一（`lib/feedback`）、lucide-static 服务端独占（岛内图标走
props/termIconMap）、裸输入 label 钉扎、组件层字面时长禁止（时长走
`duration-fast/base/slow` 令牌工具类）、字体栈唯一（`font-family` 字面量
只许 tokens.css 与 gate/500 内联豁免，三处基础栈逐字一致、栈首必须
`Station Sans SC`，TC/JP 族紧随其后，简/繁/日系统面与 `:lang()` 区域
重排必须在场）、正文节奏单一声明（正文与模板
零件同走 `--prose-gap-block`）、正文容器配方唯一（`prose-content` 只在
`lib/prose.ts` 组装）、模态高度 / 阴影 / 动效、当前消费者的本地化关闭与正文
滚动区（客服使用自有消息区）。

`tests/theme.test.ts` 使用独立 WCAG 计算校验品牌派生色、悬停与实底前景、
已登记表面及轻染底；同时核对表面清单、静态默认色和动态派生值，拒绝非六位
RGB 与样式注入。纯色计算不替代图片叠字和真实页面的浏览器验收。

**新增系统性约定时优先落成守卫用例，而不是口头规范。**
