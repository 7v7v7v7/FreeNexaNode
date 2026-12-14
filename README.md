# FreeNexaNode

🎬 **视频教程**:[0元白嫖亚马逊服务器!24X7在线,不用绑卡无需实名,纯小白一键自建个人专属高速VPN,55节点｜NexaCloud保姆级教程](https://www.youtube.com/watch?v=PDnS148dGQY)

在 [NexaCloud](https://nexaclouds.online/) 免费容器上跑一个自己的 VLESS + WebSocket 节点:Node 外壳发订阅、转发连接,流量由官方 Xray-core 内核处理。

## 免费额度(NexaCloud 官方,2026-12 核对)

- 免费档:5 个项目、每项目 1 个自定义域名(带 HTTPS)、每月 100 万次请求、100GB 流量,无需绑卡
- 容器在美东(US East),支持 WebSocket 长连接和后台守护进程
- 条款未点名禁止代理/VPN(只禁违法、钓鱼、恶意软件、垃圾邮件、攻击),但免费平台政策随时可能变,请勿当长期主力

## 部署(全程点鼠标)

1. 注册 NexaCloud(可用 GitHub / Google / 邮箱登录),新建项目,选择从 GitHub 导入本仓库,框架选 **Server / Node.js**(纯文件版,构建时自动下载 Xray 内核,不用 Docker)。
2. 在项目 **Environment variables** 里添加变量:`UUID` = 你自己生成的 UUID(不要用别人的,不要截图发出来)。
3. 点部署,等状态变 Live。打开 `https://你的项目名.nexaclouds.online/你的UUID`,页面上就是订阅链接,复制到 v2rayN / v2rayNG / Clash Verge / FlClash 添加订阅即可。

## 转换上游 VLESS 订阅

如需把已有的 VLESS 订阅转换为 Clash/mihomo 或 sing-box,在 NexaCloud 项目的环境变量中添加 `SOURCE_SUBSCRIPTION_URL`,值填上游订阅的 HTTPS 地址。订阅地址只保存在部署环境变量中,不要提交到仓库或发给他人。服务不会接受请求参数传入的任意 URL,也不会跟随上游重定向。

部署后使用以下接口,路径中的 UUID 与节点订阅相同:

- Clash/mihomo: `https://你的项目名.nexaclouds.online/你的UUID/convert?target=clash`
- sing-box: `https://你的项目名.nexaclouds.online/你的UUID/convert?target=singbox`

目前 Clash/mihomo 转换结果仅有三个策略组:自动测速、手动选择、美国节点 AI 自动测速。自动测速间隔为 200 秒、容差 30 毫秒;AI 组依据节点名称中的美国/美国城市标识筛选,若没有匹配节点会返回错误。广告规则直接 REJECT,不额外创建策略组。转换器支持 base64 或明文格式的 VLESS 订阅,以及 TCP、WebSocket、gRPC 传输;不支持 VMess、Trojan、Shadowsocks 或 XHTTP。上游必须返回 HTTP 200,大小不超过 2 MiB,并且不能通过重定向提供订阅。

## 说明

- 订阅含 XHTTP 直连、WS 直连和 Cloudflare 优选入口共 55 个节点(域名走 CF 前置)。注意:NexaCloud 反代下 WS 数据面不通,请优先用 XHTTP 节点。环境变量 `YX` 可覆盖优选列表,格式 `IP:端口,IP:端口`(端口可省,默认 443)。
- `/healthz` 是健康检查接口。
- 首页是普通小站页面,节点路径只有知道 UUID 的人能访问。
- Xray-core 版本在 `scripts/download-xray.js` 里固定并校验 SHA256,升级改 `XRAY_VERSION` 即可。
