# Sonora

[Sonora](https://voice.lunapaper.app/) 是一个以一对一 Live 为主的匿名语音社区。你可以找人实时聊天，也可以在等人时听帖、用语音回复。界面支持 13 种语言。

## 本地运行

安装 Node.js 和 npm 后，在终端运行以下命令。

```sh
git clone https://github.com/Junn0916/voiceConnect.git
cd voiceConnect
npm ci
npm start
```

打开 [本机网站](http://127.0.0.1:49866/) 即可体验。默认连接已配置的 Supabase 项目，公开发帖会写入云端。测试云端 Live 请用两个浏览器用户档案，或一个普通窗口和一个无痕窗口。浏览、公开发帖和原声 Live 无需提供 OpenAI 密钥。

## 发布网站

日常开发使用 `main`。确认版本后，把经过检查的提交合入 [`release`](https://github.com/Junn0916/voiceConnect/tree/release)。只有更新这个分支才会触发 [自动部署](https://github.com/Junn0916/voiceConnect/actions/workflows/deploy.yml)。

GitHub Actions 运行 `npm test` 重新生成并检查首页，通过后将 `index.html` 和 `deploy/_headers` 发布到 Cloudflare 的 `voice-connect`，再核对[线上页面](https://voice.lunapaper.app/)与构建产物。Cloudflare 提供静态网页，浏览器直接连接 Supabase。本机的调试服务不随网页部署。数据库迁移与网页发布分开管理。

GitHub 的 `production` 环境只允许 `release` 分支部署。该环境的 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN` 只在发布步骤中使用。域名绑定由 Cloudflare 管理。回退版本时，在 `release` 上提交恢复改动，避免重新运行旧提交的部署。

## 浏览与发帖

- 首页优先展示正在等人的 Live 邀请，用板块名和装饰波形补足空位。点击空白处或粒子球进入全站 Live 大厅。
- 在 Live 旁选择「帖子」即可浏览语音讨论。点击粒子周围的板块名可筛选帖子，再点 Live 可进入该板块的大厅。列表只列出真实帖子，空板块可以发起第一条讨论。点赞数来自实际投票。
- 默认搜索所有板块，进入板块后只搜当前板块。可搜帖子标题、板块名、已收录作品的译名和别名。用户录音不会自动转写。帖子与 Live 在同一标签页内共用搜索词。切换 Live 板块时保留搜索词，回首页、在帖子页切板块或刷新时清空。
- 按 / 聚焦搜索，方向键选结果，回车进入原帖。返回后保留查询和列表位置。找不到时可将搜索词带入发帖页作为标题，仍需按原流程准备录音并确认发布。
- 进入语音帖可以听主帖、连续听回复、投票、翻译自己的录音、折叠讨论和逐层回复。返回时保留当前板块。从板块发帖会预填板块名，也可以自行输入。
- 导入单段录音最长 90 秒、最大 20 MB。浏览器录音最长 60 秒，需用户授权。浏览器要求安全上下文时，请使用上方的本机地址。

## 语言与音频

默认使用浏览器偏好列表中第一个支持的语言，无匹配时使用英语。点左上角地球图标可打开双列语言菜单，同时查看语言原名和当前语言里的名称。手动选择保存在当前浏览器，选择「自动」恢复跟随。支持中文、英语、日语、韩语、西班牙语、葡萄牙语、法语、德语、意大利语、俄语、印地语、印度尼西亚语和越南语。范围参照 [OpenAI 实时翻译目标语言](https://developers.openai.com/cookbook/examples/voice_solutions/realtime_translation_guide#supported-languages)。

切换语言时，用户的标题和声音保持原样，界面、板块和 Live 题名随之切换。正式版从 Supabase 读取非预置帖子，保留旧数据但不加载原有 93 条示例。网页不再包含合成音频、示例对白和译文。

## Supabase 与匿名身份

- 产品显示名是 Sonora，GitHub 仓库与 Supabase 项目名保留为 `voiceConnect`。`src/supabase.json` 只含项目 URL 和可发布密钥。浏览器端不能放管理密钥。复制项目独立部署时，应替换此配置并修改 `src/voice.js` 中的网站域名。
- 在 Supabase 开启匿名登录，关闭 Realtime 的公共频道访问。按顺序应用 `supabase/migrations` 下的迁移。它们配置论坛、私有音频桶、投票、实时更新、匹配、频道权限和过期清理。用已关联的项目开发时，先对照远端迁移记录，避免重复应用。查询过滤 seed 标记，无需删除历史数据。
- 浏览无需登录。第一次发帖、投票、创建或加入邀请时，浏览器建立匿名会话。清除浏览器数据或换设备后，用户无法恢复原身份。帖子、标题和已发布语音对访客开放。作者映射与个人票选用行级安全策略限制为本人读取，站点管理方有后台权限。声音内容本身也可能暴露身份。
- 只有点击公开发布后才重新编码并上传。语音转成 24 kHz 单声道、48 kbps MP3，按需申请 90 秒有效的播放链接。站内限制为每条最多 560,000 字节，每个匿名身份每小时最多 20 次上传，桶内达到 1,500 个文件时暂停新上传。容量门槛包括未完成的上传。它们是站内保护措施，仍需留意免费套餐的流量和连接数。
- 前端依赖通过锁文件固定版本。构建时独立嵌入 [Supabase JS](https://github.com/supabase/supabase-js) 和 [lamejs](https://www.npmjs.com/package/@breezystack/lamejs) 的浏览器版本。MP3 编码基于 [LAME](https://lame.sourceforge.io/)，采用 LGPL 许可。可在本地替换编码库后重建网页。

## Live 双人通话

- 搜索框下方可直接选「全部」、电影、动漫、书籍等板块。窄屏可横滑，键盘可用左右方向键切换。板块上的绿点表示有其他人在等，切换后只显示该板块的邀请和话题，已有等待卡保持不变。点击「帖子」可浏览同一板块的语音讨论。
- 全站和各板块的 Live 共收录 112 个可用于发起邀请的题名，支持按原名、译名、别名和拼音搜索。带加号的题名会填入创建表单，用户确认后才会公开邀请。绿色 Live 卡片表示真实等候者，点击可加入。选中同一个题名时优先匹配已存在的邀请。
- 每页按宽度展示 6、8 或 12 张卡片，支持方向键、左右滑动和整页翻页。搜索结果也会区分可加入的邀请和可发起的话题。
- 在 Live 右上角选择「新建 Live」。在全站大厅选择板块和标题，在板块大厅直接填题名。等候时可切换到帖子或返回首页，点击右上角的等待卡回到 Live，点卡片上的叉号撤销邀请。异常断线后，邀请在最后一次续期 90 秒后失效，后台每 5 分钟清理过期记录。
- 用另一个匿名身份进入全站或对应板块的 Live，点击带绿色 Live 标识的邀请。首位加入后公开邀请撤下，发起人点右上角「进入房间」即可进入。双方各自点「接通」并允许麦克风后可以持续通话。自己静音停止发送声音，扬声器静音只影响自己听到的声音。离开房间后配对结束。用同一个物理麦克风测试可能收到两份相同的声音，建议用独立耳机与输入设备。
- 声音按两条独立音轨归属。网页以 20 毫秒为单位检测有声段。另一端开口会立即创建新气泡，之前的发言仍能继续。说话停下后可以回放，离开房间释放录音。此方案按连接端区分人声，同一麦克风内多人混说、回声或背景噪声可能造成误分。极接近的开口时间在两端可能顺序不同。
- 在线通话默认开启隐私模式。Live 只交换中继候选地址，双方通过 Cloudflare TURN 通话。Supabase 处理公开邀请、配对、信令和临时中继凭证，不保存通话音频。双方各自点「接通」后先验证中继再申请麦克风。凭证无效、无法核对流量或达到限额时停止，不自动直连。通话对方看不到由 WebRTC 暴露的本机 IP，网络服务提供方仍可看到连接信息。
- 本机调试可在两个窗口打开 [本机 Live 模式](http://127.0.0.1:49866/?local-live)。此时 Live 配对和备用音频转发使用本机 WebSocket。该选项只切换 Live，公开论坛仍连接 Supabase。
- `src/live-pages.js` 负责话题分组与翻页。`src/invitations.js` 控制新建和等待卡。`src/cloud-live.mjs` 管理云端邀请和语音连接。`invitations.mjs` 只管理本机测试邀请。`src/live.js` 控制卡片、聊天和音频回放。`src/turns.js` 判断发言开始和结束，`src/voice-session.js` 处理分轨，`src/rtc.js` 和 `serve.mjs` 负责配对及传输。构建时只从题库提取题名。

## 双人 Live 的翻译计划

根据 [OpenAI 实时翻译指南](https://developers.openai.com/api/docs/guides/realtime-translation)，两人需要双向翻译时，可为每个翻译方向保持一条独立的流。应在双方同意云端处理后接入，使用临时凭据。原声走现有即时播放路径，翻译字幕按说话端、发言编号和时间范围归入气泡，避免抢话时给错人。字幕可以先显示未定稿的部分，再在语义明确后更新。不要等待气泡结束再开始翻译。分别记录原声到达、首段有意义的译文、首段译音的中位数和第 95 百分位延迟。目前双人 Live 仅传送原声。

## Cloudflare TURN 与限额

- 保持 Supabase 匿名登录和私有频道开启。数据库迁移包含 `sonora_turn_limits`。用 Supabase CLI 单独部署 `supabase functions deploy sonora-turn --use-api`，保留用户 JWT 校验。函数不随前端分支部署。先确认 Supabase CLI 关联到正确的项目。
- 只在 Edge Function Secrets 保存 `SONORA_TURN_KEY_ID`、`SONORA_TURN_KEY_TOKEN`、`SONORA_CF_ACCOUNT_ID` 和 `SONORA_CF_ANALYTICS_TOKEN`。后者只需目标账号的 Account Analytics Read 权限。轮换失效密钥时更新后端，避免在前端或 GitHub Actions 中存储这些值。
- `sonora-turn` 核验当前登录身份、标签页、邀请及未过期房间。浏览器只得到 10 分钟的临时凭证，正常通话约第 8 分钟开始续期并重新协商 ICE。Supabase 的私有频道只传输协商消息。中继凭证不发给通话对方。
- 账号 TURN 和 SFU 最近 24 小时出站流量合计达到 20 GB 即暂停签发。数据库还限制全站 24 小时内 500 次、10 分钟内 30 次、单个匿名身份 10 分钟内 5 次。每次申请先占名额，计量或签发失败仍占名额，过期记录每小时清理。可在隔离测试环境执行 `supabase/tests/turn_limits.sql` 验证，脚本最后回滚测试事务。
- [Cloudflare Realtime 价格](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)按共享用量计算。当前订阅每月共享 1,000 GB，超出每 GB 0.05 美元。站内阈值用于降低超额风险。Cloudflare 统计有延迟，已签发的凭证在过期前仍可用，MoQ 和其他项目也可能消耗共享额度，无法承诺账单为零。
- 使用 `npm run test:audio:renew` 对两个测试账号模拟提前续期，观察换证后的发送与接收路径。加 `-- --brief` 可测试短间隔插话。云端测试使用实际 TURN 流量和签发名额。

## 关注开发者

点击右上角的「Donate」，按钮原位变为「𝕏 Follow」。再点击才会打开 [@Junn0321 的 X 主页](https://x.com/Junn0321)，由用户自行决定是否关注。成功发帖、回复、翻译自己的录音或结束双方都说过话的 Live 后，页面内可出现一次这个入口。浏览器只记住是否已提示。网站不收款，不会自动关注，也不会向 X 发送讨论内容。

## 个人 API 和 24 小时额度

手机与电脑均可打开[个人 API](https://voice.lunapaper.app/#personal-api)，粘贴专用项目密钥或翻译临时凭证，也可从只含一个凭证的 .txt 或 .key 文件导入，最大 4 KB。文件在隔离框内读取。确认消费上限和到期日后才可以启用。正式站不显示模拟余额，没有共享付款或捐赠接口。

- 首次启用时选 1、3、6 小时或全天，按提交的录音时长累计，在启用后的 24 小时内有效。一次只能选一个档位，默认为 1 小时。每次确认提交前先检查余额，录音过长会被拦截。开始请求时预扣整段时长，取消或失败后不会自动回补或重试。
- 个人额度条显示本轮剩余录音时长，点击可查看倒计时或清除授权。估价采用[官方单路音频价格](https://developers.openai.com/api/docs/models/gpt-realtime-translate)，用满 1 小时约 2.04 美元。平台实际计费可能不同。
- 本地额度记录包含本轮开始时间、选定时长、已用毫秒数及已预留的共享毫秒数。刷新、重连会沿用同一浏览器同一站点的额度。更换浏览器、设备、站点或清除站点数据会影响记录，无法限制站外用量。支持 Web Locks 时，多个标签页按顺序预扣。
- 按[官方说明](https://developers.openai.com/api/docs/guides/production-best-practices)在 [OpenAI API Keys](https://platform.openai.com/api-keys) 建立专用项目密钥并设置到期日，建议 1 天。按[支出上限指南](https://developers.openai.com/api/docs/guides/spend-limits)，在支持该选项的项目中编辑密钥，选择 Monthly spend limit 下的 Set hard limit，填入美元金额并 Save。也可设置独立项目的强制上限。仅设通知不能阻止扣费。硬上限可能延迟生效。页面上的确认框无法代设或核验这两项。
- 只能在正式域名或可信的本机环境直接打开。嵌入其他网站、文件页面和无法访问用量记录的浏览器均不可启用。
- 优先使用受信后端签发的[翻译临时凭证](https://developers.openai.com/api/reference/resources/realtime/subresources/translations/subresources/client_secrets/methods/create)。输入短期专用项目 Key 时，隔离输入区只向 OpenAI 的翻译凭证端点发出兑换请求，随后清空输入。网站后端不收密钥。浏览器、扩展和恶意页面仍可能读取输入，公开运营应遵循 [OpenAI 密钥安全指南](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)，使用受信后端签发临时凭证。不要使用主密钥。站内无法核验用户提供的临时凭证实际到期时间。
- 临时授权最多 2 小时。闲置 15 分钟、刷新、关闭、主动断开或耗尽额度后清除本页凭证，原密钥仍需在 OpenAI 撤销。只有当前匿名身份发布的录音可逐段确认并通过 WebRTC 发送到 OpenAI 翻译，最长 90 秒。没有自动处理双人 Live。测试用虚构凭证和模拟响应完成，未调用收费接口。
- 隔离输入框在未提交时两分钟清空。终端配对脚本仅保留为本机协议测试工具，正式站无需配对。

## Share 和世界回声

个人 API 默认自用。展开 Share 后选择 10 分钟、30 分钟、1 小时或 3 小时，昵称可留空。确认后从本轮可用时间一次性划出共享额度。单个 Supabase 匿名身份每 24 小时可以发起一次，全体访客累计最多使用 10,800,000 毫秒。时长按输入录音采样数计算，翻译和原文转写由分享者付费。单独设置 OpenAI 的金额限制。更换匿名身份或在站外使用同一密钥不受本站额度约束。

- 分享者明确同意后，隔离框换得的短期翻译授权才会传给 `sonora-echo`。此授权经单独的 AES-GCM 密钥加密存入私有表，最长 2 小时。关闭网页只会断开本机授权。临近到期时可重新连接并续接同一份额度。停止共享后不再接收新请求，立即清除托管授权和感谢留言，原浏览器会返还未用时长。已发送给 OpenAI 的请求仍可能产生费用。
- 访客从首页公告进入，也可在个人 API 面板中找到频道。没有可用的个人授权时，翻译自己的帖子可选择使用共享时长。不会自动处理 Live 音轨。服务端只转发校验过的有限长度 PCM 音频到固定的 [OpenAI 翻译端点](https://developers.openai.com/api/docs/guides/realtime-translation)，不向访客返回凭证。收到授权请求时先连接校验，不发送测试录音。
- 每个频道最多 100 条感谢，每个匿名身份一条，最长 8 秒。仅主动点击录音才会访问麦克风。国家来自同域 Cloudflare 提供的国家代码，可以更改或隐藏。业务表不存 IP 或精确位置。录音、原文、译文、可选国家及昵称对频道访客公开。该频道在个人额度窗口结束时失去公开访问权限。匿名用户须保留原浏览器身份才能管理共享。
- 数据库把重新编码的短 MP3 和公开元数据分表存放，只在播放时加载音频。共享额度和留言名额在同一数据库事务中预留。每个频道并发最多 12 个请求，每位访客每分钟最多 6 次。全站最多保留 1,500 条有效或处理中留言。定时任务每 5 分钟清理到期授权、遗留请求和过期频道。静态地球来自 Natural Earth 1:50m 国家标记点及 [world-atlas 2.0.2](./assets/world-atlas-LICENSE) 陆地数据。
- 部署时先应用 `sonora_world_echoes` 迁移，配置专用的 `SONORA_ECHO_SEAL`（32 字节随机值，Base64 编码），再部署启用 JWT 校验的 `sonora-echo`。不要将环境密钥放进仓库或前端。轮换此密钥会令未到期的托管授权失效。数据库和函数需要独立部署。前端仍由 release 发布。
- `npm test` 包含离线 PGlite 数据库和翻译协议测试，覆盖匿名读写隔离、3 小时限制、并发、重复留言、撤销、音频长度和令牌隔离。真实付费翻译需要有效的 OpenAI 临时授权，不在自动化测试中执行。

## 标志来源

右上角的 Logo 和浏览器标签页图标共用[网站图标](./assets/voice-connect.png)。它由[正圆定稿](<./logo/Voice Connect-定稿.png>)等比例缩小到 144 × 144 像素，保留透明背景。构建时两个位置都嵌入同一份 PNG。首页点云与声波由独立的画布动画绘制。

## 维护

运行 `npm test` 重新构建并检查语言、板块、整页切换、邀请撤回、同时加入、音频、打断顺序、静音、房间隔离、本机配对、超时和离线翻译协议。运行 `npm run test:audio` 后打开终端显示的临时地址，可以用两条合成音轨测试双向传输，不需要真实麦克风。要测试 Supabase 配对和 Cloudflare TURN 中继，运行 `npm run test:audio:cloud` 并在临时网页点击测试。云端测试会创建两个匿名测试用户，结束时退出会话，后台用户记录仍需清理。

- `src/forum.mjs` 封装匿名登录、音频上传、按需播放和投票。`src/forum-sync.js` 同步远端帖子、回复和个人状态。
- `src/voice.js` 管理粒子、帖子、声音与录音。`src/boards.js` 管理板块和转场。`src/preferences.js`、`src/language-menu.js` 和 `src/navigation.js` 处理语言、个人翻译额度和关注邀请。
- `src/languages.json` 定义语言顺序，`src/ui.json` 使用该顺序。`src/sections.json` 定义板块顺序、图标、位置和 Live 输入提示。`src/topics.json` 记录帖子所属板块和音频原始语言。每个 `threads*.json` 中的行依次包含板块、题目、语音正文和回复。
- assets/voices 仅保留为测试素材，测试会检查合成声音没有进入正式站。
- 其他候选原帧保留在 `output/voice-frames`。
