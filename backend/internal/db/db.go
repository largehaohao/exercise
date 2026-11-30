package db

import (
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/zhanghao/daily-training/backend/internal/config"

	_ "github.com/tursodatabase/libsql-client-go/libsql"
	_ "modernc.org/sqlite"
)

func Open(cfg config.Config) (*sql.DB, error) {
	if cfg.UseTurso() {
		return openTurso(cfg.TursoDatabaseURL, cfg.TursoAuthToken)
	}
	return openLocal(cfg.DBPath)
}

func openTurso(databaseURL, authToken string) (*sql.DB, error) {
	dsn, err := tursoDSN(databaseURL, authToken)
	if err != nil {
		return nil, err
	}
	sqlDB, err := sql.Open("libsql", dsn)
	if err != nil {
		return nil, fmt.Errorf("open turso: %w", err)
	}
	// Turso/libSQL is a remote HTTP/WS database; allow concurrent connections
	// instead of serializing all requests behind a single connection.
	sqlDB.SetMaxOpenConns(10)
	sqlDB.SetMaxIdleConns(5)
	sqlDB.SetConnMaxLifetime(5 * time.Minute)
	if err := sqlDB.Ping(); err != nil {
		_ = sqlDB.Close()
		return nil, fmt.Errorf("ping turso: %w", err)
	}
	if err := migrate(sqlDB); err != nil {
		_ = sqlDB.Close()
		return nil, err
	}
	return sqlDB, nil
}

func tursoDSN(databaseURL, authToken string) (string, error) {
	if authToken == "" {
		return "", fmt.Errorf("TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL is set")
	}
	u, err := url.Parse(databaseURL)
	if err != nil {
		return "", fmt.Errorf("parse TURSO_DATABASE_URL: %w", err)
	}
	q := u.Query()
	if q.Get("authToken") == "" {
		q.Set("authToken", authToken)
		u.RawQuery = q.Encode()
	}
	return u.String(), nil
}

func openLocal(path string) (*sql.DB, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, fmt.Errorf("create db dir: %w", err)
	}
	sqlDB, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	sqlDB.SetMaxOpenConns(1)
	if err := sqlDB.Ping(); err != nil {
		_ = sqlDB.Close()
		return nil, fmt.Errorf("ping sqlite: %w", err)
	}
	for _, pragma := range []string{
		`PRAGMA journal_mode = WAL`,
		`PRAGMA busy_timeout = 5000`,
		`PRAGMA synchronous = NORMAL`,
		`PRAGMA foreign_keys = ON`,
	} {
		if _, err := sqlDB.Exec(pragma); err != nil {
			_ = sqlDB.Close()
			return nil, fmt.Errorf("sqlite pragma (%s): %w", pragma, err)
		}
	}
	if err := migrate(sqlDB); err != nil {
		_ = sqlDB.Close()
		return nil, err
	}
	return sqlDB, nil
}

func migrate(db *sql.DB) error {
	_, err := db.Exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT,
  phone TEXT,
  nickname TEXT,
  avatar_url TEXT,
  avatar_data BLOB,
  avatar_content_type TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS training_snapshots (
  user_id INTEGER PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sms_codes (
  phone TEXT PRIMARY KEY,
  code_hash TEXT,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_sent_at INTEGER NOT NULL,
  daily_sent_count INTEGER NOT NULL DEFAULT 0,
  daily_sent_date TEXT NOT NULL DEFAULT ''
);
`)
	if err != nil {
		return fmt.Errorf("migrate: %w", err)
	}
	if err := migrateLegacyUsers(db); err != nil {
		return err
	}
	return migrateFeatures(db)
}

// migrateLegacyUsers upgrades databases created before SMS login support.
func migrateLegacyUsers(db *sql.DB) error {
	var version int
	if err := db.QueryRow(`PRAGMA user_version`).Scan(&version); err == nil && version >= 1 {
		return nil
	}
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN phone TEXT`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN nickname TEXT`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN avatar_url TEXT`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN avatar_data BLOB`)
	_, _ = db.Exec(`ALTER TABLE users ADD COLUMN avatar_content_type TEXT`)
	_, _ = db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL`)
	_, _ = db.Exec(`PRAGMA user_version = 1`)
	return nil
}

// DriverLabel is for startup logs only.
func DriverLabel(cfg config.Config) string {
	if cfg.UseTurso() {
		host := cfg.TursoDatabaseURL
		if u, err := url.Parse(cfg.TursoDatabaseURL); err == nil && u.Host != "" {
			host = u.Host
		}
		return "turso:" + strings.TrimPrefix(host, "libsql://")
	}
	return "sqlite:" + cfg.DBPath
}
