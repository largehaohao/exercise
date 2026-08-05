# Backend — Daily Training Sync API

Go + Gin + SQLite service for account auth and training-data snapshot sync.

## Run

```bash
cd backend
go run ./cmd/server
```

Defaults: `PORT=8080`, `DB_PATH=data/training.db`, `JWT_SECRET=dev-secret-change-me`.

On Vercel (or any host without durable disk), set `TURSO_DATABASE_URL` and
`TURSO_AUTH_TOKEN` to use a Turso/libSQL remote database instead of a local file.

## API

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/v1/auth/register` | no | `{username,password}` → `{token,user}` |
| POST | `/api/v1/auth/login` | no | `{username,password}` → `{token,user}` |
| GET | `/api/v1/auth/me` | Bearer | current user |
| GET | `/api/v1/sync` | Bearer | `{updatedAt,data}` (`data` null if empty) |
| PUT | `/api/v1/sync` | Bearer | `{updatedAt,data,force?}` LWW; `409` if server newer |

## Test

```bash
go test ./...
```
