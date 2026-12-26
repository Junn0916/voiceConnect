# Sonora

Sonora 是一个匿名语音论坛原型。你可以按话题听帖、用语音回复，或打开 Live 进行一对一语音对话。界面支持 13 种语言。

## 本地运行

安装 Node.js 和 npm 后，在终端运行以下命令。

```sh
git clone https://github.com/Junn0916/voiceConnect.git
cd voiceConnect
npm ci
npm start
```

打开 [本机网站](http://127.0.0.1:49866/) 即可体验。默认连接已配置的 Supabase 项目，公开发帖会写入云端。测试云端 Live 请用两个浏览器用户档案，或一个普通窗口和一个无痕窗口。也可以直接打开下载后的 [index.html](./index.html) 浏览帖子、试听预置对话。这些功能都无需 OpenAI 密钥。

## 发布网站

日常开发使用 `main`。确认版本后，把经过检查的提交合入 [`release`](https://github.com/Junn0916/voiceConnect/tree/release)。只有更新这个分支才会触发 [自动部署](https://github.com/Junn0916/voiceConnect/actions/workflows/deploy.yml)。

GitHub Actions 运行 `npm test` 重新生成并检查首页，通过后将 `index.html` 和 `deploy/_headers` 发布到 Cloudflare 的 `voice-connect`，再核对[线上页面](https://voice.lunapaper.app/)与构建产物。Cloudflare 提供静态网页，浏览器直接连接 Supabase。本机的 WebSocket 服务和配对工具不随网页部署。数据库迁移与网页发布分开管理。

GitHub 的 `production` 环境只允许 `release` 分支部署。该环境的 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN` 只在发布步骤中使用。域名绑定由 Cloudflare 管理。回退版本时，在 `release` 上提交恢复改动，避免重新运行旧提交的部署。

## 浏览与发帖

- 首页没有欢迎文字或欢迎语音。点击空白处或粒子球，话题卡片排到右边，板块留在粒子周围。
- 热门页默认展示十个板块的精选帖。粒子球上方是书籍和动漫。点击板块切换到该板块的四条讨论，点中心粒子回到热门。小屏把板块和粒子一起放在列表上方。
- 在话题列表顶部搜索。热门页查找全部板块的帖子，包括未入选热门的讨论和本页新帖。进入板块后只在该板块搜索。可以搜标题、板块名、已收录作品的译名和别名，以及示例语音的原文和当前界面语言的字幕。用户的录音不会自动转写。
- 同一标签页内，普通话题和 Live 共用搜索词。比如搜索「三体」再点 Live，会直接显示匹配的房间和试听条目，点选后才进入。切回话题时沿用 Live 里的搜索词，清空也会同步。切换板块、回到首页或刷新后清空。
- 按 / 聚焦搜索，方向键选结果，回车进入原帖。返回后保留查询和列表位置。找不到时可将搜索词带入发帖页作为标题，仍需按原流程准备录音并确认发布。
- 进入语音帖可以听主帖、连续听回复、投票、切换字幕与原文、折叠讨论和逐层回复。返回时保留当前板块。从板块发帖会预填板块名，也可以自行输入。
- 导入单段录音最长 90 秒、最大 20 MB。浏览器录音最长 60 秒，需用户授权。浏览器要求安全上下文时，请使用上方的本机地址。

## 语言与音频

默认使用浏览器偏好列表中第一个支持的语言，无匹配时使用英语。点左上角地球图标可打开双列语言菜单，同时查看语言原名和当前语言里的名称。手动选择保存在当前浏览器，选择「自动」恢复跟随。支持中文、英语、日语、韩语、西班牙语、葡萄牙语、法语、德语、意大利语、俄语、印地语、印度尼西亚语和越南语。范围参照 [OpenAI 实时翻译目标语言](https://developers.openai.com/cookbook/examples/voice_solutions/realtime_translation_guide#supported-languages)。

40 条主帖和 53 条回复各有一段固定语言的合成示例音频。切换语言时保留原声，界面、示例标题和预置字幕随之切换。通过本机服务或授权域名打开时，新帖、回复和投票保存在 Supabase。直接打开本地 HTML 文件仍是离线演示，刷新就会清空新增内容。

## Supabase 与匿名身份

- 产品显示名是 Sonora，GitHub 仓库与 Supabase 项目名保留为 `voiceConnect`。`src/supabase.json` 只含项目 URL 和可发布密钥。浏览器端不能放管理密钥。复制项目独立部署时，应替换此配置并修改 `src/voice.js` 中的网站域名。
- 在 Supabase 开启匿名登录，关闭 Realtime 的公共频道访问。按顺序应用 `supabase/migrations` 下的迁移。它们配置论坛、私有音频桶、投票、实时更新、匹配、频道权限和过期清理。用已关联的项目开发时，先对照远端迁移记录，避免重复应用。若增删内置话题或回复，须同步更新数据库中的示例编号。
- 浏览无需登录。第一次发帖、投票、创建或加入邀请时，浏览器建立匿名会话。清除浏览器数据或换设备后，用户无法恢复原身份。帖子、标题和已发布语音对访客开放。作者映射与个人票选用行级安全策略限制为本人读取，站点管理方有后台权限。声音内容本身也可能暴露身份。
- 只有点击公开发布后才重新编码并上传。语音转成 24 kHz 单声道、48 kbps MP3，按需申请 90 秒有效的播放链接。试用设置为每条最多 560,000 字节，每个匿名身份每小时最多 20 次上传，桶内达到 1,500 个文件时暂停新上传。容量门槛包括未完成的上传。它们是站内保护措施，仍需留意免费套餐的流量和连接数。
- 前端依赖通过锁文件固定版本。构建时独立嵌入 [Supabase JS](https://github.com/supabase/supabase-js) 和 [lamejs](https://www.npmjs.com/package/@breezystack/lamejs) 的浏览器版本。MP3 编码基于 [LAME](https://lame.sourceforge.io/)，采用 LGPL 许可。可在本地替换编码库后重建网页。

## Live 双人通话

- 热门列表、板块和所属板块明确的帖子里都有 Live 入口。点开后 Live 移到屏幕正上方，热门汇集 10 个板块共 112 个示例，板块只展示自己的话题。电影有 24 个片名，书籍和动漫各有 16 部作品，其他板块各 8 个话题。
- Live 标题下可直接搜名称。热门搜索覆盖全部板块，板块里只搜当前板块，范围包含所有分页及正在等人的邀请。预置作品收录了 13 种界面语言的名称和部分别名、拼音，用户自填的名称按原文搜索。匹配已收录作品的邀请也可用译名查找。搜索在本地完成，不向服务端发送查询。
- 用方向键选择结果，回车打开，按 Esc 或点清除按钮恢复原页。绿色 Live 标识表示有人等候，波形表示合成试听。没有匹配且自己未在等待时，可用不超过 48 个字符的搜索词预填新邀请，确认创建后才会公开。
- 窗口宽度小于 630 像素时每页最多 6 张，630 到 1119 像素为 8 张，再宽为 12 张。卡片在本页缓慢旋转，悬停可停住。用底部箭头、左右方向键或左右滑动整页切换。只有一页时隐藏翻页栏。点击带波形的卡片可试听示例对话。进入示例不会开麦，切换界面语言只改字幕和标题。
- 进入 Live 后点右上角「＋ 新建 Live」。从热门进入时选择板块和标题，进入电影、书籍或动漫板块后只填作品名。也可在示例对话中直接用该话题新建 Live。创建后自己的邀请只显示在右上角，回首页、看帖子、切换板块、试听其他卡片都可以继续等。点叉可撤销。异常断线时，邀请在最后一次续期 90 秒后失效，过期记录由每 5 分钟运行的清理任务移除。直接打开 HTML 文件时只能预览界面。
- 用另一个匿名身份进入热门或对应板块，点击带绿色 Live 标识的邀请。首位加入后公开邀请撤下，发起人点右上角「进入房间」即可进入。双方各自点「接通」并允许麦克风后可以持续通话。自己静音停止发送声音，扬声器静音只影响自己听到的声音。离开房间后配对结束。用同一个物理麦克风测试可能收到两份相同的声音，建议用独立耳机与输入设备。
- 声音按两条独立音轨归属。网页以 20 毫秒为单位检测有声段。另一端开口会立即创建新气泡，之前的发言仍能继续。说话停下后可以回放，离开房间释放录音。此方案按连接端区分人声，同一麦克风内多人混说、回声或背景噪声可能造成误分。极接近的开口时间在两端可能顺序不同。
- 在线通话默认开启隐私模式。Live 只交换中继候选地址，双方通过 Cloudflare TURN 通话。Supabase 处理公开邀请、配对、信令和临时中继凭证，不保存通话音频。双方各自点「接通」后先验证中继再申请麦克风。凭证无效、无法核对流量或达到限额时停止，不自动直连。通话对方看不到由 WebRTC 暴露的本机 IP，网络服务提供方仍可看到连接信息。
- 本机调试可在两个窗口打开 [本机 Live 模式](http://127.0.0.1:49866/?local-live)。此时 Live 配对和备用音频转发使用本机 WebSocket。该选项只切换 Live，公开论坛仍连接 Supabase。
- `src/live-pages.js` 负责话题分组与翻页。`src/invitations.js` 控制新建和等待卡。`src/cloud-live.mjs` 管理云端邀请和语音连接。`invitations.mjs` 只管理本机测试邀请。`src/live.js` 控制卡片、聊天和音频回放。`src/turns.js` 判断发言开始和结束，`src/voice-session.js` 处理分轨，`src/rtc.js` 和 `serve.mjs` 负责配对及传输。`src/live-content.json` 与 `assets/voices/live/` 保存电影和扩展话题的 176 段录音与预置译文。

## 双人 Live 的翻译计划

根据 [OpenAI 实时翻译指南](https://developers.openai.com/api/docs/guides/realtime-translation)，两人需要双向翻译时，可为每个翻译方向保持一条独立的流。应在双方同意云端处理后接入，使用临时凭据。原声走现有即时播放路径，翻译字幕按说话端、发言编号和时间范围归入气泡，避免抢话时给错人。字幕可以先显示未定稿的部分，再在语义明确后更新。不要等待气泡结束再开始翻译。分别记录原声到达、首段有意义的译文、首段译音的中位数和第 95 百分位延迟。目前双人 Live 仅传送原声。

## Cloudflare TURN 与限额

- 保持 Supabase 匿名登录和私有频道开启。数据库迁移包含 `sonora_turn_limits`。用 Supabase CLI 单独部署 `supabase functions deploy sonora-turn --use-api`，保留用户 JWT 校验。函数不随前端分支部署。先确认 Supabase CLI 关联到正确的项目。
- 只在 Edge Function Secrets 保存 `SONORA_TURN_KEY_ID`、`SONORA_TURN_KEY_TOKEN`、`SONORA_CF_ACCOUNT_ID` 和 `SONORA_CF_ANALYTICS_TOKEN`。后者只需目标账号的 Account Analytics Read 权限。轮换失效密钥时更新后端，避免在前端或 GitHub Actions 中存储这些值。
- `sonora-turn` 核验当前登录身份、标签页、邀请及未过期房间。浏览器只得到 10 分钟的临时凭证，正常通话约第 8 分钟开始续期并重新协商 ICE。Supabase 的私有频道只传输协商消息。中继凭证不发给通话对方。
- 账号 TURN 和 SFU 最近 24 小时出站流量合计达到 20 GB 即暂停签发。数据库还限制全站 24 小时内 500 次、10 分钟内 30 次、单个匿名身份 10 分钟内 5 次。每次申请先占名额，计量或签发失败仍占名额，过期记录每小时清理。可在隔离测试环境执行 `supabase/tests/turn_limits.sql` 验证，脚本最后回滚测试事务。
- [Cloudflare Realtime 价格](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)按共享用量计算。当前订阅每月共享 1,000 GB，超出每 GB 0.05 美元。站内阈值用于降低超额风险。Cloudflare 统计有延迟，已签发的凭证在过期前仍可用，MoQ 和其他项目也可能消耗共享额度，无法承诺账单为零。
- 使用 `npm run test:audio:renew` 对两个测试账号模拟提前续期，观察换证后的发送与接收路径。加 `-- --brief` 可测试短间隔插话。云端测试使用实际 TURN 流量和签发名额。

## 额度与捐赠

API 进度条显示全站的演示余额，默认 200 美元。启动本机站点时可通过 `VC_SHARED_REMAINING` 设置 0 到 200 之间的值，刷新后从站点重新读取。尚未接入 OpenAI 账单或共享扣费。Donate 只预览金额，不收款，也不会修改余额。

## 个人 API 和 24 小时额度

手机与桌面共用[个人 API](http://127.0.0.1:49866/#personal-api)面板。也可从共享额度或话题页右上角进入。默认 200 美元属于演示数据，点击「使用个人 API」后即可离线试用。这里不接受密钥，不连接 OpenAI，也不产生费用。演示和付费额度分别记录。

- 首次启用时选 1、3、6 小时或全天，按提交的录音时长累计，在启用后的 24 小时内有效。一次只能选一个档位，默认为 1 小时。每次确认提交前先检查余额，录音过长会被拦截。开始请求时预扣整段时长，取消或失败后不会自动回补或重试。
- 话题列表和帖子详情的共享条显示站点美元余额，个人条显示剩余录音时长。点击个人条查看倒计时或清除临时授权。估价采用[官方单路音频价格](https://developers.openai.com/api/docs/models/gpt-realtime-translate)，用满 1 小时约 2.04 美元。平台实际计费可能不同。
- 本地只记录本轮开始时间、选定时长和已用毫秒数。刷新、重连会沿用同一浏览器同一站点的额度。更换浏览器、设备、站点或清除站点数据会影响记录，无法限制站外用量。支持 Web Locks 时，多个标签页按顺序预扣。
- 按[官方说明](https://developers.openai.com/api/docs/guides/production-best-practices)在 [OpenAI API Keys](https://platform.openai.com/api-keys) 建立专用项目密钥并设置到期日，建议 1 天。按[支出上限指南](https://developers.openai.com/api/docs/guides/spend-limits)，在支持该选项的项目中编辑密钥，选择 Monthly spend limit 下的 Set hard limit，填入美元金额并 Save。也可设置独立项目的强制上限。仅设通知不能阻止扣费。硬上限可能延迟生效。页面上的确认框无法代设或核验这两项。
- 付费入口仅在站点配置的共享额度为零且使用本机或 HTTPS 顶层页面时开放。测试环境通过 `VC_SHARED_REMAINING=0 npm start` 启用这一入口。页面上的「预览额度用尽」永远走离线流程。
- 优先使用受信后端签发的[翻译临时凭证](https://developers.openai.com/api/reference/resources/realtime/subresources/translations/subresources/client_secrets/methods/create)。输入短期专用项目 Key 时，隔离输入区只向 OpenAI 的翻译凭证端点发出兑换请求，随后清空输入。网站后端不收密钥。浏览器、扩展和恶意页面仍可能读取输入，公开运营应遵循 [OpenAI 密钥安全指南](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)，使用受信后端签发临时凭证。不要使用主密钥。站内无法核验用户提供的临时凭证实际到期时间。
- 临时授权最多 2 小时。闲置 15 分钟、刷新、关闭、主动断开或耗尽额度后清除本页凭证，原密钥仍需在 OpenAI 撤销。只有本人在本页发布的录音可逐段确认并通过 WebRTC 发送到 OpenAI 翻译，最长 90 秒。没有自动处理双人 Live。测试用虚构凭证和模拟响应完成，未调用收费接口。
- 本机原配对工具单独保留在 `/#local-pairing`。只适用于默认端口本机自用，可配合 `npm run personal:demo` 或 `npm run personal` 使用。此工具有独立的会话时限。

## 标志来源

右上角的 Logo 和浏览器标签页图标共用[网站图标](./assets/voice-connect.png)。它由[正圆定稿](<./logo/Voice Connect-定稿.png>)等比例缩小到 144 × 144 像素，保留透明背景。构建时两个位置都嵌入同一份 PNG。首页点云与声波由独立的画布动画绘制。

## 维护

运行 `npm test` 重新构建并检查语言、板块、整页切换、邀请撤回、同时加入、音频、打断顺序、静音、房间隔离、本机配对、超时和离线翻译协议。运行 `npm run test:audio` 后打开终端显示的临时地址，可以用两条合成音轨测试双向传输，不需要真实麦克风。要测试 Supabase 配对和 Cloudflare TURN 中继，运行 `npm run test:audio:cloud` 并在临时网页点击测试。云端测试会创建两个匿名测试用户，结束时退出会话，后台用户记录仍需清理。

- `src/forum.mjs` 封装匿名登录、音频上传、按需播放和投票。`src/forum-sync.js` 合并远端帖子、示例回复和个人状态。
- `src/voice.js` 管理粒子、帖子、声音与录音。`src/boards.js` 管理板块和转场。`src/preferences.js`、`src/language-menu.js` 和 `src/navigation.js` 处理语言、额度和捐赠。
- `src/languages.json` 定义语言顺序，`src/ui.json` 使用该顺序。`src/sections.json` 定义板块顺序、图标、位置和 Live 输入提示。`src/topics.json` 记录帖子所属板块和音频原始语言。每个 `threads*.json` 中的行依次包含板块、题目、语音正文和回复。
- 音频在 `assets/voices`。中文直接放在该目录，其他原声按语言分目录。构建只读取 `selected.json` 中匹配话题的录音。安装了相应 macOS 系统语音和 FFmpeg 后可运行 `node scripts/sample-voices.mjs` 补充缺失片段，或加 `--refresh` 重新合成。
- 其他候选原帧保留在 `output/voice-frames`。
