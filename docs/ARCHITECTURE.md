# front-station — 架构与实现约定

> **定位**：本文件是前端架构分层与实现约定的活文档，改动前先读这里。分工：
> 项目介绍与部署见 [`../README.md`](../README.md)；**契约文档**（稳定判据，
> 只写「是什么、什么是允许的」，不含计划与状态）：视觉刻度与令牌见
> [`DESIGN.md`](./DESIGN.md)、交互判据见 [`UX.md`](./UX.md)；迭代史、批次
> 记录与已关闭台账见 [`HISTORY.md`](./HISTORY.md)——**契约文档变更先于
> 代码，执行记录只进 HISTORY**。
> 后端契约真源在 `aiya-core/src/Api/Contract/`，冻结基线为
> `src/lib/core/contracts.snapshot.v1.json`（vitest 逐 DTO 比对执法）。

## 分层（依赖只能向下）

```
pages/            路由：参数解析 → loadPage → HTTP 状态 → SEO，不写业务逻辑
components/layout/  双壳（全 Astro，零水合，992px 断点切换）：
                  AppShell（唯一入口：主内容单次渲染）+
                  desktop/（DesktopSidebar 190/76px、DesktopHeader）+
                  mobile/（MobileTopBar 含搜索弹窗、通知、积分气泡、用户槽、
                  TabBar 前 4 项+「更多」、MobileMenuDrawer 全菜单抽屉）+
                  共享件（BaseHead、PageHeader、PageState、Icon）。布局交互 =
                  委托式原生 <script>（document 级监听，ClientRouter 换页后
                  天然存活）；色模式的解析、预涂装与系统/断点监听归
                  `lib/color-mode` + AppShell，桌面岛只负责三态循环；
                  ClientRouter 提供 SPA 导航
components/islands/  React 岛：UserCenter（登录窗/注册窗/用户菜单/积分气泡/
                  会员弹窗/会员徽章，shadcn 零件组装；通知气泡与客服 Dialog
                  在壳层独立挂载）、BackToTop、ColorModeToggle、PostLoop、
                  CommunityFeed、CommentSection、详情三壳岛等，按需增补
components/ui/      shadcn 控件，只服务 islands/，壳不导入
lib/core/         contracts.ts（zod 线上契约，后端 PHP DTO 的逐字段镜像，
                  改后端先改这里；显示文本字段经 wpText 在解析时统一做一次
                  WP 实体解码——HTML 载荷字段与讨论 #标签# 刻意不解）→
                  client.ts（唯一 transport：基址校验、超时、写路由白名单、
                  响应全量 safeParse、错误只透出 status+requestId+aiya_* 码）→
                  server.ts（secret 类环境变量唯一入口；island/browser 导入
                  即构建失败。WP origin 是登记过的第二入口：lib/wp-env.ts
                  直读 process.env——media 链被岛引用、浏览器 bundle 无
                  process，文件内自带守卫）→
                  session.ts（Bearer → HttpOnly cookie，失败降级游客）→
                  errors.ts（错误分类，从不携带上游正文）。health.ts（进程级
                  熔断器，503 门禁的探活核心）与 contracts.snapshot*.json
                  同住此目录。入站枚举收窄点带 zod `.catch` 安全缺省（后端
                  先发未知枚举值时按字段降级而非拒收载荷）；结构性枚举
                  （role/visibility/type/badges/kind/discussionStatus/
                  commentStatus/locale）刻意保持严格——新增值需要前端同步支持
lib/i18n/         前端自有文案：locale 解析 user.locale → site.language →
                  zh_CN；字典属性访问（支持函数值插值），四语言结构由类型 + 测试锁齐
lib/seo.ts        JSON-LD 纯函数（WebSite / Article / BreadcrumbList）+ robotsTxt()
lib/content.ts    唯一 HTML 净化边界（sanitize-html 白名单；跨域锚点在此补 rel）
```

## 实现分布

分工总则：_*布局外壳（侧栏/顶栏/TabBar/面包屑/页脚/BaseHead）、基础设施
（/api/* 同源代理、middleware 媒体代理与 308 规范化、lib/ 取数加载器与
SEO）、路由与请求器（pages/ → loadPage → HTTP 状态）全归 Astro；页面主体的
动态部分由 React 岛承担_*，shadcn 零件只服务岛。取数一律下沉 `lib/` 加载器
由页面 frontmatter 调用（组件级 `Astro.response.status` 赋值会被静默忽略）；
岛的 props 只传可序列化数据（函数会静默丢失，Astro 侧预格式化为字符串）。

| 路由                                                           | 主体实现                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/posts/` `/resources/` `/pages/`（列表/分类/标签/分页）       | `PostLoop` 岛（筛选面板/排序/多选/排队请求；导航模式由工具栏左槽自决——筛选条在则哨兵追加下一页，标题栏或裸归档则渲染分页器）                                                                                                                                                                           |
| `/`（`home_sections` 首页区块）                                | `PostLoop` 岛（每段 SSR 第 1 页/直达页，`count` 作 `perPage`；分页状态单例 `?section=<id>&page=<n>`，第 1 页裸 `/`，其他区块恒第 1 页；`lib/home-sections` 负责解析；`more` 仍走独立归档）                                                                                                             |
| `/posts/{slug}/` `/resources/{slug}/` `/pages/{slug}/` 详情    | 正文 SSR（净化 HTML + 灯箱 class 注入）+ 交互岛：`LikeButton`、`RatingRow`（resource）、`FavoriteButton`、`CommentSection`（关闭态内置）、`UnlockGate`、`PostDiscussions`；上下篇仅 post；相关文章 SSR 列表；文件下载面板（`/api/content/{id}/downloads`）；可见性门禁占位面板                         |
| `/categories/` `/categories/{slug}/`                           | `CategoryCards` 岛（汇总网格 + 详情页头复用）                                                                                                                                                                                                                                                          |
| `/search/{key}/`（+`page/[n]/`）                               | 顶栏 `SearchBox` 岛提交目标；结果是 `PostLoop` 岛；范围 `?type=`（全部=三类型并集轮转读，见 `lib/search.ts`）                                                                                                                                                                                          |
| `/community/`（板块/首页）                                     | `CommunityFeed` + 社区表单岛                                                                                                                                                                                                                                                                           |
| `/channels/`                                                   | `ChannelFeed` 岛（TG 频道镜像：Astro 取第 1 页并做相册分组与媒体 cloak，岛屿渲染瀑布流卡片墙 + 哨兵自动加载，后续页走同源 `/api/channels` 代理；相册按 `mediaGroupId` 相邻分组、`entities` 样式段解析归 `lib/channels`，行不可变；顶部工具行提供频道筛选 `channelId` 与关键词搜索 `search`，同经代理） |
| `/notifications/`                                              | `NotificationFeed` 岛（头部铃铛的全量列表页：同源代理 + 前端本地已读态，无会话门，恒 noindex）                                                                                                                                                                                                         |
| `/profile/{slug}/` `/profile/me` `/settings` `/reset-password` | `UserCenter` / `SettingsPanel` / `ResetPasswordPanel` 等账号岛；设置面板含删号危险区（AlertDialog 密码确认 + 找回期横幅/撤销，走 `/api/account/deletion` 代理）                                                                                                                                        |
| 会员/积分（无独立路由）                                        | 钱包气泡 `WalletBubble`（桌面含会员按钮，移动端仅积分 chip）+ 会员弹窗 `MembershipModal`（档位定价/兑换/收银台与签到/账本），双壳均挂于 `UserCenter`                                                                                                                                                   |
| 客服（无独立路由）                                             | `SupportChat` 岛（全页唯一实例，无触发器，由 AppShell 对登录用户挂载；桌面/移动均走头像下拉的 `aiya:open-chat` 桥唤起，会员弹窗的咨询链接同桥——Dialog portal 到 body；打开期 20s 轮询，发送乐观插入；登录限定，走同源 `/api/chat/messages` 代理——后端中继站长 Telegram，无未读徽标）                   |
| 旧 `/category/` `/tag/` 形态                                   | 已整树删除（404）——分类统一入口 `/categories/`，标签过滤为列表页 `?tag=` 参数态                                                                                                                                                                                                                        |

### 详情页约定

- 作者简介为可选补充资料；资料路由参数校验失败或上游读取失败时简介留空，正文与评论继续渲染。
- 评论关闭（后端 `commentsOpen=false`）时评论区渲染禁用态而非隐藏；锁文/门禁
  正文为空时评论一并隐藏（WP 语义：锁文评论读取 404）；密码解锁不落
  cookie——解锁响应即解锁后的完整详情，`UnlockGate` 把 HTML 上抛给
  `ArticleBody`、由同一个 `PROSE_CLASS` 正文路径渲染（正文样式与剪贴板/灯箱/
  外链气泡三处绑定一次到位），冷刷新重新上锁。
- 正文模板零件为 HTML-first 标记（`details/alert/dl/span[data-clipboard-slot]/
part-button`），剪贴板零件由正文零件的 effect 绑定复制按钮；正文图片带后端
  注入的 `aiya-lightbox` class。跨域外链走第三处绑定：同一 effect 绑激活事件、
  `ArticleBody` 持气泡状态（气泡渲染在 memo 之外，避免重设 `innerHTML` 抹掉
  已绑监听），气泡内容与 `ui/popover` 同料。
- **详情三壳岛**（`islands/detail/`）：`PostDetail`/`ResourceDetail` 两栏
  （左正文、右侧栏作者卡/附件/相关文章），`PageDetail` 全宽；零件全部拆进
  `detail/` 内的头部、正文、下载、侧栏与评论模块，`parts.tsx` 只转出公共入口；壳负责组装，hydration 边界只在壳上。列表展示拆为卡片、筛选控件与页码组件，`PostLoop` 持有请求与导航状态。SSR 页只做取数 +
  SEO 头，`loadPage` 把 /site 载荷传进取数闭包。
- **列表读取协调**：`lib/feed-loader.ts` 承担单请求串行、最新替换优先、失败操作
  快照与暂停自动追加；`lib/use-feed-loader.ts` 接 React 生命周期。`PostLoop`、
  `ChannelFeed`、`CommunityFeed` 与评论加载共用协调器，具体查询、提交数据与 URL 仍归各岛。
  `lib/community-feed.ts` 验证社区同源投影与请求页，不二次解码展示文本；社区岛
  分开保存最新输入与已提交筛选，防抖暂停追加，成功才推进游标，追加按 ID 去重。
- **社区回复读取**：`lib/community-replies.ts` 为每个主题包装同一协调器，保存
  已提交页与失败页，首读失败不标成已加载；追加按 ID 去重，以函数更新保留
  并发的本地回复写入 / 删除。`CommunityFeed` 持有主题级读取器、展开态与草稿，
  收起不销毁缓存，卸载取消迟到提交。
- **社区 / 频道媒体**：共享 `islands/MediaGallery.tsx` 的原生按钮、隐藏媒体
  揭示门与位置命名；几何只读 `lib/channels` 的配方，调用岛仍持有完整相册与
  灯箱状态。三图首格的跨行落在按钮网格项，单图保持原比例。
- **通知与积分读取**：`lib/notifications` 验证同源响应但保留已解码文本，
  `lib/credit-entries` 验证账本页与游标；通知列表 / 气泡及账本追加复用
  `use-feed-loader`，各岛仅在成功提交时推进页码，按后端 ID 去重。
  通知气泡的后台预读与主动打开共用串行读取，关闭取消迟到提交；只有主动
  展示成功才写已读水位，水位只能前进。`FeedRow` 的 full 模式用于完整列表。
  钱包气泡自身用序号丢弃旧信息读取，签到同步防重，成功余额不被旧读取覆盖。
- **列表条件与区块语义**：`PostLoop` 在折叠面板外投影具名可移除条件，仍由
  同一读取协调器提交；标签名由现有词表解析，未知 slug 按普通文本回退。
  自带区块标题时向 `FeedCard` 传三级标题，并给「查看全部」与 `LoopPager`
  传区块名称；标题与 `more` 同在时，仅标题文字链接归档，不单列「查看全部」，`LoopPager`
  以 compact 模式占据标题栏右侧，只提供上一页 / 下一页，不再渲染底部分页。
  无区块标题的列表保留二级内容标题。
- **恒 hero 头部**：后端 PostPresenter 的 featured 解析链保证该字段恒有值
  （文章特色图 → 站点兜底封面，同走裁剪管线）。ArticleHeader 单一 hero 结构
  （行 1 作者/日期/计数、行 2 标题+徽章+操作栏）；喜欢/收藏/评分均为实底
  shadcn Button，写请求带旋转器，成败走 sonner toast。

### 评论域

- 评论体为受限 HTML：后端 kses 白名单写入+读取双跑；前端
  `sanitizeCommentHtml` 纵深复核（图片仅放行 /media/ 源与表情）。共享
  tiptap 编辑器 `RichEditor` 复用进评论作曲器，登录用户可传图（走
  `/api/uploads/image`）。
- 列表按 /site 设置渲染：`threadComments/threadCommentsDepth` 建树折叠、
  `commentOrder` 逐层反转、`commentsPerPage` 分页、`defaultCommentsPage`
  决定取数窗口方向（后端列表 `order=asc|desc`，desc 时第 1 页=最新窗口）。
- 门禁设置驱动：`commentRegistration` 投影进 /site.comments——true=结构性
  登录墙；false=游客按 WP 原生身份经同一 `wp_new_comment` 管线发评（审核/
  防洪/去重全生效）；评论 POST 代理对无会话请求放行，由后端按设置裁决。

## UI 基建

- **壳 = ClientRouter + 近 vanilla**：布局交互不值得水合。侧栏折叠、路由
  进度条走委托式原生脚本（document 级监听，换页存活）；色模式的预涂装、
  系统/断点监听与三态解析归 `lib/color-mode` + AppShell 单例；**岛屿化的
  壳件 = UserCenter**（`client:load`，双壳各挂一实例，须做可见性去重）与
  `BackToTop` / `ColorModeToggle`（桌面单实例，三态循环，Tooltip 承载命名）；
  提交走同源代理 `/api/auth/*`，错误只出前端文案，成功 reload 让 SSR 壳接
  新会话。通知未读点是契约约定的前端本地 last-seen（localStorage）。
- **shadcn/ui 零件**：已装 alert-dialog/badge/button/card/checkbox/dialog/
  dropdown-menu/empty/field/input-group/input/label/pagination/popover/
  radio-group/select/separator/sonner/switch/tabs/textarea/tooltip
  （slider 零消费方已删，需要时 `npx shadcn@latest add` 回装）。
  约定：零件只允许 islands/ 导入（唯一破例 = AppShell 挂载的
  `<Toaster />`，ui/sonner——吐司是全局单例，壳层挂载、`client:only`
  渲染）；sonner 主题读壳的
  `html.dark`；以后加件
  `npx shadcn@latest add <name> --yes`。
- **@shadcn/react**：headless 原语运行时（Message Scroller 等 chat 原语的
  底座，peer React ≥19），已装、当前零消费方。后续迭代引入带行为的交互
  原语时经它取 headless 行为、ui/ 零件出样式包装（radix-ui 与它是同位的
  两个运行时）；消费面与 radix-ui 相同——ui/ 与 islands/，壳层不导入。
- **模态正文边界**：`ui/dialog` 提供有高度上限的外壳、固定标题 / 关闭区和
  `DialogBody` 滚动区。表单 / 方案消费者只把正文放入 Body；客服保持自己的
  消息滚动区与发送区。外层用 overflow:clip 阻止焦点自动滚动外壳，保持关闭
  入口可达；关闭命名由调用方传当前 locale 的 `shell.close`。
- **装/卸依赖后必须重启 dev**（Vite 依赖预打包换 hash，不重启岛水合会静默
  504）。重启后仍失效（岛水合静默死亡、`/node_modules/.vite/deps/*` 全
  404）时，删 `node_modules/.vite` 再重启——预打包缓存与模块图不一致是排障
  盲区。
- **图标**：`layout/Icon.astro` 按 lucide-static 命名空间查表（`lib/icons.ts`，
  kebab/camel/Pascal 名均可，未知名回退 chevron），服务端渲染零 JS；React
  岛内才用 lucide-react。
- **动画**：`tw-animate-css`；动效令牌 `--duration-fast/base/slow` +
  `--ease-standard`，`prefers-reduced-motion` 全局豁免（tokens.css）。
- **品牌派生**：`lib/theme.ts` 只接受六位不透明 RGB，保留装饰用 `--brand`，
  按 DESIGN 的表面清单为明 / 暗分别派生功能色、实底前景与不透明悬停色。
  AppShell 的双 `:root` 规则覆盖静态默认令牌，`.dark` 规则随既有模式控制器
  切换；`tests/theme.test.ts` 独立验证对比度及清单 / 默认值同步。
- **空态/错误卡片**：`PageState.astro`（shadcn Empty 卡片样式），占位图来自
  后台 `defaults.emptyImage`；500 与 503 门禁是刻意零依赖的内联独立页。

## 约定

- **认证**：令牌只在 HttpOnly cookie；认证/用户/评论写操作走同源代理
  （`/api/*`）。**代理错误契约**：所有失败响应为 `{ok:false, code?}`
  （code = 契约信封机器码 `aiya_*`，login/register 另带前端文案 message）。评论读取保留
  当前会话以通过文章可见性门禁；审核范围由后端固定为已审核评论。
- **错误文案**：`apiErrorCopy(error, locale)`（`lib/feedback`）为全站唯一
  出口；后端 message 永不透出。错误码字典在 `lib/i18n/dictionaries/*`，新增
  后端错误码时四个字典同步补齐（`tests/i18n.test.ts` 执法）。
- **SEO**：后端不可达时整站失败闭锁（robots 全禁、sitemap 返回 503 空 XML 且不缓存、门禁页
  noindex）；筛选/搜索态 noindex，分类归档可索引。标签无独立归档路由——
  标签云页取消的拍板把标签过滤落在列表页 `?tag=` 参数态（同为筛选态
  noindex），`refHref(term)` 按标记的 taxonomy 分流：category →
  `/categories/{slug}/`、tag 词汇 → `/posts/?tag={slug}`；
  canonical 由 href 构造器生成；结构化数据经 `lib/seo.ts`。
- **Sitemap**：`/sitemap.xml` 是索引，按每页 100 条内容列出 `/sitemaps/{posts|resources|pages}-{page}.xml`，另含 `/sitemaps/archives.xml`（固定入口、三类分类并集、社区板块）。作者主页随所属内容子文件收录并在文件内去重；仅收录可服务的作者别名。索引只读取三类总数，内容子文件只读取一页；所有查询匿名且无访客筛选。成功 XML 在进程内缓存 300 秒，命中时携 Age 保留剩余客户端缓存时长（最多 64 份，同键并发合并、最多 8 个冷加载），响应不携带会话；失败不缓存、不返回部分清单，也不以过期成功内容兜底；探活不可用时绕过 XML 缓存返回 503。索引/子文件均遵守 50000 项、50 MB 的协议上限，超限返回 503。分页为短时缓存下的实时列表，发布/删除期间可暂有跨页重复或遗漏，下次过期重建自然收敛。
- **保留 slug**：首段 `page`、`me`（`/profile/me/`，显式 404）、`board` 为
  路由保留字——内容 slug 撞上时永远落到兜底重定向而非内容。
- **`/site` 携带 shell 配置**（源自后端 Frontend 设置页）：`favicon` 接管
  站点图标、`registrationOpen` 控制注册入口显隐、`defaults.colorMode` 供
  BaseHead 预涂装解析明暗、`banner` 为首页限定装饰、`footer` 备案字段由
  Footer 渲染。菜单图标（`MenuItem.icon`，Lucide 名）设置值优先、URL 形状
  回退；secondary 组即页脚菜单。
- **部署前提（`AIYA_CLIENT_IP_HEADER`）**：访客地址只接受两类可信来源——边缘
  **覆盖写入**的头（如 `proxy_set_header X-Real-IP $remote_addr`，客户端自带的
  同名头被替换而非追加），或直连时的 socket 地址。`X-Forwarded-For` 不作为身份
  来源：node 适配器在 Host 匹配 `security.allowedDomains` 时取它的**第一段**
  当 `clientAddress`，而 `$proxy_add_x_forwarded_for` 是追加语义，第一段恰好是
  客户端自己写的值；`lib/visitor-ip.ts` 因此拒绝「与 XFF 第一段相同」的解析
  结果并返回空，后端随即退回代理地址（安全，但限流退化为单桶）。部署须同时
  满足三条：边缘写 `X-Real-IP`、`AIYA_CLIENT_IP_HEADER=X-Real-IP`、node 端口
  不对公网直连——三条缺一条，访客身份就回到不可信或退化状态。

## 实现契约

1. **Server Islands 承载 viewer 相关低时效片**（`server:defer`，Astro 7 稳定
   特性）：评论数/点赞数/登录态头像菜单等可用 `.astro` 服务岛（零 React）。
   当前全页 SSR 时这些组件直接内联渲染；未来某路由开 prerender 时，同一
   组件加 `server:defer` 即变成请求时插槽，组件代码不变。
2. **路由形状纪律**：分页与分类必须路径化，搜索与账号域保持
   SSR——query 参数会被静态文件吞掉，严禁把筛选放 query。（prerender
   路由缓存的迭代计划见 HISTORY 2026-11-11 批次行。）
3. **浏览器只接触 Astro 域名**（单源架构）：
   - 计数端点（like/view/rating）走 `/api` 代理，浏览器不直连 WP。
   - **aria2 推送例外（唯一不经 /api 的 fetch）**：下载面板的 RPC 推送
     直连访客本机的 aria2（`http://localhost:6800/jsonrpc`，用户需开
     `--rpc-allow-origin-all`）——推送目标是用户自己的机器，代理不了，
     也无需代理。
   - **反代桥**：wp-config 定义 `AIYA_PROXY_SECRET` 常量后，aiya-core
     `TrustedProxy` 模块在请求携带匹配 `X-Aiya-Proxy-Secret` 头时把
     `X-Forwarded-For` 首段采信为访客 IP（限流/计数哈希/评论 IP 三处共用；
     秘钥不匹配或未配置回落 REMOTE_ADDR）。前端全部 `/api` 代理经
     `lib/visitor-ip.ts` 解析访客地址并恒携秘钥头 + XFF。
   - **媒体隐身（/media/ 前缀）**：`lib/media.ts` 的 `rewriteMediaUrl`/
     `rewriteSrcset` 只把 WP origin 的 `/wp-content/` URL 改写为
     `/media/...`（permalinks、gravatar、第三方外链原样放行）；正文 HTML 的
     改写挂在 `lib/content.ts` 的 sanitize-html `transformTags` 钩子里。服务
     端 `lib/media-proxy.ts`（由 **middleware 调用**而非路由——路由会在无尾
     斜杠文件型路径上先 404）流式透传：支持 Range、透传
     Content-Type/ETag/Last-Modified、`Cache-Control: public, max-age=604800`；
     白名单强制 `wp-content/` 前缀，**`wp-json` 永不可达**，拒绝穿越与百分号
     编码。每条进入浏览器的数据路径都在 `/api/*` 代理层完成 cloak，岛屿端
     保留的改写调用只是幂等纵深防御。Astro Image 暂不接入：正文图无法组件
     化、`/_image?href=` 泄漏 WP 地址、后端封面已是优化 webp——因此 astro
     check / 编辑器对裸 `<img>` 的「Use the Image component」提示属预期，
     不处理（hints 不计入 check 结果）。
   - **URL 改写面**：DTO `Image.url`、正文 HTML 的 img src、评论头像——消费
     点统一过 `rewriteMediaUrl`（og:image 由 BaseHead 把 `/media/` 路径拼回
     本域绝对地址）；FileServe 下载直链、爱发电/易支付跳转不属于隐藏范围
     （本就是第三方域）。
4. **零路由消费面（引用标记词汇表）**：后端任何输出不携带前台路径——路由
   模板 100% 前台自建。消费基础设施在 `lib/content.ts`：`refHref` 按六种
   `data-aiya-ref` 句柄解析路由（post→`/{posts|pages|resources}/{slug}/`、
   comment→父文路由 `#comment-{id}` 深链、user→`/profile/{nicename}/`、
   term→`/categories/{slug}/`（标记带 taxonomy：tag 词汇分流到
   `/posts/?tag={slug}` 过滤态）、search→`/search/{q}/`、thread→
   `/community/board/{board}/`），经共享 `anchorTransform` 挂在三个 sanitize
   边界（`safeContent`/`sanitizeDiscussionHtml`/`sanitizeCommentHtml`）——
   解析成功补 href、传输用 data 属性即剥（前台 HTML 洁净），句柄不可用降级
   为无 href 惰性文本。正文内提及蓝链与 `[ref]` 零件标记同走此通道；作者手写的**外链**不是路由
   形状而是内容，故不由标记承载——保留真实 href，仅在同一 `anchorTransform`
   边界补 `rel="nofollow noopener noreferrer"`（`safeContent` 的白名单是唯一
   放行 `rel` 的一支；跨域判定与离站气泡归 `lib/links.ts` 与正文 effect，后端
   不参与）；详情
   JSON-LD 的路由也由 `postRoute(type, slug)` 自建（seo.ts，面包屑仅
   label+position）。
5. **通知标题是通知 HTML**：`/notifications` 的 `title` 携带后端产出的软
   引用锚（零路由），前台经 `sanitizeNotificationHtml`（只放行 a+href/title
   的最小面）消费——解析成路由链接、剥传输属性；不可解析行天然退化为纯文
   本。`body` 保持纯文本摘录。渲染点唯一：`NotificationPopover` 的
   `FeedRow`（头版气泡与 `/notifications/` 页共用）。
