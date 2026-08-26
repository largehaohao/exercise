package billing

import (
	"context"
	"net/http"
	"time"
)

type mockGateway struct{}

func NewMockGateway(_ func() time.Time) Gateway                   { return mockGateway{} }
func (mockGateway) Prepay(context.Context, Order) (string, error) { return "mock://local-payment", nil }
func (mockGateway) Query(context.Context, Order) (PaymentResult, error) {
	return PaymentResult{Status: "pending"}, nil
}
func (mockGateway) Close(context.Context, Order) error { return nil }
func (mockGateway) Verify(*http.Request) (VerifiedPayment, error) {
	return VerifiedPayment{}, ErrInvalid
}
