package billing

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"
)

func (s *Store) Settle(ctx context.Context, p VerifiedPayment) (Membership, error) {
	if p.Environment != s.environment || p.TransactionID == "" || len(p.TransactionID) > 128 || p.Currency != "CNY" || p.Total <= 0 {
		return Membership{}, ErrInvalid
	}
	var uid int64
	var err error
	for attempt := 0; attempt < 5; attempt++ {
		uid, err = s.settleOnce(ctx, p)
		if err == nil {
			return s.GetMembership(ctx, uid)
		}
		if !strings.Contains(err.Error(), "SQLITE_BUSY") && !strings.Contains(err.Error(), "database is locked") {
			return Membership{}, err
		}
		select {
		case <-ctx.Done():
			return Membership{}, ctx.Err()
		case <-time.After(time.Duration(attempt+1) * 10 * time.Millisecond):
		}
	}
	return Membership{}, err
}
func (s *Store) settleOnce(ctx context.Context, p VerifiedPayment) (int64, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	// Acquire the SQLite write lock before reading expiry; no stale read-to-write upgrade.
	if _, err = tx.ExecContext(ctx, `UPDATE membership_orders SET status=status WHERE id=? AND environment=?`, p.OrderID, s.environment); err != nil {
		return 0, err
	}
	o, err := scanOrder(tx.QueryRowContext(ctx, `SELECT `+orderColumns+` FROM membership_orders WHERE id=? AND environment=?`, p.OrderID, s.environment))
	if err != nil {
		return 0, err
	}
	if o.Amount != p.Total || o.Currency != p.Currency {
		return 0, ErrInvalid
	}
	var previousTransaction sql.NullString
	if err = tx.QueryRowContext(ctx, `SELECT transaction_id FROM membership_orders WHERE id=?`, o.ID).Scan(&previousTransaction); err != nil {
		return 0, err
	}
	if o.Status == "paid" {
		if !previousTransaction.Valid || previousTransaction.String != p.TransactionID {
			return 0, ErrConflict
		}
		return o.UserID, tx.Commit()
	}
	var reused int
	if err = tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM membership_orders WHERE environment=? AND transaction_id=? AND id<>?`, s.environment, p.TransactionID, o.ID).Scan(&reused); err != nil {
		return 0, err
	}
	if reused > 0 {
		return 0, ErrConflict
	}
	var previous int64
	err = tx.QueryRowContext(ctx, `SELECT expires_at FROM memberships WHERE user_id=? AND environment=?`, o.UserID, s.environment).Scan(&previous)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	now := s.now().UnixMilli()
	base := max(previous, now)
	expiry := Extend(time.UnixMilli(base), o.Months).UnixMilli()
	_, err = tx.ExecContext(ctx, `UPDATE membership_orders SET status='paid',transaction_id=?,paid_at=?,code_url='' WHERE id=?`, p.TransactionID, now, o.ID)
	if err != nil {
		return 0, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO membership_grants(order_id,environment,user_id,previous_expires_at,expires_at,created_at) VALUES(?,?,?,?,?,?)`, o.ID, s.environment, o.UserID, previous, expiry, now)
	if err != nil {
		return 0, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO memberships(user_id,environment,expires_at,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,environment) DO UPDATE SET expires_at=excluded.expires_at,updated_at=excluded.updated_at`, o.UserID, s.environment, expiry, now)
	if err != nil {
		return 0, err
	}
	return o.UserID, tx.Commit()
}
