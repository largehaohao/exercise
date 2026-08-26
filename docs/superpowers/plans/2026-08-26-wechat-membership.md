# WeChat Login and Membership Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为现有训练应用增加 Web 微信登录/绑定、月年会员与微信 Native 支付，以及 iOS 会员只读展示，默认禁止生产收款。

**Architecture:** 保留现有 JWT、用户 ID、训练快照和账号独立本地库。新增持久化微信授权模块与订单/会员模块，真实微信和本地模拟在明确接口处切换。所有会员发放由服务端经过验证的支付结果驱动，SQL 事务负责幂等性与并发续费。

**Tech Stack:** Go 1.25+、Gin、database/sql、SQLite/Turso、微信支付官方 Go SDK；React 19、TypeScript、Vitest、Testing Library；SwiftUI、XCTest。

**Spec:** `docs/superpowers/specs/2026-08-26-wechat-membership-design.md`（用户已于本轮确认）。

## 执行记录（2026-08-26）

用户明确选择「直接在当前目录新建分支实现」，已在 `/Users/zhanghao/projects/exercise` 创建 `feature/wechat-membership`；git dir/common dir 均为 `.git`。执行基线 `ca3f206`，不另建 worktree、不推送或部署。既有 Xcode UI 状态修改和 `learn` 删除保留在工作区，不纳入功能提交。

任务 1–9 已实现；逐项测试经历先失败再实现的验证，后续补充持久化和竞态回归。提交按相互依赖模块组合，而非每个计划任务各一提交：

| 任务 | 交付提交 | 内容 |
| --- | --- | --- |
| 1 | `9bc4886` | 安全配置和迁移 |
| 2–3 | `ec969ec` | 微信授权、浏览器绑定与账号绑定 |
| 4–6 | `c6ab1fa` | 订单、官方支付 SDK、原子会员发放及 main 接线 |
| 7–8 | `c5d58d4` | Web 微信入口和会员中心 |
| 9 | `2ca8b8c` | iOS 只读展示与测试 |
| 10 | 本次收尾提交 | 回归、安全复审、故障恢复及接入文档 |

实施细节调整：HTTP 限流/JSON/JWT 辅助集中于 `internal/httpguard`；由 `features.Register` 与模块 `NewHandlers` 组合路由。Gateway 接口位于 billing/types.go，真实支付锁定官方 SDK v0.2.21，仅平台公钥模式，不实现证书自动下载。Web 授权返回采用用户显式点击确认和同步 ref 锁，避免 StrictMode 自动 effect 重复兑换。iOS 使用 generation、用户/token 复核与 task 取消共同防止旧账号结果回写。

支付预下单错误目前保守地保留 `creating`，不区分所有微信业务拒绝与网络未知结果；主动查单后确认或到期终结。该差异经审阅列为 Minor，不会未经验证发放会员。Web 订单中心当前显示最近 20 条，后端支持游标分页，未增加翻页 UI。

任务 10 验证覆盖：完整 HTTP 模拟链路（原账号绑定→微信登录→年单→重复确认→快照不改会员→越权拒绝→到期）；独立 SQL 连接并发续费、重启后重复通知防重；OAuth state/ticket 跨重启持久化且防重放；真实本地 RSA/AES 夹具经过 SDK 验签和解密；预下单响应签名检查；Web 隐藏/恢复单一轮询、旧响应不回退 paid、网络失败复用购买键、离线不保留旧 active。

最新执行证据和限制：

- `cd backend && go test -race ./... -count=1`：全部通过。新增集成测试最初使用不完整快照被现有校验拒绝，补齐五个数组后通过；未修改快照生产行为。
- Web 默认全量 32 文件、108 项通过；限定 src 最近一次为增加二维码时间测试前的 107 项通过。初始 `learn` 软链接问题未重现，未改测试发现配置。
- `npm run build`：通过，含 TypeScript 编译、Vite 与现有 Sites worker 准备；没有发布。
- iOS 非联网 XCTest：49/49 通过，包含新增 6 项；明确排除需真实后端的 AuthServiceProfileTests/AuthServiceSmsTests。最新 xcresult `Test-DailyTrainingManager-2026.08.26_15-35-46-+0800.xcresult`。
- 独立只读安全/Web/整体验收审阅完成，未遗留 Critical/Important。修复日志查询串泄漏、代理 IP 信任、实际监听地址、Web 轮询竞态与离线状态问题；补二维码截止时间显示。
- 以临时隔离 SQLite、loopback 8089 实际启动 mock 后端，healthz、capabilities、套餐接口均返回预期（1000/20000 分、mock 标识）。disabled/live 缺凭据关闭及 production mock 拒绝由配置/路由测试验证，未使用真实凭据。
- 真实微信登录/支付、远端 Turso 与退款操作未联调，生产售卖保持默认关闭。发布与开售前置条件详见 `docs/wechat-membership-operations.md`。

## Global Constraints

- 月会员人民币 10 元，年会员人民币 200 元。服务端金额分别为 1000 分、20000 分，币种 CNY。
- 一次购买、到期手动续费，不签约自动扣款。按 Asia/Shanghai 增加自然月或自然年，日期超界截到月末。
- 首次/过期会员从发放时的服务端时间起算；未过期从原到期时间续费。
- 在线私教、更多模板库暂不实现，不限制已有免费功能。
- iOS 只展示会员状态，不接微信 SDK，不增加购买或外链购买入口。
- 首版真实支付为 Native 二维码支付，不包含 H5、JSAPI、小程序或 App 支付。
- mock 必须显式 development、loopback、本地隔离数据库；检测到 Vercel/生产/远端数据库即禁止。mock 与 live 身份、订单和会员隔离。
- 未配置则关闭微信入口；真实会员售卖还须显式开启 `MEMBERSHIP_SALES_ENABLED`，默认关闭。
- 不修改或扩充训练快照，不自动合并账号/训练数据，不修改用户已有的 Xcode 界面状态文件。
- 不把 AppSecret、私钥、OAuth code、state、ticket、verifier、JWT 或完整支付报文放进客户端、日志和 Git。
- 本轮不自动收费、修改线上秘密或开放生产售卖。真实联调在用户完成应用/商户审核之后单独验收。

## 已知环境与基线

- 实际仓库 `/Users/zhanghao/projects/exercise`，并非旧会话所指的 `/Users/zhanghao/home/exercise`。
- 设计提交 `354d9b3`。计划制定时为普通 main checkout，不是 linked worktree；后续用户明确选择当前目录新分支，已执行。
- 开始检查时已有 Xcode `UserInterfaceState.xcuserstate` 修改；检查期间又观察到 `learn` 软链接被删除。两项均非本轮操作，不恢复、不纳入任何提交。
- `go test ./...` 在 backend 通过。
- 默认 `npm test -- --reporter=dot` 扫描了受跟踪软链接 `learn -> ../learn/` 中的外部示例，导致一套测试加载失败；应用本身 26 个文件、89 个测试通过。不得把这项已有失败冒充为本次回归，也不得未经说明改动外部示例。
- `npm test -- src --reporter=dot` 已通过：26 个文件、89 个测试。最终另外运行默认命令并报告差别；`learn` 删除之后的工作区和新 worktree 可能有不同结果。若用户希望修复默认测试发现范围，作为明确的小变更单独处理。
- 14:00 在 `learn` 已删除的当前工作区重跑默认 `npm test -- --reporter=dot`：26 个文件、89 个测试全部通过（5.24 秒）。本轮没有修改测试配置或删除该软链接；新 worktree 仍需重新检查基线。
- CodeGraph MCP 未暴露；CLI 在 Node 24 下可用，索引未覆盖近期鉴权代码。已知具体文件可以直接读取，不擅自改全局工具安装或重建索引。

## 外部协议已核实内容

2026-08-26 从微信官方网页直接读取了网站应用登录开发文档：

- 授权地址 `https://open.weixin.qq.com/connect/qrconnect`；`response_type=code`、`scope=snsapi_login`、编码后的固定 redirect_uri、state。
- code 兑换地址 `https://api.weixin.qq.com/sns/oauth2/access_token`；使用 appid、secret、code、`grant_type=authorization_code`。
- 返回 access_token、openid、scope，可能有 unionid；微信返回 JSON 错误时即使 HTTP 200 也须拒绝。
- 官方 code 有效期 10 分钟、成功兑换一次后失效；应用内部 state 仍按设计缩短到 5 分钟。
- 用户取消授权可能没有回调，需要本地超时和返回路径。
- 用户信息接口的精确参数在任务 3 开始前继续读取官方授权关系文档。
- 支付 Native SDK 的 `Prepay`、`QueryOrderByOutTradeNo`、`CloseOrder` 与通知解密参照官方 SDK 源码，实施时固定一个验证过的版本，不使用未锁定更新。

参考：[网站登录](https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Wechat_Login.html)、[授权关系接口](https://developers.weixin.qq.com/doc/oplatform/Website_App/WeChat_Login/Authorized_Interface_Calling_UnionID.html)、[微信支付 Go SDK](https://github.com/wechatpay-apiv3/wechatpay-go)、[Native SDK](https://github.com/wechatpay-apiv3/wechatpay-go/tree/main/services/payments/native)。

## 文件结构与职责

- `backend/internal/config/features.go`：能力开关、模式与配置验证；`config.go` 仅接入加载和校验。
- `backend/internal/db/features.go`：新增表和索引迁移；`db.go` 调用迁移，不重建 users。
- `backend/internal/wechat/{types,store,service,provider,http}.go`：身份/会话、事务、授权状态机、官方 HTTP Adapter、路由处理。
- `backend/internal/billing/{types,plans,store,settlement,service,gateway,http}.go`：套餐、订单、会员、发放事务、网关编排和 HTTP。
- `backend/internal/billing/wechatpay.go`、`mock.go`：真实微信和开发网关。
- `backend/internal/features/routes.go`：只负责在现有 main 组装新模块和路由，保留旧路由。
- 各模块同目录 `_test.go`；共享测试数据库工具只放 `backend/internal/testutil/db.go`，不增加生产类的测试专用方法。
- `src/api/{wechat,billing}.ts` 与对应测试：类型及网络协议。
- `src/components/account/{WechatAccess,WechatReturn,MembershipPanel,OrderCheckout}.tsx` 与对应测试、`account.css`：账号子界面。
- `src/api/auth.ts`、`src/components/AccountPanel.tsx`、`src/App.tsx`：最小组合接入，不全面重构。
- `ios/DailyTrainingManager/Services/MembershipService.swift`、`Views/Account/MembershipStatusView.swift`、`DailyTrainingManagerTests/MembershipTests.swift`：只读会员。
- `backend/.env.example`、`backend/README.md`、`docs/wechat-membership-operations.md`：变量、测试启动与上线/退款运营检查说明。

## 共享契约

Go 时间使用 UTC Unix 毫秒存储；自然日计算临时转换 Asia/Shanghai。客户端只格式化，不决定权限。

```go
// internal/config/features.go
type Capability struct {
    Mode string `json:"mode"` // disabled | mock | live
    Available bool `json:"available"`
    Reason string `json:"reason,omitempty"`
}
type Capabilities struct {
    Wechat Capability `json:"wechat"`
    Payment Capability `json:"payment"`
    SalesEnabled bool `json:"salesEnabled"`
}
```

```go
// internal/billing/types.go
type Plan struct {
    ID string `json:"id"`
    Name string `json:"name"`
    Amount int64 `json:"amount"`
    Currency string `json:"currency"`
    Months int `json:"months"`
}
type Membership struct {
    Status string `json:"status"`
    ExpiresAt *int64 `json:"expiresAt"`
    ServerNow int64 `json:"serverNow"`
    Environment string `json:"environment"`
}
type Order struct {
    ID string `json:"id"`
    UserID int64 `json:"-"`
    PlanID string `json:"planId"`
    Amount int64 `json:"amount"`
    Currency string `json:"currency"`
    Months int `json:"months"`
    Status string `json:"status"`
    Environment string `json:"environment"`
    CodeURL string `json:"codeUrl,omitempty"`
    CreatedAt int64 `json:"createdAt"`
    ExpiresAt int64 `json:"expiresAt"`
}
type VerifiedPayment struct {
    OrderID, TransactionID, MerchantID, AppID, Currency, Environment string
    Total int64
}
type PaymentResult struct {
    Status string
    Payment *VerifiedPayment
}
type Gateway interface {
    Prepay(context.Context, Order) (string, error)
    Query(context.Context, Order) (PaymentResult, error)
    Close(context.Context, Order) error
    Verify(*http.Request) (VerifiedPayment, error)
}
```

`Plan.Months` 月套餐为 1、年套餐为 12。Order 的价格和期限在创建时复制，之后不从当前套餐反推已购权益。

```go
// internal/wechat/types.go
type Identity struct {
    Realm, AppID, OpenID, UnionID, Namespace, Nickname, AvatarURL string
}
type Provider interface {
    AuthorizationURL(state string) string
    Exchange(context.Context, string) (Identity, error)
}
type Session struct {
    StateHash, Challenge, Intent string
    UserID int64 // login=0, bind=authenticated user
    ExpiresAt int64
}
type AuthResult struct {
    User auth.User `json:"user"`
    Token string `json:"token,omitempty"`
    Intent string `json:"intent"`
}
```

错误通过 `errors.Is` 区分 `ErrUnavailable`、`ErrInvalid`、`ErrExpired`、`ErrConflict`、`ErrNotFound`、`ErrRateLimited`，定义在各自模块的 types.go。HTTP 映射分别为 503、400、410、409、404、429；未登录为 401。不把上游原始错误回传客户端。

### Task 1: 能力安全开关和持久化迁移

**Files:** Create `backend/internal/config/features.go`, `features_test.go`; `backend/internal/db/features.go`, `features_test.go`; `backend/internal/testutil/db.go`. Modify `backend/internal/config/config.go`, `backend/internal/db/db.go`.

**Interfaces:** Config 新增 `Features FeatureConfig`；`FeatureConfig.Validate(c Config) error`、`FeatureConfig.Capabilities() Capabilities`；`migrateFeatures(*sql.DB) error`；测试工具 `testutil.OpenDB(t *testing.T) *sql.DB`。

- [x] **Step 1:** 确认用户的工作区/执行选择后设置工作区。记录 git dir/common dir、分支和基线；不以已有 main 修改开始功能实现。若用户选择原目录则在原目录工作，不强制隔离。
- [x] **Step 2:** 写配置表驱动测试；为迁移写真实临时 SQLite 测试，插入旧用户/快照后执行两次迁移，确认不丢数据、唯一索引生效。

```go
func TestMockDeniedOutsideLocalDevelopment(t *testing.T) {
    for _, env := range []string{"", "production", "staging"} {
        t.Run(env, func(t *testing.T) {
            cfg := FeatureConfig{AppEnv: env, WechatMode: "mock", AllowMock: true,
                ListenHost: "127.0.0.1", DevelopmentDBPath: "test.db"}
            require.Error(t, cfg.Validate(Config{DBPath: "test.db"}))
        })
    }
}
```

- [x] **Step 3:** 运行 `cd backend && go test ./internal/config ./internal/db -count=1`，记录新测试的失败；声明缺失后补最小类型，使红灯落在缺失安全行为上。
- [x] **Step 4:** 实现显式 development + AllowMock + loopback + 专用本地 DB 的组合检查；Vercel/Turso 任一存在则禁止 mock；DBPath 必须等于显式 DevelopmentDBPath 且不能是默认训练库路径。能力模式缺省 disabled，密钥不齐关闭对应能力。新增迁移中分别创建身份、授权会话/handoff、订单、grant、会员、短窗限流表及唯一约束。

```sql
CREATE UNIQUE INDEX IF NOT EXISTS membership_orders_request
ON membership_orders(user_id, environment, idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS membership_orders_transaction
ON membership_orders(environment, transaction_id) WHERE transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS membership_grants_order ON membership_grants(order_id);
CREATE UNIQUE INDEX IF NOT EXISTS memberships_owner ON memberships(user_id, environment);
```

FeatureConfig 字段为 AppEnv、WechatMode、PaymentMode、AllowMock、ListenHost、DevelopmentDBPath、SalesEnabled、WebOrigin、WechatAppID、WechatSecret、WechatNamespace、WechatCallbackURL、PayAppID、MerchantID、MerchantSerial、MerchantPrivateKey、APIv3Key、PayPublicKeyID、PayPublicKey、PayNotifyURL。只在 config 中解析环境变量；保持原密码/SMS配置行为，不把新开关变为全站启动必需。

- [x] **Step 5:** 同一测试命令变绿后运行 `go test ./... -count=1`，提交本任务明确路径，消息 `feat: guard WeChat capabilities and migrate membership storage`。

### Task 2: 微信 state、handoff 与绑定事务

**Files:** Create `backend/internal/wechat/{types,store,service}.go` and `service_test.go`. Modify `backend/internal/auth/user.go` only for optional `wechatLinked` JSON presentation.

**Interfaces:** `NewStore(db *sql.DB, now func() time.Time) *Store`; `NewService(store *Store, provider Provider, tokens *auth.TokenManager) *Service`; `Start(ctx context.Context, intent, challenge string, userID int64) (string,error)` 返回授权 URL；`Callback(ctx context.Context,code,state string) (string,error)` 返回 ticket；`Preview(ctx context.Context,ticket,verifier string,userID int64) (Identity,error)`；`Exchange(ctx context.Context,ticket,verifier string,userID int64) (AuthResult,error)`。

- [x] **Step 1:** 写固定时间和真实 SQLite 的服务测试。Provider 只替换外部微信调用，内部 state/身份/用户/grant 数据库均不 mock。测试辅助 `beginLogin(t, svc, verifier)` 从 Start 返回 URL 提取 state。

```go
func TestTicketCannotBeConsumedByAnotherBrowser(t *testing.T) {
    // testService opens a new testutil DB, injects a fixed clock and fake Provider.
    svc := testService(t)
    state := beginLogin(t, svc, "browser-a-32-bytes-random-verifier")
    ticket, err := svc.Callback(context.Background(), "valid-code", state)
    require.NoError(t, err)
    _, err = svc.Exchange(context.Background(), ticket, "other-browser-verifier", 0)
    require.ErrorIs(t, err, ErrInvalid)
    result, err := svc.Exchange(context.Background(), ticket, "browser-a-32-bytes-random-verifier", 0)
    require.NoError(t, err)
    require.Positive(t, result.User.ID)
    _, err = svc.Exchange(context.Background(), ticket, "browser-a-32-bytes-random-verifier", 0)
    require.Error(t, err)
}
```

`testService`、`beginLogin` 和 fake Provider 只定义在 service_test.go；至少追加 state 过期/复用、错误 code、不匹配 userID、Preview 不消费、bind 不发新账号、已绑定另一个 user 冲突、并发兑换只成功一次。

- [x] **Step 2:** `cd backend && go test ./internal/wechat -count=1`，确认红灯。
- [x] **Step 3:** 通过 crypto/rand 生成 32 字节 state/ticket；DB 只存摘要，state 5 分钟、ticket 60 秒。Callback 先条件更新将 state 占用，再调用 Provider，失败要求重新授权；不在网络请求期间持有 SQL 事务。Exchange 用原子条件消费与身份/用户创建同一事务，最后调用现有 TokenManager。身份 UNIQUE(realm,appid,openid)，新用户名用随机后缀，不从昵称/手机号/unionid 自动合并。

```sql
UPDATE wechat_handoffs SET consumed_at = ?
WHERE ticket_hash = ? AND challenge = ? AND expires_at > ? AND consumed_at IS NULL;
```

RowsAffected 必须为 1 才能创建/关联用户；绑定必须再次检查原用户和 identity 所有权；错误 verifier 不消费有效 ticket。绑定结果不签发新 JWT、不覆盖资料、不切本地库。限流基于数据库时间窗，不能用不可靠进程内 map；用户 IP 经现有可信代理配置取得，不信任任意转发头。

- [x] **Step 4:** 测试变绿，追加并发和 DB 重启重开测试；运行后端全量测试并提交 `feat: add browser-bound WeChat login and account linking`。

### Task 3: 官方微信授权 Adapter 与安全 HTTP 路由

**Files:** Create `backend/internal/wechat/provider.go`, `provider_test.go`, `http.go`, `http_test.go`; `backend/internal/features/routes.go`. Modify `backend/cmd/server/main.go`.

**Interfaces:** `NewOfficialProvider(cfg config.FeatureConfig, client *http.Client) (Provider,error)`；`NewMockProvider(appID string) Provider`；`RegisterWechatRoutes(v1 *gin.RouterGroup, svc *wechat.Service, authHandlers *auth.Handlers, cfg config.FeatureConfig)` in features/routes.go。

- [x] **Step 1:** 读取官方授权关系文档，固定 userinfo 目标与参数。为 HTTP Adapter 编写可控 RoundTripper 测试，断言请求目的地和参数，不真实请求微信、不输出 secret。

```go
func TestOfficialProviderRejectsWechatJSONError(t *testing.T) {
    transport := roundTripFunc(func(r *http.Request) (*http.Response, error) {
        require.Equal(t, "api.weixin.qq.com", r.URL.Host)
        return &http.Response{StatusCode: 200, Header: make(http.Header),
            Body: io.NopCloser(strings.NewReader(`{"errcode":40029,"errmsg":"invalid code"}`))}, nil
    })
    p, err := NewOfficialProvider(officialTestConfig(), &http.Client{Transport: transport})
    require.NoError(t, err)
    _, err = p.Exchange(context.Background(), "bad-code")
    require.Error(t, err)
}
```

roundTripFunc 实现 `RoundTrip(*http.Request)(*http.Response,error)`；officialTestConfig 使用固定非生产测试值。在 http_test.go 测试未登录绑定 401、preview/exchange 原用户验证、callback 仅重定向固定 WebOrigin、Location 不含 JWT、无效 state 不重定向可控域名、mock 在生产根本没有路由。

- [x] **Step 2:** 运行 `go test ./internal/wechat ./internal/features -count=1`，先看红灯。
- [x] **Step 3:** 用 `net/url` 构造授权地址、固定 8 秒请求超时、禁止重定向到非官方主机、限制上游 body 大小、解析 errcode 并拒绝空 openid 或用户信息身份不一致。mock 只用明确的开发身份，不接受提交一个真实 openid 来冒充账号。新建 `/capabilities` 和 spec 中五个微信端点；开发模拟授权页采用一次性 state/verifier 流程，而非无认证任意登录。

```go
q := url.Values{"appid": {cfg.WechatAppID}, "redirect_uri": {cfg.WechatCallbackURL},
    "response_type": {"code"}, "scope": {"snsapi_login"}, "state": {state}}
return "https://open.weixin.qq.com/connect/qrconnect?" + q.Encode() + "#wechat_redirect"
```

main 以可脱敏的 Gin logger 替代默认包含原始 Query 的 logger；只记录 method、path、status、duration。OAuth callback 中任何上游错误不原样返回或记录。给 JSON/body/form 设置合理大小上限。现有 `/auth/me` 增加 wechatLinked 展示字段时只查当前 realm。

- [x] **Step 4:** 完成真实 Adapter 与 HTTP 测试、后端回归，提交 `feat: connect WeChat OAuth endpoints with safe callbacks`。

### Task 4: 套餐、订单存储与原子会员发放

**Files:** Create `backend/internal/billing/{types,plans,store,settlement}.go`, `plans_test.go`, `settlement_test.go`.

**Interfaces:** `Plans() []Plan`；`Extend(base time.Time, months int) time.Time`；`NewStore(db *sql.DB, environment string, now func() time.Time) *Store`；`CreateOrder(ctx context.Context,userID int64,planID,key string)(Order,error)`；`GetOrder(ctx context.Context,userID int64,id string)(Order,error)`；`ListOrders(ctx context.Context,userID int64,before string,limit int)([]Order,error)`；`GetMembership(ctx context.Context,userID int64)(Membership,error)`；`Settle(ctx context.Context,p VerifiedPayment)(Membership,error)`。

- [x] **Step 1:** 编写月底和闰年边界；示例期望值为人工推导，不调用被测函数计算。

```go
func TestExtendClampsMonthEnd(t *testing.T) {
    base, err := time.Parse(time.RFC3339, "2026-01-31T12:34:56+08:00")
    require.NoError(t, err)
    require.Equal(t, "2026-02-28T12:34:56+08:00", Extend(base, 1).Format(time.RFC3339))
}
```

使用真实临时库创建用户/订单，测试同键重试同单号、不同套餐冲突、1000/20000分、越权查不到、mock/live隔离。Settle 测试重复同交易只生成一个 grant、并发不同订单累计时长、已有 active 从 expiresAt 延长、expired 从 now 延长、金额/币种/环境/交易复用失败且没有权益变更。

- [x] **Step 2:** `go test ./internal/billing -count=1`，记录红灯。
- [x] **Step 3:** 实现静态套餐及不可变快照；日期用目标月份最后一天夹取而不是直接 AddDate 归一化。用 SQL 事务原子记录 paid、唯一 grant 和会员新期限；并发遇 SQLITE_BUSY/更新竞争时在短上限内重新读取并重试整个事务，不丢续费。

```go
targetMonthStart := time.Date(base.Year(), base.Month()+time.Month(months), 1,
    base.Hour(), base.Minute(), base.Second(), base.Nanosecond(), base.Location())
last := targetMonthStart.AddDate(0, 1, -1).Day()
day := min(base.Day(), last)
next := time.Date(targetMonthStart.Year(), targetMonthStart.Month(), day,
    base.Hour(), base.Minute(), base.Second(), base.Nanosecond(), base.Location())
```

Settle 必须从订单读取冻结金额/时长，不能把 p.UserID 或客户端月份作为权益依据；交易号、grant和订单状态同时提交，任何错误回滚。GetMembership 在服务端计算 none/active/expired，ExpiresAt 可空；单环境配置只读该环境数据。

- [x] **Step 4:** `go test -race ./internal/billing -count=1` 和后端全量通过后提交 `feat: implement idempotent membership orders and calendar renewals`。

### Task 5: Native 支付、通知验签及查单补偿

**Files:** Create `backend/internal/billing/{gateway,wechatpay,mock,service}.go`, `gateway_test.go`, `service_test.go`; Modify `backend/go.mod`, `backend/go.sum`.

**Interfaces:** `NewWechatGateway(cfg config.FeatureConfig)(Gateway,error)`；`NewMockGateway(now func() time.Time) Gateway`；`NewService(store *Store,gateway Gateway,merchantID,appID string,now func() time.Time)*Service`；`Create(ctx context.Context,userID int64,planID,key string)(Order,error)`；`Refresh(ctx context.Context,userID int64,id string)(Order,error)`；`Notify(r *http.Request) error`；`Store.SetPrepay(ctx context.Context,id,codeURL string) error`、`Store.SetStatus(ctx context.Context,id,status string) error`，仅允许合法状态迁移。

- [x] **Step 1:** 从官方 SDK 的 Native 和 notify 源码确认接口后选择版本，记录模块版本。写真实本地 RSA 签名/AES-GCM 通知夹具（全部测试密钥），经 SDK 验签后再经过本项目商户/订单校验；无签名、坏签名、超时、错误证书ID、错误GCM tag、金额/币种/AppID/MchID错误都不能产生 grant。

```go
func TestNotifyWithoutSignatureNeverGrantsMembership(t *testing.T) {
    store, userID, service := testLiveService(t)
    order, err := store.CreateOrder(context.Background(), userID, "monthly", "purchase-1")
    require.NoError(t, err)
    request := httptest.NewRequest("POST", "/api/v1/billing/wechat/notify",
        strings.NewReader(`{"event_type":"TRANSACTION.SUCCESS"}`))
    require.Error(t, service.Notify(request))
    got, err := store.GetMembership(context.Background(), userID)
    require.NoError(t, err)
    require.Equal(t, "none", got.Status)
    saved, err := store.GetOrder(context.Background(), userID, order.ID)
    require.NoError(t, err)
    require.Equal(t, "creating", saved.Status)
}
```

testLiveService 仅在测试文件内构建本地 DB、测试用户、测试 SDK 公钥/私钥，不访问微信网络。另以 fake Gateway 返回确定成功/超时/关闭结果，验证预下单超时保留同号、查询和通知竞态只发一次、迟到成功核实后补发、失败交易不发、刷新限频。

- [x] **Step 2:** 运行 `go test ./internal/billing -count=1`，确认新行为测试红灯。
- [x] **Step 3:** 真实网关委托 SDK 做签名/验签/解密，应用核对订单业务字段。使用独立 PayAppID/MerchantID，15 分钟订单时限；返回 Native code_url 不缓存未经验证的响应。Notify 的 verified result 与 Query 的 verified result 共用同一 service 确认函数和 Store.Settle。

```go
if p.MerchantID != service.merchantID || p.AppID != service.appID {
    return ErrInvalid
}
if p.Currency != "CNY" || p.Total < 1 || p.TransactionID == "" {
    return ErrInvalid
}
_, err := service.store.Settle(r.Context(), p)
return err
```

SDK配置禁止 insecure/no-op validator；平台公钥模式支持 key ID，证书模式使用官方管理能力，配置校验失败绝不自动转 mock。mock 网关单独环境，仅接受本地受认证订单的明确模拟完成请求；不在真实通知添加 bypass 参数。测试失败和超时不能通过更换订单号绕过幂等。

- [x] **Step 4:** 针对成功通知、重复通知、数据库回滚、查询确认、未知结果及真实签名失败运行测试，后端全量通过后提交 `feat: add verified WeChat Native payments and reconciliation`。

### Task 6: 会员 HTTP 契约与生产禁售保护

**Files:** Create `backend/internal/billing/http.go`, `http_test.go`; Modify `backend/internal/features/routes.go`, `backend/cmd/server/main.go`.

**Interfaces:** `RegisterBillingRoutes(v1 *gin.RouterGroup,svc *billing.Service,store *billing.Store,authHandlers *auth.Handlers,cfg config.FeatureConfig)`；spec 的计划、会员、订单、refresh 和 notify 路径全部实现。GET 只读 DB，查单必须 POST refresh；ListOrders 固定上限50，默认20。

- [x] **Step 1:** 使用 httptest + 真实 SQL Store + 注入 Gateway：匿名下单401、他人订单404、未知套餐400、前端amount/userId字段拒绝、disabled/sales=false下单503、列表不串号、通知验签失败不发放、提交前失败响应非成功、重复通知成功。对 mock 路由 production404 编写表驱动测试。

```go
func TestSalesDisabledCannotCreateOrder(t *testing.T) {
    router, token, database := testBillingRouter(t, false)
    req := httptest.NewRequest("POST", "/api/v1/billing/orders",
        strings.NewReader(`{"planId":"monthly","idempotencyKey":"test-purchase"}`))
    req.Header.Set("Authorization", "Bearer "+token)
    req.Header.Set("Content-Type", "application/json")
    res := httptest.NewRecorder()
    router.ServeHTTP(res, req)
    require.Equal(t, http.StatusServiceUnavailable, res.Code)
    var count int
    require.NoError(t, database.QueryRow("SELECT COUNT(*) FROM membership_orders").Scan(&count))
    require.Zero(t, count)
}
```

testBillingRouter 在测试文件中使用 testutil.OpenDB 创建用户和 JWT，调用真实 RegisterBillingRoutes；live 网关通过测试替身注入，sales参数只改变服务端配置。

- [x] **Step 2:** 运行 `go test ./internal/features ./internal/billing -count=1`，确认红灯。
- [x] **Step 3:** 限制创建JSON体8KiB、通知体1MiB，使用 Decoder.DisallowUnknownFields，验证幂等键长度/字符、分页上限。后端依据 JWT 获取userID，不从请求体读取。数据库能力禁用仍返回可读套餐与会员状态。返回支付环境和状态，不返回密钥/原始微信响应。

```go
dec := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 8<<10))
dec.DisallowUnknownFields()
if err := dec.Decode(&request); err != nil {
    c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
    return
}
```

保护成功状态：外部响应/DB入库错误返回可重试错误；通知成功返回微信认可的成功状态；严禁未验签提前200。body之后有额外JSON内容也拒绝。使用配置决定loopback监听地址，保留非mock现有端口行为。

- [x] **Step 4:** `go test -race ./... -count=1`，提交 `feat: expose protected membership and order endpoints`。

### Task 7: Web 微信登录与账号绑定

**Files:** Create `src/api/wechat.ts`, `src/api/wechat.test.ts`, `src/components/account/WechatAccess.tsx`, `WechatReturn.tsx`, tests. Modify `src/api/auth.ts`, `src/components/AccountPanel.tsx`, `src/App.tsx`.

**Interfaces:** 导出 `acceptAuthResponse(res: AuthResponse): void` 统一保存JWT/claimDb/resetDb；`beginWechat(intent:'login'|'bind',signal?:AbortSignal):Promise<string>`；`previewWechat(ticket:string,signal?:AbortSignal):Promise<{nickname:string;avatarUrl?:string}>`；`finishWechat(ticket:string,intent:'login'|'bind',signal?:AbortSignal):Promise<WechatResult>`。HTTP preview 仅返回所需昵称/头像，不序列化 Identity 的 openid/unionid 等内部字段。

```ts
type WechatResult =
  | (AuthResponse & { intent: 'login' })
  | { user: CloudUser; intent: 'bind' }
type WechatReturnProps = {
  ticket: string
  intent: 'login' | 'bind'
  onComplete: (result: WechatResult) => void
}
```

仅 `intent === 'login'` 的结果可传给 acceptAuthResponse；绑定结果不含新 token。

- [x] **Step 1:** 用 fake-indexeddb 和受控 fetch 测试：浏览器 verifier 留在sessionStorage不出现在授权URL；兑换无verifier拒绝；绑定调用不切库；登录调用只在完成验证后切库。UI测试从用户点击到真实模块发请求，勿 mock 掉本地账号切换。

```tsx
it('keeps the current account when WeChat linking is confirmed', async () => {
  claimDbForUser(7)
  setStoredToken('existing-token')
  // Network fixture handles preview and exchange for user 7, never a login token.
  installBindingResponses(7)
  render(<WechatReturn ticket="handoff-1" intent="bind" onComplete={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: '确认绑定当前账号' }))
  await screen.findByText('微信绑定成功')
  expect(activeUserId()).toBe(7)
  expect(getStoredToken()).toBe('existing-token')
})
```

installBindingResponses 只在测试文件内 stub fetch，分别响应 capability/preview/exchange，并预置当前标签页verifier。补充错误state、ticket过期、用户取消、已有账号提示、账户切换时中止和登录后匿名训练提示测试。

- [x] **Step 2:** `npm test -- src/api/wechat.test.ts src/components/account --reporter=dot`，确认红灯。
- [x] **Step 3:** 用 Web Crypto 生成 verifier/challenge；sessionStorage 记录意图/当前userID并设期限。App 初始化仅识别固定 `#wechat_ticket=` 格式，立即 replaceState 清理 URL；由账号面板承接返回状态，使用现有 completeSignIn 做匿名数据处理和同步。React StrictMode下只兑换一次，不能因effect重跑消费ticket两次；Promise复用仅限本次回调内存，不持久缓存JWT。

```ts
const bytes = crypto.getRandomValues(new Uint8Array(32))
const verifier = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
const challenge = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
```

后端也使用此 hex SHA-256 格式。只发给信任的apiBaseUrl，不能从URL读取外部API host。绑定显式确认，并要求发起时userID与当前一致；failed/expired清理凭证。新能力请求失败只禁用微信，不阻断原登录。

- [x] **Step 4:** 运行新测试、`src/components/AccountPanel.test.tsx` 和 `src/App.test.tsx`，然后 `npm test -- src --reporter=dot`，提交 `feat: add Web WeChat login and explicit account linking`。

### Task 8: Web 会员、二维码和订单管理

**Files:** Create `src/api/billing.ts`, `billing.test.ts`; `src/components/account/{MembershipPanel,OrderCheckout}.tsx`, tests, `account.css`. Modify `src/components/AccountPanel.tsx`, `package.json`, `package-lock.json` only if a QR dependency is needed.

**Interfaces:** TS Plan、Order、Membership 字段逐一对应共享 Go JSON 契约；`MembershipPanel({userID:number})`；`OrderCheckout({order:Order,onPaid:()=>void,onClose:()=>void})`。网络返回结构如下，服务端路由按同一结构响应：

```ts
type Capability = { mode: 'disabled' | 'mock' | 'live'; available: boolean; reason?: string }
type Capabilities = { wechat: Capability; payment: Capability; salesEnabled: boolean }
type PlansResponse = { plans: Plan[]; payment: Capability; salesEnabled: boolean }
declare function getMembership(signal?: AbortSignal): Promise<Membership>
declare function getPlans(signal?: AbortSignal): Promise<PlansResponse>
declare function createOrder(planId: string, key: string, signal?: AbortSignal): Promise<Order>
declare function getOrder(id: string, signal?: AbortSignal): Promise<Order>
declare function listOrders(before?: string, signal?: AbortSignal): Promise<{ orders: Order[] }>
declare function refreshOrder(id: string, signal?: AbortSignal): Promise<Order>
```

- [x] **Step 1:** 测试未开售按钮不可下单、价格为¥10/¥200、未来权益明确暂未开放、无年付省钱宣传；模拟明确标识。订单测试验证服务端pending不显示会员开通、paid后重新读会员、隐藏/卸载/退出时取消轮询、同一按钮重试复用幂等键、未知网络结果保留订单查询入口。

```tsx
it('does not unlock membership just because a QR code is displayed', async () => {
  installPendingOrderResponses()
  render(<MembershipPanel userID={7} />)
  await userEvent.click(await screen.findByRole('button', { name: '购买月会员' }))
  await screen.findByText('等待支付确认')
  expect(screen.queryByText('会员已开通')).not.toBeInTheDocument()
})
```

installPendingOrderResponses 在测试文件内模拟HTTP，返回完整的 capabilities/plans/order/membership JSON，保留真实组件和网络客户端。

- [x] **Step 2:** `npm test -- src/components/account src/api/billing.test.ts --reporter=dot`，确认红灯。
- [x] **Step 3:** 服务端驱动展示，只传planId/idempotencyKey；使用可审阅且锁版本的本地QR库，输出Canvas或img，不请求第三方二维码接口。每3秒 GET本地订单；用户主动点击「刷新支付结果」才POST refresh。关闭/隐藏/到期/账号变更用AbortController及clearTimeout终止；重新打开从服务端恢复订单。state更新需校验组件generation，防止旧账号请求覆盖新账号。

```ts
const controller = new AbortController()
const timer = window.setTimeout(() => void reloadOrder(controller.signal), 3000)
return () => { controller.abort(); window.clearTimeout(timer) }
```

reloadOrder 是 OrderCheckout 内的单轮函数，读取订单后仅pending且可见时安排下一轮；不得用未清理的setInterval造成重叠。支付成功后调用onPaid刷新会员而非自行计算到期。样式与现有账号面板一致，仅增加局部CSS。

- [x] **Step 4:** 运行Web完整src测试与`npm run build`；提交 `feat: add membership checkout and order status to Web`。

### Task 9: iOS 只读会员状态

**Files:** Create `ios/DailyTrainingManager/Services/MembershipService.swift`, `Views/Account/MembershipStatusView.swift`, `ios/DailyTrainingManagerTests/MembershipTests.swift`. Modify `Views/Account/AccountView.swift`, checked-in Xcode project only to register new sources.

**Interfaces:** `MembershipDTO: Codable, Sendable { status:String; expiresAt:Int64?; serverNow:Int64; environment:String }`；`MembershipService.current() async throws -> MembershipDTO`；`MembershipStatusView(userID:Int64)`；`MembershipPresentation.label(for:MembershipDTO)->String`。

- [x] **Step 1:** XCTest 覆盖none/active/expired、null时间、mock标识、错误态，以及刷新时切换userID不使用旧响应。

```swift
func testExpiredMembershipIsNotPresentedAsActive() throws {
    let json = #"{"status":"expired","expiresAt":1700000000000,"serverNow":1800000000000,"environment":"live"}"#
    let dto = try JSONDecoder().decode(MembershipDTO.self, from: Data(json.utf8))
    XCTAssertEqual(MembershipPresentation.label(for: dto), "会员已到期")
}
```

- [x] **Step 2:** 已通过 `xcrun simctl list devices available` 确认本机 iOS 26.5 的 iPhone 17 Pro（ID `9893BBDE-5203-465C-86E6-F2243EA4DBE9`）可用。执行 `xcodebuild -project ios/DailyTrainingManager.xcodeproj -scheme DailyTrainingManager -destination 'platform=iOS Simulator,id=9893BBDE-5203-465C-86E6-F2243EA4DBE9' -only-testing:DailyTrainingManagerTests/MembershipTests test CODE_SIGNING_ALLOWED=NO`。若环境变更，重新枚举并使用实际返回的设备；工具链不可用则明确报告，不能将编译未验证记为通过。
- [x] **Step 3:** 沿用APIClient请求 `api/v1/membership`，所有网络错误包括旧服务端404展示「暂无法确认会员状态」，不登出、不阻止训练。View 使用 `.task(id: userID)` 取消旧请求并复核用户ID；不保存于SwiftData或训练快照，无购买/外链按钮。

```swift
enum MembershipService {
    static func current() async throws -> MembershipDTO {
        try await APIClient.request(path: "api/v1/membership")
    }
}
```

Xcode工程仅新增源文件引用，保留项目签名设置与所有xcuserdata；若使用生成脚本，先审查输出差异，不能提交无关工程变动。

- [x] **Step 4:** 新增测试变绿，构建iOS并运行不依赖真实生产账号的既有测试；提交 `feat: display server membership status on iOS`。

### Task 10: 回归、安全审阅和接入手册

**Files:** Create `docs/wechat-membership-operations.md`; Update `backend/.env.example`, `backend/README.md`, root `README.md`, this plan's checkboxes and evidence.

- [x] **Step 1:** 运行基于任务2/5/6测试夹具的端到端HTTP场景：密码用户→绑定开发微信→微信登录同user→下单→模拟确认→重复确认→到期状态；另一用户不能读取订单，训练快照导入不改变会员。
- [x] **Step 2:** 用测试环境配置启动后端，验证disabled/mock/live三种capabilities和生产mock拒绝启动。示例只含空凭据、专用开发DB、loopback地址，明确模拟不是微信官方沙箱。
- [x] **Step 3:** 记录申请审核、回调域名、秘密配置、独立支付AppID、平台公钥更新、业务权益描述、人工退款及权益撤销核对清单。退款首版没有自动化，正式售卖必须先建立操作流程；不能提供任意客户端改会员的管理接口作为替代。
- [x] **Step 4:** 运行 `cd backend && go test -race ./... -count=1`、`npm test -- src --reporter=dot`、`npm test -- --reporter=dot`、`npm run build`、iOS验证和`git diff --check`。分开报告默认npm测试已知软链接问题、环境限制、真实微信未联调项。
- [x] **Step 5:** 使用 `superpowers:requesting-code-review` 进行安全与需求审阅，优先检查登录CSRF、绑定越权、支付通知验签、数据库竞态、防重、mock泄漏、权限与订单轮询清理。只在用户/技能授权的执行方式下派遣审阅代理。
- [x] **Step 6:** 按 `verification-before-completion` 核对证据，再提交精确文件集；不自动推送、合并或开启收费。若后续发布到既有Sites，仍须遵循其实际访问权限审批；不得因技能要求发布而越过真实资金和凭据配置权限。

## 计划自查与交接

- 设计1–2：范围、定价、自然月年和生产禁售覆盖任务1、4、8、9。
- 设计3–5：模块、迁移、浏览器绑定、老账号绑定和mock身份隔离覆盖任务1–3、7。
- 设计6–8：订单状态、验签/解密、金额核对、事务防重、补偿、配置和HTTP契约覆盖任务4–6。
- 设计9–10：账号隔离UI、iOS只读、回归和未交付权益文案覆盖任务7–10。
- 本文测试辅助只存在于测试代码，不要求生产类暴露清理函数。所有跨任务类型和函数在本计划定义；Go模块内未导出辅助由对应实现自行选择，不扩展公共契约。
- 已逐节对照设计检查覆盖范围，修正跨任务 context 参数、绑定结果无 token 的类型、客户端返回结构和模拟器命令；未留下待定接口占位符。
- 上方执行记录更新了用户的工作区选择、实际提交和验证结果；原步骤中的接口草案/提交拆分以执行记录及实现为准。真实微信和线上发布不是本次已验收范围。
