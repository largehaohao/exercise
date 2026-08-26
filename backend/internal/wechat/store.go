package wechat

import (
	"context"
	"database/sql"
	"time"
)

type Store struct {
	db  *sql.DB
	now func() time.Time
}

func NewStore(db *sql.DB, now func() time.Time) *Store { return &Store{db: db, now: now} }
func (s *Store) Linked(ctx context.Context, uid int64, realm string) (bool, error) {
	var n int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM wechat_identities WHERE user_id=? AND realm=?`, uid, realm).Scan(&n)
	return n > 0, err
}
func (s *Store) cleanup(ctx context.Context) error {
	for _, table := range []string{"wechat_auth_sessions", "wechat_handoffs"} {
		if _, err := s.db.ExecContext(ctx, "DELETE FROM "+table+" WHERE expires_at < ?", s.now().Add(-time.Hour).UnixMilli()); err != nil {
			return err
		}
	}
	return nil
}
