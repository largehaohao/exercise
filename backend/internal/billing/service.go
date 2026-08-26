package billing

import (
	"context"
	"errors"
	"github.com/zhanghao/daily-training/backend/internal/httpguard"
	"net/http"
	"time"
)

type Service struct {
	store             *Store
	gateway           Gateway
	merchantID, appID string
	now               func() time.Time
}

func NewService(s *Store, g Gateway, merchantID, appID string, now func() time.Time) *Service {
	return &Service{s, g, merchantID, appID, now}
}
func (s *Service) Create(ctx context.Context, uid int64, planID, key string) (Order, error) {
	if s.gateway == nil {
		return Order{}, ErrUnavailable
	}
	o, err := s.store.CreateOrder(ctx, uid, planID, key)
	if err != nil {
		return o, err
	}
	if o.Status != "creating" || o.ExpiresAt <= s.now().UnixMilli() {
		return o, nil
	}
	code, err := s.gateway.Prepay(ctx, o)
	// Unknown remote results retain the persisted ID for safe reconciliation/retry.
	if err != nil {
		return o, nil
	}
	if code == "" {
		return o, nil
	}
	if err = s.store.SetPrepay(ctx, o.ID, code); err != nil {
		return o, err
	}
	return s.store.GetOrder(ctx, uid, o.ID)
}
func (s *Service) confirm(ctx context.Context, p VerifiedPayment) error {
	if p.MerchantID != s.merchantID || p.AppID != s.appID || p.Environment != s.store.environment {
		return ErrInvalid
	}
	_, err := s.store.Settle(ctx, p)
	return err
}
func (s *Service) Refresh(ctx context.Context, uid int64, id string) (Order, error) {
	o, err := s.store.GetOrder(ctx, uid, id)
	if err != nil {
		return o, err
	}
	if o.Status == "paid" {
		return o, nil
	}
	if s.gateway == nil {
		return o, ErrUnavailable
	}
	allowed, err := httpguard.Allow(ctx, s.store.db, "payment-refresh:"+s.store.environment+":"+id, 1, 3*time.Second, s.now())
	if err != nil {
		return o, err
	}
	if !allowed {
		return o, ErrRateLimited
	}
	result, err := s.gateway.Query(ctx, o)
	if errors.Is(err, ErrNotFound) {
		if o.ExpiresAt <= s.now().UnixMilli() {
			err = s.store.SetStatus(ctx, id, "failed")
			if err != nil {
				return o, err
			}
			return s.store.GetOrder(ctx, uid, id)
		}
		if o.Status == "creating" {
			code, prepayErr := s.gateway.Prepay(ctx, o)
			if prepayErr != nil || code == "" {
				return o, ErrUnavailable
			}
			if err := s.store.SetPrepay(ctx, id, code); err != nil {
				return o, err
			}
			return s.store.GetOrder(ctx, uid, id)
		}
		return o, nil
	}
	if err != nil {
		return o, ErrUnavailable
	}
	if err = s.applyQuery(ctx, o, result); err != nil {
		return o, err
	}
	return s.store.GetOrder(ctx, uid, id)
}
func (s *Service) applyQuery(ctx context.Context, o Order, r PaymentResult) error {
	switch r.Status {
	case "paid":
		if r.Payment == nil || r.Payment.OrderID != o.ID {
			return ErrInvalid
		}
		return s.confirm(ctx, *r.Payment)
	case "closed":
		return s.store.SetStatus(ctx, o.ID, "closed")
	case "failed":
		return s.store.SetStatus(ctx, o.ID, "failed")
	case "pending":
		if o.ExpiresAt <= s.now().UnixMilli() {
			if err := s.gateway.Close(ctx, o); err != nil {
				return ErrUnavailable
			}
			return s.store.SetStatus(ctx, o.ID, "closed")
		}
	default:
		return ErrUnavailable
	}
	return nil
}
func (s *Service) Notify(r *http.Request) error {
	if s.gateway == nil {
		return ErrUnavailable
	}
	p, err := s.gateway.Verify(r)
	if err != nil {
		return err
	}
	if p.MerchantID != s.merchantID || p.AppID != s.appID || p.Environment != s.store.environment {
		return ErrInvalid
	}
	o, err := scanOrder(s.store.db.QueryRowContext(r.Context(), `SELECT `+orderColumns+` FROM membership_orders WHERE id=? AND environment=?`, p.OrderID, s.store.environment))
	if err != nil {
		return err
	}
	if o.Status == "closed" || o.Status == "failed" {
		result, err := s.gateway.Query(r.Context(), o)
		if err != nil {
			return ErrUnavailable
		}
		if result.Status != "paid" || result.Payment == nil || *result.Payment != p {
			return ErrInvalid
		}
	}
	return s.confirm(r.Context(), p)
}
func (s *Service) MockConfirm(ctx context.Context, uid int64, id string) (Order, error) {
	if _, ok := s.gateway.(mockGateway); !ok || s.store.environment != "mock" {
		return Order{}, ErrUnavailable
	}
	o, err := s.store.GetOrder(ctx, uid, id)
	if err != nil {
		return o, err
	}
	if o.Status == "paid" {
		return o, nil
	}
	if o.Status != "pending" || o.ExpiresAt <= s.now().UnixMilli() {
		return o, ErrInvalid
	}
	err = s.confirm(ctx, VerifiedPayment{OrderID: id, TransactionID: "mock-" + id, MerchantID: s.merchantID, AppID: s.appID, Currency: o.Currency, Environment: "mock", Total: o.Amount})
	if err != nil {
		return o, err
	}
	return s.store.GetOrder(ctx, uid, id)
}
