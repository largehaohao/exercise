package billing

import (
	"context"
	"errors"
	"net/http"
)

var (
	ErrInvalid     = errors.New("invalid billing request")
	ErrNotFound    = errors.New("order not found")
	ErrConflict    = errors.New("conflicting order or transaction")
	ErrUnavailable = errors.New("payment unavailable")
	ErrRateLimited = errors.New("refresh rate limited")
)

type Plan struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Amount   int64  `json:"amount"`
	Currency string `json:"currency"`
	Months   int    `json:"months"`
}
type Membership struct {
	Status      string `json:"status"`
	ExpiresAt   *int64 `json:"expiresAt"`
	ServerNow   int64  `json:"serverNow"`
	Environment string `json:"environment"`
}
type Order struct {
	ID          string `json:"id"`
	UserID      int64  `json:"-"`
	PlanID      string `json:"planId"`
	Amount      int64  `json:"amount"`
	Currency    string `json:"currency"`
	Months      int    `json:"months"`
	Status      string `json:"status"`
	Environment string `json:"environment"`
	CodeURL     string `json:"codeUrl,omitempty"`
	CreatedAt   int64  `json:"createdAt"`
	ExpiresAt   int64  `json:"expiresAt"`
}
type VerifiedPayment struct {
	OrderID, TransactionID, MerchantID, AppID, Currency, Environment string
	Total                                                            int64
}
type PaymentResult struct {
	Status  string
	Payment *VerifiedPayment
}
type Gateway interface {
	Prepay(context.Context, Order) (string, error)
	Query(context.Context, Order) (PaymentResult, error)
	Close(context.Context, Order) error
	Verify(*http.Request) (VerifiedPayment, error)
}
