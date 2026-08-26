package billing

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"
)

type fakeGateway struct {
	query        PaymentResult
	prepayErr    error
	queryErr     error
	notification VerifiedPayment
	verifyErr    error
}

func (g *fakeGateway) Prepay(context.Context, Order) (string, error) {
	return "weixin://wxpay/test", g.prepayErr
}
func (g *fakeGateway) Query(context.Context, Order) (PaymentResult, error) {
	return g.query, g.queryErr
}
func (g *fakeGateway) Close(context.Context, Order) error { return nil }
func (g *fakeGateway) Verify(*http.Request) (VerifiedPayment, error) {
	return g.notification, g.verifyErr
}
func TestPrepayTimeoutRetainsOrderAndRefreshSettles(t *testing.T) {
	s, now := setup(t)
	g := &fakeGateway{prepayErr: errors.New("timeout")}
	svc := NewService(s, g, "merchant", "app", s.now)
	ctx := context.Background()
	o, err := svc.Create(ctx, 1, "monthly", "purchase-a")
	if err != nil || o.Status != "creating" {
		t.Fatalf("lost ambiguous order: %+v %v", o, err)
	}
	same, err := svc.Create(ctx, 1, "monthly", "purchase-a")
	if err != nil || same.ID != o.ID {
		t.Fatal("changed order id")
	}
	p := payment(o)
	g.query = PaymentResult{Status: "paid", Payment: &p}
	*now = now.Add(4 * time.Second)
	paid, err := svc.Refresh(ctx, 1, o.ID)
	if err != nil || paid.Status != "paid" {
		t.Fatal(paid, err)
	}
	if _, err = svc.Refresh(ctx, 2, o.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal("other user queried order")
	}
}
func TestNotifyChecksMerchantAndLateSuccess(t *testing.T) {
	s, _ := setup(t)
	o := newOrder(t, s, "a")
	p := payment(o)
	g := &fakeGateway{notification: p}
	svc := NewService(s, g, "merchant", "app", s.now)
	r, _ := http.NewRequest("POST", "http://localhost/notify", nil)
	g.notification.MerchantID = "other"
	if svc.Notify(r) == nil {
		t.Fatal("wrong merchant accepted")
	}
	g.notification = p
	s.SetStatus(context.Background(), o.ID, "closed")
	if svc.Notify(r) == nil {
		t.Fatal("late success accepted without query")
	}
	g.query = PaymentResult{Status: "paid", Payment: &p}
	if err := svc.Notify(r); err != nil {
		t.Fatal(err)
	}
	if err := svc.Notify(r); err != nil {
		t.Fatal("duplicate rejected", err)
	}
}

func TestRefreshRetriesUncreatedRemoteOrderUsingSameID(t *testing.T) {
	s, _ := setup(t)
	g := &fakeGateway{prepayErr: errors.New("timeout")}
	svc := NewService(s, g, "merchant", "app", s.now)
	o, err := svc.Create(context.Background(), 1, "monthly", "retry")
	if err != nil {
		t.Fatal(err)
	}
	g.prepayErr = nil
	g.queryErr = ErrNotFound
	resumed, err := svc.Refresh(context.Background(), 1, o.ID)
	if err != nil || resumed.ID != o.ID || resumed.Status != "pending" {
		t.Fatalf("did not resume original order: %+v %v", resumed, err)
	}
}
