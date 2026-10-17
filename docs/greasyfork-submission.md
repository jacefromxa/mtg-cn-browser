# Greasy Fork 提交文档 — 万智牌中文悬浮翻译助手

> 发布站点：https://greasyfork.org/zh-CN
> 提交前请在 Greasy Fork 页面选择「用户脚本 → 提交用户脚本」。

---

## 一、基础信息（对应脚本元数据头）

| 字段 | 值 |
|------|-----|
| **名称 (Name)** | `万智牌中文悬浮翻译助手` |
| **命名空间 (Namespace)** | `https://play.manabrew.app/` |
| **简介 (Description / Synopsis)** | 在 Manabrew、MTGGoldfish、MTGDecks.net、Scryfall、EDHREC、Moxfield、MTGTop8、CubeCobra 悬停 MTG 卡牌时显示简体中文翻译浮窗——卡名、类别、规则文本、风味文字、费用、攻防（含 MTG 符号图标）。 |
| **版本 (Version)** | `1.6.1` |
| **作者 (Author)** | `jacefromxa` |
| **许可 (License)** | `GPL-3.0` |
| **适用站点 (Match)** | `https://play.manabrew.app/*`、`https://www.mtggoldfish.com/*`、`https://mtggoldfish.com/*`、`https://www.mtgdecks.net/*`、`https://mtgdecks.net/*`、`https://scryfall.com/*`、`https://edhrec.com/*`、`https://moxfield.com/*`、`https://www.mtgtop8.com/*`、`https://mtgtop8.com/*`、`https://cubecobra.com/*` |
| **主页 (Homepage)** | `https://github.com/jacefromxa/mtg-cn-browser` |
| **安装地址 (Download URL)** | `https://raw.githubusercontent.com/jacefromxa/mtg-cn-browser/main/mtg-cn-browser.user.js` |
| **更新地址 (Update URL)** | 同上（GitHub Raw 托管，Tampermonkey 可自动检查更新） |

> 以上字段在脚本 `// ==UserScript==` 元数据头中已写好，上传脚本文件时 Greasy Fork 会自动读取。
> **命名空间与脚本名一起构成唯一标识，如后续改版务必保持 namespace 不变，否则会变成全新脚本。**

---

## 二、详细介绍（可粘贴到 Greasy Fork 的「附加信息 / Additional information」）

以下为 Markdown 版；Greasy Fork 附加信息支持 HTML，需要时把小节标题改 `<h2>`、列表改 `<ul><li>` 即可。

### 这是什么

一个为开源万智牌（MTG）在线客户端 [Manabrew](https://play.manabrew.app/)、卡价/牌组站 [MTGGoldfish](https://www.mtggoldfish.com/) 与 [MTGDecks.net](https://mtgdecks.net/)、卡查 [Scryfall](https://scryfall.com/)、指挥官统计 [EDHREC](https://edhrec.com/)、牌组构建 [Moxfield](https://moxfield.com/) 与赛事牌组库 [MTGTop8](https://www.mtgtop8.com/) 与 [CubeCobra](https://cubecobra.com/) 开发的用户脚本。悬停任意卡牌（卡名链接或卡图），自动在旁边显示**简体中文翻译浮窗**——中文卡名、英文原名、类别行、规则文本、风味文字、法术力费用与攻防，正文与风味文字中的 MTG 符号（`{W}`、`{T}`、`{2/W}` 等）以彩色图标渲染，观感接近真实卡牌。

### 功能特性

- **覆盖全部卡牌区域**：Manabrew 战场（预览大图）、手牌、堆叠、牌组选择目录、牌组编辑器，双面牌自动显示当前面的翻译；MTGGoldfish / MTGDecks.net / Scryfall / EDHREC / Moxfield / MTGTop8 的牌组页 / 价格页 / 卡查页 / 统计页等悬停卡名或卡图即可。
- **本地数据库优先**：内置约 37,200 张卡牌的简中数据（36,500+ 含完整规则文本，18,500+ 含风味文字），首次加载后存入浏览器缓存；风味文字按印刷版本内置（各印刷版本风味不同的重印牌存印刷级表，按系列码 + 编号精确取用），多数卡牌无需再查 API。
- **智能 API 回退**：少数未翻译卡牌自动查询 [mtgch.com 中文卡查](https://mtgch.com/api/v1/docs)。能拿到卡牌身份（系列码 + 编号）的路径——Manabrew 手牌/堆叠/封面/预览、MTGGoldfish 的 `data-card-id` + `/price/` href、MTGDecks 的卡图 URL、Scryfall 卡页 URL `/card/{set}/{num}/`、MTGTop8 的 `AffCard(V)` 参数——走**精确端点**单次请求，不会因同名卡模糊匹配而显示错牌；每张牌结果长期缓存，只请求一次。
- **本地卡缺失字段自动补齐**：本地数据缺规则文本 / 风味文字 / 费用 / 攻防时，后台按系列码和编号向 API 补齐，已有的本地翻译不被覆盖；精确缓存按印刷版本区分。- **完全可定制的样式**：底色、边框、每个文字区块（卡名 / 英文卡名 / 类别行 / 规则文本 / 风味文字 / 攻防 / 来源脚注）各自的颜色与字号（上限 30px），实时预览。
- **面板跟随 / 固定**：脚本菜单唯一开关切换，固定模式可拖动，且永不自动隐藏——鼠标移开后保持上次悬停的卡牌翻译，直到下一个悬停动作刷新内容。
- **站点自带弹层不重叠**：MTGGoldfish / Moxfield 有原生卡图悬停弹层（分别为 popover 与右侧预览面板），翻译浮窗会锚定该卡图并摆放在其**右侧**（空间不足换左侧/上下，自动换边），绝不遮挡卡图；MTGDecks.net 上浮窗默认显示在卡牌左侧，避开价格弹层。
- **纯卡图同样支持悬停**：MTGGoldfish 只显示卡图而无卡名文本的地方（牌组 Visual 视图、文章卡图瓦片等）、Scryfall / EDHREC / Moxfield 的卡图，悬停即可显示中文翻译（从 `alt` 取卡名，自动剥离 `[SET]`、`(Set #Num)` 等注解）。
- **严格 CSP 站点也能用**：跨站请求优先走 `GM_xmlhttpRequest`（无则回退 `fetch`），不受站点 Content-Security-Policy（如 Scryfall 的严格 `connect-src`）限制，Scryfall 等站点同样能加载本地库与 API 回退。

### 使用方法

1. 安装 Tampermonkey（Chrome/Edge/Firefox）或 Violentmonkey。
2. 点击安装本脚本。
3. 打开 [https://play.manabrew.app/](https://play.manabrew.app/) 悬停战场/手牌/堆叠卡牌，或访问 [https://www.mtggoldfish.com/](https://www.mtggoldfish.com/) / [https://mtgdecks.net/](https://mtgdecks.net/) 悬停任意卡名 / 卡图，即可看到中文浮窗。

无需任何配置。悬停浮窗右下角会标注数据来源（📦 本地 / 🌐 mtgch）。

### 样式设置

Tampermonkey / Violentmonkey 菜单 → **⚙ 样式设置**：

- 底色 / 边框：各自颜色 + 透明度滑块
- 风味文字有独立的颜色和字号设置，默认与规则文本相同并以斜体显示
- 七个可调文字区块（卡名含同行的费用、英文卡名、类别行、规则文本、风味文字、攻防、来源脚注）：各自颜色 + 字号（8–30px）
- 弹窗顶部实时预览，与浮窗共用同一组样式变量，改动即时生效

面板「跟随 / 固定」由脚本菜单里的唯一开关**固定浮窗**控制。

### 数据来源与隐私

- 本地数据库由社区翻译项目 [magic-cards-zhs](https://github.com/HeliumOctahelide/magic-cards-zhs)、[MTGJSON](https://mtgjson.com/) 与 Scryfall token 数据构建，与 mtgch.com 同源，中文准确度高。
- 运行时仅在本地库未命中或需要补充印刷版本风味文字时访问 mtgch.com API，结果按卡名或系列码 + 编号缓存。
- **脚本不收集任何个人信息**；设置、缓存均只保存在你的浏览器本地。

### 兼容性

- 支持 Tampermonkey / Violentmonkey。
- 需要浏览器支持 `DecompressionStream`（Chrome 80+ / Edge 80+ / Firefox 113+ / Safari 16.4+），不支持时自动降级，功能不受影响。
- 仅在 `https://play.manabrew.app/*`、`https://www.mtggoldfish.com/*`、`https://mtgdecks.net/*`、`https://scryfall.com/*`、`https://edhrec.com/*`、`https://moxfield.com/*`、`https://www.mtgtop8.com/*`、`https://cubecobra.com/*`（含无 www 域名）下生效。

### 常见问题

- **浮窗不显示？** 确认脚本已在 Tampermonkey 中启用、页面为上述八个站点之一；按 F12 查看控制台 `[mtg-cn]` 日志定位原因。
- **想关掉调试日志？** 控制台执行 `localStorage['mtg-cn-browser-diag']='0'`，或设置 `window.__MTG_CN_BROWSER_DIAG=false`。
- **某张牌翻译缺失？** 属于本地库未收录的稀有卡，脚本会自动回退 API；若 API 也没有则显示英文原名（翻译暂缺）。

### 更新日志

- **v1.6.1** — 修复部分卡牌悬停显示英文原名：本地库构建时静默丢弃了上游含非法双重转义的行（`\\"`），导致 128 张牌回退成英文名、近半风味译文丢失。构建期修复转义并重建数据库后，英文名条目 128 → 58，风味文字覆盖大幅提升；运行时也不再让"无中文名"的本地条目压过 API，允许后台用 API 译名替换英文回退名；`card-names` 端点降级为可选（其现已 404，译名改由 `result` 端点提供）；新增名称回退单元测试。
- **v1.6.0** — 把社区简中**风味文字**并入本地库（数据源刷新至 `data-2026-10-11` / MTGJSON `2026-10-16`）。风味随印刷版本变化，故印刷版本一致的卡牌并入卡名级（10,700+ 张），各版本风味不同的重印牌建印刷级表（3,500+ 印刷，按系列码 + 编号精确取用），多数悬停不再请求 API 补风味；新增印刷级风味纯逻辑单元测试。
- **v1.5.2** — 修复 Scryfall 搜索卡图与 MTGGoldfish 纯卡图无法取得系列码/编号的问题；从外层卡牌链接或 `data-card-url` 恢复印刷身份，支持带字母收藏编号。
- **v1.5.3** — 修复 mtgch/API 文本中的字面量 `\n` 在浮窗中直接显示的问题；规则文字与风味文字统一转换为真实换行，并兼容旧缓存。
- **v1.5.1** — 样式设置窗口新增风味文字颜色和字号；设置预览与浮窗使用相同的独立风味样式变量。
- **v1.5.0** — 接入 mtgch 中文风味名 / 风味文字；本地卡按系列码 + 编号后台补齐；精确 API 缓存按印刷版本区分，避免同名重印牌串入错误风味文字；浮窗在规则文本下方以斜体显示风味文字。
- **v1.4.1** — 修复两个问题：① **Scryfall 浮窗全透明**——其 CSP（style-src 无 unsafe-inline）拦截了普通 `<style>` 元素，导致 CSS 变量未定义、面板背景失效；改优先用 `GM_addStyle`（绕过页面 CSP）注入样式，并用 CSSOM 内联核心颜色兜底（实测面板恢复深色背景/浅色文字/边框）。② **EDHREC 文章卡名只能部分触发**——部分文章（如 Y'shtola 报道）的卡名链接是 `/commanders/{slug}` 而非 `/cards/{slug}`；改为匹配 `.edhrecp__link` 包装器内的任意相对路径卡名链接（含 commander），并支持悬停包装器本身；排除包装器内的外链价格锚点。实测 commander 链接与三种文章卡名形态全部触发。
- **v1.4.0** — 勘误与补全：① Moxfield 浮窗改为**跟随鼠标**（优先鼠标右侧、空间不足换左侧，修复了鼠标锚点缺 right/bottom 导致定位 NaN 的问题）；② 定位规范统一为**先右后左**，MTGDecks 同样遵从（不再靠左）；③ EDHREC **文章内嵌卡名**支持（`Card_name__*` 卡块与 `fake-link` 移动端副本）；④ 移除 Moxfield 原生预览面板锚定。
- **v1.3.0** — 新增 **CubeCobra**（cubecobra.com）支持：牌组/列表卡名行（`.list-group-card`）、卡图（`assets.cubecobra.com/cardimages`，alt 取卡名）、搜索页卡图；锚定其原生悬停弹层（`#autocardPopup`）摆放在卡图右侧（空间不足换左侧/上下），绝不遮挡卡图。
- **v1.2.0** — 脚本更名 **万智牌中文悬浮翻译助手**（旧名「Manabrew 简体中文卡牌浮窗」）；控制台日志前缀改为 `[mtg-cn]`；更新简介中的支持站点清单（Manabrew / MTGGoldfish / MTGDecks.net / Scryfall / EDHREC / Moxfield / MTGTop8）。注意：更名后 Greasy Fork / 油猴按「名称+命名空间」识别脚本，旧安装不会自动更新，需重新安装（或删除旧脚本后装新版）。

- **v1.1.0** — 新增 **Scryfall、EDHREC、Moxfield、MTGTop8** 四个站点支持（卡名悬停 + 卡图悬停）：Scryfall 卡页大图/标题/列表链接（卡页 URL 直接提供系列码+编号）、EDHREC 卡名链接/卡图、Moxfield 牌组列表卡名/卡图（锚定其原生悬停预览面板）、MTGTop8 牌组行（从 `AffCard(V)` 参数解析系列码+编号，兼容 classic/visual 两种牌表变体）。浮窗默认显示在卡图**右侧**、空间不足换左侧；跨站请求改走 `GM_xmlhttpRequest`（无则回退 `fetch`），突破 Scryfall 等严格 CSP 站点的 `connect-src` 限制。
- **v1.0.2** — 修复 MTGGoldfish **纯卡图悬停只显示英文名 + 系列码**的问题：价格页等处的卡图 `alt` 带 `[FDN]` 这类系列码后缀（如 `alt="Spectral Sailor [FDN]"`），查询前新增 `cleanCardName` 清洗注解（方括号一律剥离，仅剥离末尾的 `(F)/(FOIL)/(数字)` 标记，带括号的真卡名如「B.F.M. (Big Furry Monster)」不受影响），本地库命中后正常显示中文翻译。
- **v1.0.1** — MTGGoldfish 两项改进：① 浮窗默认摆放在站点卡图弹层的**右侧**（右→左→下→上换边，空间不足才换方向）；② 支持**纯卡图**悬停——只显示卡图没有卡名文本的地方（牌组 Visual 视图、文章卡图瓦片等）也能显示中文翻译（从 `alt` 取卡名，UUID 图源不含系列码时按名查询）。
- **v1.0.0** — 新增 **MTGGoldfish**（mtggoldfish.com）与 **MTGDecks.net**（mtgdecks.net）支持：悬停卡名链接 / 卡图即可显示同一套中文浮窗。从链接属性解析系列码 + 编号（MTGGoldfish：`data-card-id` + `/price/` href；MTGDecks：卡图 URL），未命中本地库时直接走 mtgch 精确端点；MTGGoldfish 上浮窗锚定站点自带的卡图弹层并摆放在其旁边（左→右→下→上换边，绝不遮挡卡图），MTGDecks 上默认在卡牌左侧；MTGGoldfish Turbo 页面切换后浮窗自动重建。
- **v0.9.4** — 修复牌组列表 / 选择页在**空白处悬停误显示首张卡牌**的问题：此前鼠标悬停在卡牌间隙、列表空白区时，会把页面内第一张卡牌封面（如「希望之光尼科」）误判为悬停目标而常驻显示，且悬停实际卡牌反而无法显示。现在空白处不再触发浮窗，只有悬停在真实卡牌 / 卡图 / 预览大图上才显示。
- **v0.9.3** — 修复「固定浮窗」会自动消失的问题：固定模式下浮窗不再被移开鼠标 / 预览卸载 / 后台轮询自动隐藏，可一直固定在屏幕上（内容仍随悬停切换）。
- **v0.9.2** — 身份感知精确查询：能拿到系列码+编号的路径（手牌/堆叠/封面/预览）改走 mtgch 精确端点 `/api/v1/card/{SET}/{CN}`，单次请求、零错牌风险；带后缀编号等 404 场景自动回退模糊搜索。
- **v0.9.1** — 修复本地卡缺失费用/攻防后台补齐；修复 reanimate 等牌因 `/result` 模糊分页取错卡的问题。
- **v0.9.0** — 完整样式设置（底色/边框 + 六个文字区块颜色字号，上限 30px）；修复「固定浮窗」开关重复出现的问题；本地卡费用/攻防自动补齐。
- **v0.8.x** — 牌组编辑器预览浮窗（live preview observer）；双面牌支持。
- **v0.7.0** — 牌组选择目录悬停封面卡 / 主将。
- **v0.6.0** — 手牌与堆叠浮窗（React fiber 内省）；全卡双语显示。
- **v0.5.0** — 法术卡布局：费用右上角与卡名同行、攻防 `*/*` 文本、正文彩色 mana 图标、token 攻防数据。
- **v0.3.0** — 手牌与堆叠区浮窗。

---

## 三、提交检查清单

- [ ] 已在 Greasy Fork 登录账号
- [ ] 名称 / 命名空间 / 版本 / 许可与脚本元数据一致
- [ ] 简介（Description）已填写，控制在 200 字内（Greasy Fork 简介区建议简短）
- [ ] 详细说明已粘贴到「附加信息」栏
- [ ] 主页填 GitHub 仓库地址
- [ ] 上传 `mtg-cn-browser.user.js`（或填 GitHub Raw 安装地址，建议勾选「让 Greasy Fork 自动更新脚本」——脚本内已有 `@updateURL` / `@downloadURL` 指向 GitHub Raw，发布后每次 commit 推送即可让 Tampermonkey 自动拉新版）
- [ ] 提交后到脚本页把语言设为简体中文，方便中文用户检索
