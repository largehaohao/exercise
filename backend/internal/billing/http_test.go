package billing

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHTTPProtectsSalesOwnershipAndMock(t *testing.T) {
	s, _ := setup(t)
	s.environment = "mock"
	tokens := auth.NewTokenManager("test")
	token, _ := tokens.Issue(auth.User{ID: 1})
	other, _ := tokens.Issue(auth.User{ID: 2})
	r := gin.New()
	cfg := config.FeatureConfig{PaymentMode: "mock"}
	svc := NewService(s, NewMockGateway(s.now), "mock-merchant", "mock-app", s.now)
	NewHandlers(svc, tokens, cfg).Register(r.Group("/api/v1"))
	request := func(router *gin.Engine, method, path, body, token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	body := `{"planId":"monthly","idempotencyKey":"purchase-a"}`
	if got := request(r, "POST", "/api/v1/billing/orders", body, "").Code; got != 401 {
		t.Fatal(got)
	}
	if got := request(r, "POST", "/api/v1/billing/orders", body, token).Code; got != 503 {
		t.Fatal(got)
	}
	var count int
	s.db.QueryRow(`SELECT COUNT(*) FROM membership_orders`).Scan(&count)
	if count != 0 {
		t.Fatal("sales disabled created order")
	}
	r = gin.New()
	cfg.SalesEnabled = true
	NewHandlers(svc, tokens, cfg).Register(r.Group("/api/v1"))
	if got := request(r, "POST", "/api/v1/billing/orders", `{"planId":"monthly","idempotencyKey":"a","amount":1}`, token).Code; got != 400 {
		t.Fatal(got)
	}
	w := request(r, "POST", "/api/v1/billing/orders", body, token)
	var o Order
	json.Unmarshal(w.Body.Bytes(), &o)
	if w.Code != 201 || o.Amount != 1000 || o.Status != "pending" {
		t.Fatalf("%d %s", w.Code, w.Body.String())
	}
	path := "/api/v1/billing/orders/" + o.ID
	if got := request(r, "GET", path, "", other).Code; got != 404 {
		t.Fatal(got)
	}
	if got := request(r, "POST", path+"/mock-confirm", "{}", other).Code; got != 404 {
		t.Fatal(got)
	}
	if got := request(r, "POST", path+"/mock-confirm", "{}", token).Code; got != 200 {
		t.Fatal(got)
	}
	if got := request(r, "POST", "/api/v1/billing/wechat/notify", `{}`, "").Code; got == 200 || got == 204 {
		t.Fatal("mock accepted real notify")
	}
	r = gin.New()
	NewHandlers(svc, tokens, config.FeatureConfig{}).Register(r.Group("/api/v1"))
	if got := request(r, "POST", path+"/mock-confirm", "{}", token).Code; got != 404 {
		t.Fatal("production mock route", got)
	}
}
