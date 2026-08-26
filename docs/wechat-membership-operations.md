# 微信登录与会员接入

本分支提供网站微信授权登录/绑定、会员订单与 Native 支付，iOS 仅显示会员状态。真实微信应用、商户和回调域名尚未配置，**没有进行真实登录、扣款或部署验收**。本地模拟不是微信官方沙箱。

## 产品边界

- 月会员 ¥10（1000 分），年会员 ¥200（20000 分）；年会员不是折扣套餐。
- 一次购买、到期手动续费，无自动扣款。Asia/Shanghai 自然月/年续期，月底截取，未到期从原到期延长，过期从服务端发放时刻起算。
- 在线私教与更多模板库尚未开放；现有训练功能继续免费。配置凭据不等于开售，`MEMBERSHIP_SALES_ENABLED` 默认关闭。
- iOS 不含微信登录 SDK、购买按钮、外部购买链接或付费功能解锁。
- 真实 Web 支付仅支持电脑展示 Native 二维码、另一台设备扫码；未实现手机同机 H5/JSAPI/App 支付。

## 隔离的本地模拟

使用新的端口/浏览器来源，避免复用正式站点的 localStorage、JWT 和 IndexedDB。模拟库必须是专用本地文件，不得指向现有训练数据库。不要复制生产用户、训练或会员数据到模拟库。

后端终端（仓库根目录）：

```bash
cd backend
APP_ENV=development \
LISTEN_HOST=127.0.0.1 PORT=8089 \
DB_PATH=data/wechat-demo.db FEATURE_MOCK_DB_PATH=data/wechat-demo.db \
WEB_ORIGIN=http://127.0.0.1:5187 \
ALLOW_FEATURE_MOCK=true WECHAT_MODE=mock WECHAT_PAY_MODE=mock \
MEMBERSHIP_SALES_ENABLED=true \
go run ./cmd/server
```

前端另开终端：

```bash
VITE_API_BASE_URL=http://127.0.0.1:8089 npm run dev -- --host 127.0.0.1 --port 5187 --strictPort
```

访问该本地地址，先注册测试账号→绑定微信→在模拟授权页确认→回到应用确认绑定→退出后微信登录→购买套餐→点击「模拟支付成功」→刷新会员。模拟身份固定为一个开发账号，不能通过提交任意 openid 冒充真实微信。

`APP_ENV` 未明确为 development、未开启模拟开关、非 loopback 监听/页面来源、数据库路径不匹配或存在 Vercel/Turso 配置时拒绝启动 mock。测试会员与真实会员按 environment 隔离，微信身份按 realm 隔离；不能把 mock 库部署到线上。

## 真实微信登录配置

1. 申请并审核通过微信开放平台网站应用及网站登录权限，配置授权回调域名。
2. 配置 `WECHAT_MODE=live`、`WECHAT_APP_ID`、`WECHAT_APP_SECRET`、`WECHAT_CALLBACK_URL=https://后端域名/api/v1/auth/wechat/callback`、`WEB_ORIGIN=https://前端域名`。Origin 不带路径、查询参数或尾部 `/`；回调地址不带查询参数。
3. 网站 AppID 和支付 AppID 分开配置。`WECHAT_NAMESPACE` 仅用于记录 unionid 所属平台，不自动跨应用合并账号。
4. 正式环境设置强随机 `JWT_SECRET`；不能沿用默认开发密钥。现有短信功能也必须配置真实 SMS provider，不能误把旧 SMS mock 当生产短信服务。
5. 已有用户应先通过原方式登录，再绑定微信。微信已属于另一个账号时拒绝转移/合并；绑定不改变昵称、头像、训练快照或会员。

登录采用 state（5 分钟）、当前标签页 verifier 和一次性 ticket（60 秒）。返回页面要在原标签页、原前端 Origin 完成。刷新丢失 ticket、超时、取消或切换账号时，重新发起授权；不把 JWT 放到 URL 中。

## 真实微信支付配置

实现使用官方 Go SDK `github.com/wechatpay-apiv3/wechatpay-go v0.2.21` 的**平台公钥模式**，不是自行实现签名协议，也未实现平台证书自动下载/双模式切换。

| 配置 | 内容 |
| --- | --- |
| `WECHAT_PAY_MODE` | `live` |
| `WECHAT_PAY_APP_ID` | 已与商户绑定、可使用 Native 支付的应用 ID |
| `WECHAT_PAY_MCH_ID` | 商户号 |
| `WECHAT_PAY_MERCHANT_SERIAL` | 商户 API 证书序列号 |
| `WECHAT_PAY_PRIVATE_KEY_PATH` | 商户 RSA 私钥文件的服务端路径 |
| `WECHAT_PAY_API_V3_KEY` | 32 字节 APIv3 密钥 |
| `WECHAT_PAY_PUBLIC_KEY_ID` | 微信支付平台公钥 ID |
| `WECHAT_PAY_PUBLIC_KEY_PATH` | 与上述 ID 匹配的可信微信支付公钥文件路径 |
| `WECHAT_PAY_NOTIFY_URL` | `https://后端域名/api/v1/billing/wechat/notify`，不含查询串 |
| `MEMBERSHIP_SALES_ENABLED` | 默认 `false`；通过上线验收后由负责人显式开启 |

通过部署平台秘密存储/受控只读文件挂载提供凭据；不要提交到 Git、打印到日志或发送到对话。Serverless 环境需确认私钥文件以安全方式可读，不要写到公开静态目录。公钥 ID/文件需成对更新，轮换时安排受控配置更新与回归；当前仅配置一把可信公钥。

配置缺失或密钥加载失败会关闭支付能力，不会自动改用 mock。关闭售卖不会阻止已经创建的 live 订单接收可信支付通知；不要为停止新下单而随意撤掉尚有未结订单的支付凭据。

通知校验签名、5 分钟时间窗口、密文、成功事件、Native 类型、商户、AppID、订单号、CNY、订单总金额和支付流水号。优惠实付金额 `payer_total` 不用于匹配订单总金额。服务器必须保持时间同步。

订单号在本地创建后固定；网络超时保留待确认状态，同购买幂等键不会新建订单。主动刷新可查单补偿。二维码计时到期不代表未付款；未支付须由微信确认关单，已关闭/失败订单的迟到成功需查单核实。通知、查单与会员发放使用同一事务和唯一 grant。

当前预下单错误统一保守显示「支付创建结果待确认」，尚未逐个区分明确业务拒绝与网络未知结果。请用该订单主动刷新核对；远端不存在且尚未过期时复用原订单号重试创建，不另造购买订单。订单记录界面显示最近 20 条，后端接口支持游标分页。

## 接口与运维

所有接口沿用 `/api/v1`、现有 JWT。`GET /capabilities` 和 `/membership/plans` 公开只读；会员、订单列表、单笔订单和主动刷新必须认证且限制所有权。创建仅接收 `{planId,idempotencyKey}`，金额在服务端确定。

- `POST /auth/wechat/start`：`{intent,challenge}`，bind 必须 JWT。
- `GET /auth/wechat/callback`：微信 code/state 回调，重定向固定前端 fragment。
- `POST /auth/wechat/preview`：`{ticket,verifier,intent:"bind"}`；仅昵称/头像，不暴露身份标识。
- `POST /auth/wechat/exchange`：login 或 bind；bind 还需 `confirm:true` 和原账号 JWT。
- `GET /membership`：`{status,expiresAt,serverNow,environment}`；时间均为 Unix 毫秒。
- `POST /billing/orders`：创建或重试同购买意图。
- `GET /billing/orders?before=订单ID&limit=20`：当前用户/环境的倒序游标分页，最多 50 条。
- `GET /billing/orders/:id`：本地数据库状态；页面每 3 秒有界轮询，不请求微信。
- `POST /billing/orders/:id/refresh`：主动查微信，每订单短窗限频。
- `POST /billing/wechat/notify`：真实签名验证，事务提交后才回 204。
- 模拟专用 `/auth/wechat/mock` 和 `/billing/orders/:id/mock-confirm` 只在通过配置检查的开发模拟模式注册。

应用日志只记录 method/path/status/duration，Recovery 不输出请求详情。**部署平台、反向代理和 APM 的访问日志也必须单独配置为不记录 OAuth 查询串/请求体/Authorization**；应用代码无法控制上游日志。不要在支付与授权路径打开报文调试。

默认不信任转发 IP 头，防止伪造 IP 绕过限频。若部署平台全部请求表现为同一个代理地址，可能共享限额；上线前根据实际部署核实可信代理范围，再做明确的代理配置，不要改成信任所有转发头。

迁移新增微信授权、身份、订单、grant、会员与限流表，不重建 users，不改变训练快照。已有迁移成功后可重复启动。上线前备份数据库，针对实际 Turso 数据库验证事务/迁移/并发行为；本地 SQLite 测试不等于已验收远端数据库。

## 退款和上线门槛

本版本不实现自动退款、退款回调权益撤销或管理后台，因此不能宣称完整财务闭环。正式售卖前须指定负责人并建立：

1. 以订单号、微信流水号、金额和申请人账号核对退款请求；不按客户端截图直接改会员。
2. 在商户平台执行经授权的退款并保留退款流水、实际退款状态及审核记录。
3. 根据该用户完整 grant 历史、后续续费和实际交付情况计算应撤销时长，复核后在受控数据库事务中调整权益并记录审计。不得直接删除订单/grant 或盲减一个月。
4. 微信退款成功与本地权益调整对账，异常人工跟进。当前没有自动执行这一步的工具，须先完成实际演练再开售。

上线验收清单：应用/商户审核完成；HTTPS/回调域名正确；秘密及公钥配置正确；实际付费权益已明确；日志脱敏、可信代理/限频和时钟已核实；旧账号绑定/微信登录联调通过；经用户授权的小额真实支付、重复通知、主动查单和退款/权益撤销演练通过。未完成这些条件保持禁售。

## 本地验证

```bash
cd backend
go test -race ./... -count=1
```

仓库根目录运行 `npm test -- --reporter=dot`、`npm run build`。iOS 新增 `MembershipTests`；既有需要真实本地服务的 AuthServiceProfileTests/AuthServiceSmsTests 不应盲目对线上执行。

官方参考：[网站应用授权](https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Wechat_Login.html)、[授权关系接口](https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Authorized_Interface_Calling_UnionID.html)、[微信支付官方 SDK](https://github.com/wechatpay-apiv3/wechatpay-go)。
