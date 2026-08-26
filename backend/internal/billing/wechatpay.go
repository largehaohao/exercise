package billing

import (
	"bytes"
	"context"
	"crypto/rsa"
	"encoding/json"
	"errors"
	"github.com/wechatpay-apiv3/wechatpay-go/core"
	"github.com/wechatpay-apiv3/wechatpay-go/core/auth/verifiers"
	"github.com/wechatpay-apiv3/wechatpay-go/core/notify"
	"github.com/wechatpay-apiv3/wechatpay-go/core/option"
	"github.com/wechatpay-apiv3/wechatpay-go/services/payments"
	"github.com/wechatpay-apiv3/wechatpay-go/services/payments/native"
	"github.com/wechatpay-apiv3/wechatpay-go/utils"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type wechatGateway struct {
	api     *native.NativeApiService
	handler *notify.Handler
	cfg     config.FeatureConfig
}

func NewWechatGateway(cfg config.FeatureConfig) (Gateway, error) {
	key, err := utils.LoadPrivateKeyWithPath(cfg.MerchantPrivateKey)
	if err != nil {
		return nil, ErrUnavailable
	}
	pub, err := utils.LoadPublicKeyWithPath(cfg.PayPublicKey)
	if err != nil {
		return nil, ErrUnavailable
	}
	return newWechatGateway(cfg, key, pub, &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }})
}
func newWechatGateway(cfg config.FeatureConfig, key *rsa.PrivateKey, pub *rsa.PublicKey, httpClient *http.Client) (*wechatGateway, error) {
	client, err := core.NewClient(context.Background(), option.WithWechatPayPublicKeyAuthCipher(cfg.MerchantID, cfg.MerchantSerial, key, cfg.PayPublicKeyID, pub), option.WithHTTPClient(httpClient))
	if err != nil {
		return nil, ErrUnavailable
	}
	handler, err := notify.NewRSANotifyHandler(cfg.APIv3Key, verifiers.NewSHA256WithRSAPubkeyVerifier(cfg.PayPublicKeyID, *pub))
	if err != nil {
		return nil, ErrUnavailable
	}
	return &wechatGateway{api: &native.NativeApiService{Client: client}, handler: handler, cfg: cfg}, nil
}
func (g *wechatGateway) Prepay(ctx context.Context, o Order) (string, error) {
	expires := time.UnixMilli(o.ExpiresAt)
	description := "训练账号月会员"
	if o.Months == 12 {
		description = "训练账号年会员"
	}
	res, _, err := g.api.Prepay(ctx, native.PrepayRequest{Appid: core.String(g.cfg.PayAppID), Mchid: core.String(g.cfg.MerchantID), OutTradeNo: core.String(o.ID), Description: core.String(description), TimeExpire: &expires, NotifyUrl: core.String(g.cfg.PayNotifyURL), Amount: &native.Amount{Total: core.Int64(o.Amount), Currency: core.String(o.Currency)}})
	if err != nil || res == nil || res.CodeUrl == nil || !strings.HasPrefix(*res.CodeUrl, "weixin://wxpay/") {
		return "", ErrUnavailable
	}
	return *res.CodeUrl, nil
}
func (g *wechatGateway) Query(ctx context.Context, o Order) (PaymentResult, error) {
	t, _, err := g.api.QueryOrderByOutTradeNo(ctx, native.QueryOrderByOutTradeNoRequest{Mchid: core.String(g.cfg.MerchantID), OutTradeNo: core.String(o.ID)})
	if err != nil {
		var apiErr *core.APIError
		if errors.As(err, &apiErr) && apiErr.Code == "ORDER_NOT_EXIST" {
			return PaymentResult{}, ErrNotFound
		}
		return PaymentResult{}, ErrUnavailable
	}
	if t == nil || value(t.OutTradeNo) != o.ID || value(t.Mchid) != g.cfg.MerchantID || value(t.Appid) != g.cfg.PayAppID {
		return PaymentResult{}, ErrInvalid
	}
	switch value(t.TradeState) {
	case "SUCCESS":
		p, err := transaction(t)
		return PaymentResult{Status: "paid", Payment: &p}, err
	case "NOTPAY", "USERPAYING":
		return PaymentResult{Status: "pending"}, nil
	case "CLOSED", "REVOKED":
		return PaymentResult{Status: "closed"}, nil
	case "PAYERROR":
		return PaymentResult{Status: "failed"}, nil
	default:
		return PaymentResult{}, ErrUnavailable
	}
}
func (g *wechatGateway) Close(ctx context.Context, o Order) error {
	_, err := g.api.CloseOrder(ctx, native.CloseOrderRequest{Mchid: core.String(g.cfg.MerchantID), OutTradeNo: core.String(o.ID)})
	if err != nil {
		return ErrUnavailable
	}
	return nil
}
func (g *wechatGateway) Verify(r *http.Request) (VerifiedPayment, error) {
	body, err := io.ReadAll(io.LimitReader(r.Body, (1<<20)+1))
	if err != nil || len(body) > 1<<20 {
		return VerifiedPayment{}, ErrInvalid
	}
	r.Body.Close()
	r.Body = io.NopCloser(bytes.NewReader(body))
	stamp, err := strconv.ParseInt(r.Header.Get("Wechatpay-Timestamp"), 10, 64)
	now := time.Now().Unix()
	if err != nil || stamp < now-300 || stamp > now+300 {
		return VerifiedPayment{}, ErrInvalid
	}
	// The SDK's AES-GCM Open panics for malformed nonce lengths. Bound before calling it.
	var envelope struct {
		Resource struct {
			Nonce string `json:"nonce"`
		} `json:"resource"`
	}
	if json.Unmarshal(body, &envelope) != nil || len(envelope.Resource.Nonce) != 12 {
		return VerifiedPayment{}, ErrInvalid
	}
	var t payments.Transaction
	event, err := g.handler.ParseNotifyRequest(r.Context(), r, &t)
	if err != nil || event.EventType != "TRANSACTION.SUCCESS" {
		return VerifiedPayment{}, ErrInvalid
	}
	return transaction(&t)
}
func transaction(t *payments.Transaction) (VerifiedPayment, error) {
	if t == nil || value(t.TradeState) != "SUCCESS" || value(t.TradeType) != "NATIVE" || t.Amount == nil || t.Amount.Total == nil || value(t.OutTradeNo) == "" || value(t.TransactionId) == "" {
		return VerifiedPayment{}, ErrInvalid
	}
	return VerifiedPayment{OrderID: value(t.OutTradeNo), TransactionID: value(t.TransactionId), MerchantID: value(t.Mchid), AppID: value(t.Appid), Currency: value(t.Amount.Currency), Environment: "live", Total: *t.Amount.Total}, nil
}
func value(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}
