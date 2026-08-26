package billing

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"regexp"
	"time"
)

type Store struct {
	db          *sql.DB
	environment string
	now         func() time.Time
}

func NewStore(db *sql.DB, environment string, now func() time.Time) *Store {
	return &Store{db, environment, now}
}

var requestKey = regexp.MustCompile(`^[A-Za-z0-9_-]{1,100}$`)

const orderColumns = `id,user_id,plan_id,amount,currency,months,status,environment,code_url,created_at,expires_at`

type scanner interface{ Scan(...any) error }

func scanOrder(row scanner) (Order, error) {
	var o Order
	err := row.Scan(&o.ID, &o.UserID, &o.PlanID, &o.Amount, &o.Currency, &o.Months, &o.Status, &o.Environment, &o.CodeURL, &o.CreatedAt, &o.ExpiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		err = ErrNotFound
	}
	return o, err
}
func (s *Store) CreateOrder(ctx context.Context, uid int64, planID, key string) (Order, error) {
	var plan Plan
	for _, p := range Plans() {
		if p.ID == planID {
			plan = p
		}
	}
	if plan.ID == "" || uid <= 0 || !requestKey.MatchString(key) {
		return Order{}, ErrInvalid
	}
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		return Order{}, err
	}
	id := hex.EncodeToString(random[:])
	now := s.now()
	_, err := s.db.ExecContext(ctx, `INSERT INTO membership_orders(id,user_id,plan_id,amount,currency,months,status,environment,idempotency_key,created_at,expires_at)
 SELECT ?,id,?,?,?,?,'creating',?,?,?,? FROM users WHERE id=? ON CONFLICT(user_id,environment,idempotency_key) DO NOTHING`, id, plan.ID, plan.Amount, plan.Currency, plan.Months, s.environment, key, now.UnixMilli(), now.Add(15*time.Minute).UnixMilli(), uid)
	if err != nil {
		return Order{}, err
	}
	o, err := scanOrder(s.db.QueryRowContext(ctx, `SELECT `+orderColumns+` FROM membership_orders WHERE user_id=? AND environment=? AND idempotency_key=?`, uid, s.environment, key))
	if err == nil && o.PlanID != planID {
		return Order{}, ErrConflict
	}
	return o, err
}
func (s *Store) GetOrder(ctx context.Context, uid int64, id string) (Order, error) {
	return scanOrder(s.db.QueryRowContext(ctx, `SELECT `+orderColumns+` FROM membership_orders WHERE id=? AND user_id=? AND environment=?`, id, uid, s.environment))
}
func (s *Store) ListOrders(ctx context.Context, uid int64, before string, limit int) ([]Order, error) {
	if limit < 1 || limit > 50 {
		return nil, ErrInvalid
	}
	query := `SELECT ` + orderColumns + ` FROM membership_orders WHERE user_id=? AND environment=?`
	args := []any{uid, s.environment}
	if before != "" {
		cursor, err := s.GetOrder(ctx, uid, before)
		if err != nil {
			return nil, ErrInvalid
		}
		query += ` AND (created_at < ? OR (created_at = ? AND id < ?))`
		args = append(args, cursor.CreatedAt, cursor.CreatedAt, cursor.ID)
	}
	query += ` ORDER BY created_at DESC,id DESC LIMIT ?`
	args = append(args, limit)
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	orders := []Order{}
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			return nil, err
		}
		orders = append(orders, o)
	}
	return orders, rows.Err()
}
func (s *Store) GetMembership(ctx context.Context, uid int64) (Membership, error) {
	var expires int64
	err := s.db.QueryRowContext(ctx, `SELECT expires_at FROM memberships WHERE user_id=? AND environment=?`, uid, s.environment).Scan(&expires)
	m := Membership{Status: "none", ServerNow: s.now().UnixMilli(), Environment: s.environment}
	if errors.Is(err, sql.ErrNoRows) {
		return m, nil
	}
	if err != nil {
		return m, err
	}
	m.ExpiresAt = &expires
	m.Status = "expired"
	if expires > m.ServerNow {
		m.Status = "active"
	}
	return m, nil
}
func (s *Store) SetPrepay(ctx context.Context, id, codeURL string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE membership_orders SET code_url=?,status='pending' WHERE id=? AND environment=? AND status='creating'`, codeURL, id, s.environment)
	return err
}
func (s *Store) SetStatus(ctx context.Context, id, status string) error {
	if status != "failed" && status != "closed" {
		return ErrInvalid
	}
	_, err := s.db.ExecContext(ctx, `UPDATE membership_orders SET status=?,code_url='' WHERE id=? AND environment=? AND status IN ('creating','pending')`, status, id, s.environment)
	return err
}
