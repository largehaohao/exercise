package billing

import (
	"context"
	"errors"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	"github.com/zhanghao/daily-training/backend/internal/testutil"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func setup(t *testing.T) (*Store, *time.Time) {
	t.Helper()
	d := testutil.OpenDB(t)
	_, err := d.Exec(`INSERT INTO users(id,username,created_at) VALUES(1,'one',1),(2,'two',1)`)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 1, 31, 4, 34, 56, 0, time.UTC)
	return NewStore(d, "live", func() time.Time { return now }), &now
}
func newOrder(t *testing.T, s *Store, key string) Order {
	t.Helper()
	o, err := s.CreateOrder(context.Background(), 1, "monthly", key)
	if err != nil {
		t.Fatal(err)
	}
	return o
}
func payment(o Order) VerifiedPayment {
	return VerifiedPayment{OrderID: o.ID, TransactionID: "txn-" + o.ID, MerchantID: "merchant", AppID: "app", Currency: "CNY", Environment: o.Environment, Total: o.Amount}
}
func TestExtendCalendarBoundaries(t *testing.T) {
	for _, c := range []struct {
		base   string
		months int
		want   string
	}{
		{"2026-01-31T12:34:56+08:00", 1, "2026-02-28T12:34:56+08:00"},
		{"2024-02-29T12:34:56+08:00", 12, "2025-02-28T12:34:56+08:00"},
		{"2026-12-31T12:34:56+08:00", 1, "2027-01-31T12:34:56+08:00"},
	} {
		base, _ := time.Parse(time.RFC3339, c.base)
		if got := Extend(base, c.months).Format(time.RFC3339); got != c.want {
			t.Fatalf("%s != %s", got, c.want)
		}
	}
}
func TestOrdersServerPricingOwnershipAndIdempotency(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	o := newOrder(t, s, "purchase-a")
	same, err := s.CreateOrder(ctx, 1, "monthly", "purchase-a")
	if err != nil || same.ID != o.ID || o.Amount != 1000 {
		t.Fatalf("idempotency: %+v %v", same, err)
	}
	if _, err = s.CreateOrder(ctx, 1, "yearly", "purchase-a"); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	year, err := s.CreateOrder(ctx, 1, "yearly", "purchase-b")
	if err != nil || year.Amount != 20000 || year.Months != 12 {
		t.Fatalf("year: %+v %v", year, err)
	}
	if _, err = s.GetOrder(ctx, 2, o.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal("another account read order")
	}
	mock := NewStore(s.db, "mock", s.now)
	if _, err = mock.GetOrder(ctx, 1, o.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal("environment leaked")
	}
}
func TestSettlementIsAtomicAndIdempotent(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	o := newOrder(t, s, "purchase-a")
	p := payment(o)
	m, err := s.Settle(ctx, p)
	if err != nil {
		t.Fatal(err)
	}
	want, _ := time.Parse(time.RFC3339, "2026-02-28T12:34:56+08:00")
	if m.ExpiresAt == nil || *m.ExpiresAt != want.UnixMilli() {
		t.Fatalf("wrong expiry: %+v", m)
	}
	again, err := s.Settle(ctx, p)
	if err != nil || *again.ExpiresAt != *m.ExpiresAt {
		t.Fatal("duplicate extended membership", err)
	}
	p.TransactionID = "other-transaction"
	if _, err = s.Settle(ctx, p); !errors.Is(err, ErrConflict) {
		t.Fatal("transaction changed", err)
	}
	var grants int
	s.db.QueryRow(`SELECT COUNT(*) FROM membership_grants`).Scan(&grants)
	if grants != 1 {
		t.Fatal(grants)
	}
}
func TestInvalidPaymentsNeverGrant(t *testing.T) {
	for _, field := range []string{"amount", "currency", "environment", "empty transaction"} {
		t.Run(field, func(t *testing.T) {
			s, _ := setup(t)
			o := newOrder(t, s, "a")
			p := payment(o)
			switch field {
			case "amount":
				p.Total = 1
			case "currency":
				p.Currency = "USD"
			case "environment":
				p.Environment = "mock"
			case "empty transaction":
				p.TransactionID = ""
			}
			if _, err := s.Settle(context.Background(), p); err == nil {
				t.Fatal("invalid payment accepted")
			}
			m, _ := s.GetMembership(context.Background(), 1)
			if m.Status != "none" {
				t.Fatal("invalid grant")
			}
		})
	}
}
func TestConcurrentOrdersAccumulateAndExpiredRenewsFromNow(t *testing.T) {
	s, now := setup(t)
	ctx := context.Background()
	a := newOrder(t, s, "a")
	b := newOrder(t, s, "b")
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for _, o := range []Order{a, b} {
		wg.Add(1)
		go func(o Order) { defer wg.Done(); _, err := s.Settle(ctx, payment(o)); results <- err }(o)
	}
	wg.Wait()
	close(results)
	for err := range results {
		if err != nil {
			t.Fatal(err)
		}
	}
	m, _ := s.GetMembership(ctx, 1)
	want, _ := time.Parse(time.RFC3339, "2026-03-28T12:34:56+08:00")
	if *m.ExpiresAt != want.UnixMilli() {
		t.Fatal("lost renewal")
	}
	*now = time.Date(2027, 4, 1, 0, 0, 0, 0, time.UTC)
	m, _ = s.GetMembership(ctx, 1)
	if m.Status != "expired" {
		t.Fatal(m)
	}
	m, err := s.Settle(ctx, payment(newOrder(t, s, "c")))
	if err != nil {
		t.Fatal(err)
	}
	want = time.Date(2027, 5, 1, 0, 0, 0, 0, time.UTC)
	if *m.ExpiresAt != want.UnixMilli() {
		t.Fatal("renewed from past")
	}
}
func TestGrantFailureRollsBackOrderAndMembership(t *testing.T) {
	s, _ := setup(t)
	o := newOrder(t, s, "a")
	_, err := s.db.Exec(`CREATE TRIGGER reject_grants BEFORE INSERT ON membership_grants BEGIN SELECT RAISE(ABORT,'test rejection'); END`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.Settle(context.Background(), payment(o)); err == nil {
		t.Fatal("expected transaction failure")
	}
	saved, _ := s.GetOrder(context.Background(), 1, o.ID)
	m, _ := s.GetMembership(context.Background(), 1)
	if saved.Status != "creating" || m.Status != "none" {
		t.Fatal("partial commit")
	}
}

func TestIndependentConnectionsAndRestartPreserveExactlyOnceGrants(t *testing.T) {
	cfg := config.Config{DBPath: filepath.Join(t.TempDir(), "restart.db")}
	first, err := db.Open(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer first.Close()
	if _, err = first.Exec(`INSERT INTO users(id,username,created_at) VALUES(1,'one',1)`); err != nil {
		t.Fatal(err)
	}
	second, err := db.Open(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	now := func() time.Time { return time.Date(2026, 1, 31, 4, 34, 56, 0, time.UTC) }
	a, b := NewStore(first, "live", now), NewStore(second, "live", now)
	orders := []Order{newOrder(t, a, "a"), newOrder(t, b, "b")}
	start := make(chan struct{})
	results := make(chan error, 4)
	for _, store := range []*Store{a, b} {
		for _, order := range orders {
			go func(s *Store, o Order) { <-start; _, err := s.Settle(context.Background(), payment(o)); results <- err }(store, order)
		}
	}
	close(start)
	for i := 0; i < 4; i++ {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	if err = first.Close(); err != nil {
		t.Fatal(err)
	}
	if err = second.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := db.Open(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	s := NewStore(reopened, "live", now)
	m, err := s.Settle(context.Background(), payment(orders[0]))
	if err != nil {
		t.Fatal(err)
	}
	want, _ := time.Parse(time.RFC3339, "2026-03-28T12:34:56+08:00")
	if m.ExpiresAt == nil || *m.ExpiresAt != want.UnixMilli() {
		t.Fatalf("lost or duplicate renewal after restart: %+v", m)
	}
	third := newOrder(t, s, "c")
	reused := payment(third)
	reused.TransactionID = payment(orders[0]).TransactionID
	if _, err := s.Settle(context.Background(), reused); !errors.Is(err, ErrConflict) {
		t.Fatalf("reused transaction accepted: %v", err)
	}
	var grants int
	if err := reopened.QueryRow(`SELECT COUNT(*) FROM membership_grants`).Scan(&grants); err != nil || grants != 2 {
		t.Fatalf("grants=%d err=%v", grants, err)
	}
}
