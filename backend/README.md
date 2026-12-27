# Backend — Daily Training Sync API

Go + Gin + SQLite service for account auth and training-data snapshot sync.

WeChat website login/linking, one-off membership orders and WeChat Native Pay are
available behind disabled-by-default feature flags. Prices are ¥10/month and
¥200/year; iOS only reads membership state. See
[WeChat membership operations](../docs/wechat-membership-operations.md) and
[environment example](.env.example). Credentials and live-sales approval are
still required; mock tests do not prove production payment readiness.

## Run

```bash
cd backend
go run ./cmd/server
```

Defaults: `PORT=8080`, `DB_PATH=data/training.db`, `JWT_SECRET=dev-secret-change-me`.

SMS login defaults to mock mode (`SMS_PROVIDER=mock`), which sends nothing and logs
verification codes to the server console: always `666666` in local development, random
in a deployment (production, Vercel or Turso). For production, set `SMS_PROVIDER=aliyun` and configure the
Aliyun SMS authentication credentials below.

| Variable | Required | Description |
|----------|----------|-------------|
| `SMS_PROVIDER` | no | `mock` (default) or `aliyun` |
| `ALIYUN_ACCESS_KEY_ID` | aliyun | Alibaba Cloud access key |
| `ALIYUN_ACCESS_KEY_SECRET` | aliyun | Alibaba Cloud secret |
| `ALIYUN_SMS_SIGN_NAME` | aliyun | System-provided sign name from 号码认证 |
| `ALIYUN_SMS_TEMPLATE_CODE` | aliyun | System-provided template code |

Uploaded avatars are stored in the database (`users.avatar_data`) alongside
training snapshots, so they persist on Turso/Vercel without a writable disk.

On Vercel (or any host without durable disk), set `TURSO_DATABASE_URL` and
`TURSO_AUTH_TOKEN` to use a Turso/libSQL remote database instead of a local file.

## API

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/v1/auth/register` | no | `{username,password}` → `{token,user}` |
| POST | `/api/v1/auth/login` | no | `{username,password}` → `{token,user}` |
| POST | `/api/v1/auth/sms/send` | no | `{phone}` → `{cooldownSeconds}` |
| POST | `/api/v1/auth/sms/verify` | no | `{phone,code}` → `{token,user}` |
| GET | `/api/v1/auth/me` | Bearer | current user |
| PUT | `/api/v1/auth/profile` | Bearer | `{nickname?,avatarUrl?}` → `{user}` |
| POST | `/api/v1/auth/profile/avatar` | Bearer | multipart `avatar` → `{user}` |
| GET | `/api/v1/auth/avatars/:userId` | no | avatar image bytes |
| GET | `/api/v1/sync` | Bearer | `{updatedAt,data}` (`data` null if empty); `304` when `If-None-Match` is current |
| PUT | `/api/v1/sync` | Bearer | `{updatedAt,data,force?}` `409` if the server copy is newer; `data` is `null` in the reply |

## Test

```bash
go test ./...
```
