package features

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/billing"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	trainingsync "github.com/zhanghao/daily-training/backend/internal/sync"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLocalAccountBindLoginAndPurchaseEndToEnd(t *testing.T) {
	t.Setenv("VERCEL", "")
	path := filepath.Join(t.TempDir(), "isolated-mock.db")
	cfg := config.Config{DBPath: path, Features: config.FeatureConfig{AppEnv: "development", AllowMock: true, WechatMode: "mock", PaymentMode: "mock", ListenHost: "127.0.0.1", DevelopmentDBPath: path, WebOrigin: "http://localhost:5173", SalesEnabled: true}}
	d, err := db.Open(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	tokens := auth.NewTokenManager("test-only")
	r := gin.New()
	_ = r.SetTrustedProxies(nil)
	v1 := r.Group("/api/v1")
	a := auth.NewHandlers(auth.NewStore(d), tokens)
	v1.POST("/auth/register", a.Register)
	v1.PUT("/sync", a.Middleware(), trainingsync.NewHandlers(trainingsync.NewStore(d)).Put)
	if _, err = Register(v1, d, tokens, cfg); err != nil {
		t.Fatal(err)
	}
	call := func(method, path, body, token string) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		r.ServeHTTP(w, req)
		return w
	}
	w := call("POST", "/api/v1/auth/register", `{"username":"existing","password":"secret123"}`, "")
	if w.Code != 201 {
		t.Fatal(w.Body.String())
	}
	var logged struct {
		User  auth.User `json:"user"`
		Token string    `json:"token"`
	}
	if err = json.Unmarshal(w.Body.Bytes(), &logged); err != nil {
		t.Fatal(err)
	}
	verifier := strings.Repeat("a", 64)
	sum := sha256.Sum256([]byte(verifier))
	challenge := hex.EncodeToString(sum[:])
	authorize := func(intent, token string) string {
		t.Helper()
		w := call("POST", "/api/v1/auth/wechat/start", `{"intent":"`+intent+`","challenge":"`+challenge+`"}`, token)
		if w.Code != 200 {
			t.Fatal(w.Body.String())
		}
		var start struct {
			URL string `json:"url"`
		}
		json.Unmarshal(w.Body.Bytes(), &start)
		u, _ := url.Parse(start.URL)
		w = call("GET", "/api/v1/auth/wechat/callback?code=local-demo-confirmed&state="+u.Query().Get("state"), "", "")
		if w.Code != 303 {
			t.Fatal(w.Body.String())
		}
		redirect, _ := url.Parse(w.Header().Get("Location"))
		return strings.TrimPrefix(redirect.Fragment, "wechat_ticket=")
	}
	bindTicket := authorize("bind", logged.Token)
	w = call("POST", "/api/v1/auth/wechat/preview", `{"ticket":"`+bindTicket+`","verifier":"`+verifier+`","intent":"bind"}`, logged.Token)
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	w = call("POST", "/api/v1/auth/wechat/exchange", `{"ticket":"`+bindTicket+`","verifier":"`+verifier+`","intent":"bind","confirm":true}`, logged.Token)
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	loginTicket := authorize("login", "")
	w = call("POST", "/api/v1/auth/wechat/exchange", `{"ticket":"`+loginTicket+`","verifier":"`+verifier+`","intent":"login"}`, "")
	var viaWechat struct {
		User  auth.User `json:"user"`
		Token string    `json:"token"`
	}
	json.Unmarshal(w.Body.Bytes(), &viaWechat)
	if w.Code != 200 || viaWechat.User.ID != logged.User.ID || viaWechat.Token == "" {
		t.Fatal("did not resolve original account", w.Body.String())
	}
	w = call("POST", "/api/v1/billing/orders", `{"planId":"yearly","idempotencyKey":"buy-year"}`, viaWechat.Token)
	var order billing.Order
	json.Unmarshal(w.Body.Bytes(), &order)
	if w.Code != 201 || order.Amount != 20000 {
		t.Fatal(w.Body.String())
	}
	for i := 0; i < 2; i++ {
		w = call("POST", "/api/v1/billing/orders/"+order.ID+"/mock-confirm", `{}`, viaWechat.Token)
		if w.Code != 200 {
			t.Fatal(w.Body.String())
		}
	}
	var count int
	d.QueryRow(`SELECT COUNT(*) FROM membership_grants`).Scan(&count)
	if count != 1 {
		t.Fatal("duplicate grant")
	}
	w = call("GET", "/api/v1/membership", "", viaWechat.Token)
	var m billing.Membership
	json.Unmarshal(w.Body.Bytes(), &m)
	if w.Code != 200 || m.Status != "active" || m.Environment != "mock" {
		t.Fatal(w.Body.String())
	}
	expiry := *m.ExpiresAt
	w = call("PUT", "/api/v1/sync", `{"updatedAt":1,"data":{"categories":[],"exercises":[],"sessions":[],"sessionItems":[],"templates":[],"membership":{"status":"none"}},"force":true}`, viaWechat.Token)
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	w = call("GET", "/api/v1/membership", "", viaWechat.Token)
	json.Unmarshal(w.Body.Bytes(), &m)
	if m.Status != "active" || m.ExpiresAt == nil || *m.ExpiresAt != expiry {
		t.Fatal("snapshot changed membership", w.Body.String())
	}
	other, err := tokens.Issue(auth.User{ID: logged.User.ID + 1})
	if err != nil {
		t.Fatal(err)
	}
	if w := call("GET", "/api/v1/billing/orders/"+order.ID, "", other); w.Code != 404 {
		t.Fatal("other user read order", w.Code)
	}
	// Advance only the persisted expiry in this isolated fixture, not wall-clock time.
	if _, err = d.Exec(`UPDATE memberships SET expires_at=? WHERE user_id=? AND environment='mock'`, time.Now().Add(-time.Second).UnixMilli(), logged.User.ID); err != nil {
		t.Fatal(err)
	}
	w = call("GET", "/api/v1/membership", "", viaWechat.Token)
	json.Unmarshal(w.Body.Bytes(), &m)
	if w.Code != 200 || m.Status != "expired" {
		t.Fatal("expired membership", w.Body.String())
	}
}
