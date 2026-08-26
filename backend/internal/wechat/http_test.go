package wechat

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoutesRejectAnonymousBindingAndSafeCallback(t *testing.T) {
	svc, store, _ := setup(t)
	r := gin.New()
	h := NewHandlers(svc, auth.NewTokenManager("test"), config.FeatureConfig{WechatMode: "mock", WebOrigin: "http://localhost:5173"})
	h.Register(r.Group("/api/v1"))
	req := httptest.NewRequest("POST", "/api/v1/auth/wechat/start", strings.NewReader(`{"intent":"bind","challenge":"`+hash(verifier)+`"}`))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != 401 {
		t.Fatalf("anonymous bind status=%d", w.Code)
	}
	state := start(t, svc, "login", 0)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/auth/wechat/callback?code=a&state="+state, nil))
	if w.Code != 303 || !strings.HasPrefix(w.Header().Get("Location"), "http://localhost:5173/#wechat_ticket=") {
		t.Fatalf("unsafe callback: %d %s", w.Code, w.Header().Get("Location"))
	}
	if strings.Contains(w.Header().Get("Location"), "token") {
		t.Fatal("JWT in URL")
	}
	var count int
	store.db.QueryRow(`SELECT COUNT(*) FROM users`).Scan(&count)
	if count != 0 {
		t.Fatal("callback created user before browser verification")
	}
}
func TestMockRoutesAbsentWhenDisabledAndStrictJSON(t *testing.T) {
	svc, _, _ := setup(t)
	r := gin.New()
	NewHandlers(svc, auth.NewTokenManager("test"), config.FeatureConfig{}).Register(r.Group("/api/v1"))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/auth/wechat/mock", nil))
	if w.Code != 404 {
		t.Fatal(w.Code)
	}
	r = gin.New()
	NewHandlers(svc, auth.NewTokenManager("test"), config.FeatureConfig{WechatMode: "mock"}).Register(r.Group("/api/v1"))
	for _, body := range []string{`{"intent":"login","challenge":"` + hash(verifier) + `","userId":7}`, `{} {}`} {
		w = httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/api/v1/auth/wechat/start", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		r.ServeHTTP(w, req)
		if w.Code != 400 {
			t.Fatalf("body accepted: %d", w.Code)
		}
	}
}
func TestRateLimitPersistsAcrossHandlerInstances(t *testing.T) {
	svc, _, _ := setup(t)
	r := gin.New()
	NewHandlers(svc, auth.NewTokenManager("test"), config.FeatureConfig{WechatMode: "mock"}).Register(r.Group("/api/v1"))
	for i := 0; i < 12; i++ {
		body, _ := json.Marshal(map[string]string{"intent": "login", "challenge": hash(verifier)})
		req := httptest.NewRequest("POST", "/api/v1/auth/wechat/start", strings.NewReader(string(body)))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if i == 11 && w.Code != 429 {
			t.Fatalf("rate limit: %d", w.Code)
		}
	}
}
