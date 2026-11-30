package db

import (
	"database/sql"
	"fmt"
)

func migrateFeatures(db *sql.DB) error {
	statements := []string{
		`CREATE TABLE IF NOT EXISTS wechat_identities (
 realm TEXT NOT NULL, appid TEXT NOT NULL, openid TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id),
 unionid TEXT NOT NULL DEFAULT '', namespace TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(realm,appid,openid), UNIQUE(realm,appid,user_id))`,
		`CREATE TABLE IF NOT EXISTS wechat_auth_sessions (
 state_hash TEXT PRIMARY KEY, challenge TEXT NOT NULL, intent TEXT NOT NULL, user_id INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, consumed_at INTEGER)`,
		`CREATE TABLE IF NOT EXISTS wechat_handoffs (
 ticket_hash TEXT PRIMARY KEY, challenge TEXT NOT NULL, intent TEXT NOT NULL, user_id INTEGER NOT NULL,
 identity_json TEXT NOT NULL, expires_at INTEGER NOT NULL, consumed_at INTEGER)`,
		`CREATE TABLE IF NOT EXISTS membership_orders (
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), plan_id TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), currency TEXT NOT NULL, months INTEGER NOT NULL CHECK(months>0),
 environment TEXT NOT NULL CHECK(environment IN ('mock','live')), status TEXT NOT NULL,
 idempotency_key TEXT NOT NULL, transaction_id TEXT, code_url TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, paid_at INTEGER,
 UNIQUE(user_id,environment,idempotency_key))`,
		`CREATE UNIQUE INDEX IF NOT EXISTS membership_orders_transaction ON membership_orders(environment,transaction_id) WHERE transaction_id IS NOT NULL`,
		`CREATE INDEX IF NOT EXISTS membership_orders_owner ON membership_orders(user_id,environment,created_at DESC,id DESC)`,
		`CREATE TABLE IF NOT EXISTS membership_grants (
 order_id TEXT PRIMARY KEY REFERENCES membership_orders(id), environment TEXT NOT NULL, user_id INTEGER NOT NULL,
 previous_expires_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
		`CREATE TABLE IF NOT EXISTS memberships (
 user_id INTEGER NOT NULL REFERENCES users(id), environment TEXT NOT NULL, expires_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL, PRIMARY KEY(user_id,environment))`,
		`CREATE TABLE IF NOT EXISTS feature_rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)`,
		`CREATE INDEX IF NOT EXISTS feature_rate_limits_window ON feature_rate_limits(window_start)`,
		`CREATE INDEX IF NOT EXISTS wechat_sessions_expiry ON wechat_auth_sessions(expires_at)`,
		`CREATE INDEX IF NOT EXISTS wechat_handoffs_expiry ON wechat_handoffs(expires_at)`,
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, s := range statements {
		if _, err = tx.Exec(s); err != nil {
			return fmt.Errorf("feature migration: %w", err)
		}
	}
	return tx.Commit()
}
