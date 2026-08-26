package features

import (
	"bytes"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/testutil"
	"net/http/httptest"
	"testing"
)

func TestDisabledFeaturesAndRedactedRequestLogging(t *testing.T) {
	d := testutil.OpenDB(t)
	r := gin.New()
	var logs bytes.Buffer
	r.Use(SafeLogger(&logs))
	tokens := auth.NewTokenManager("test")
	_, err := Register(r.Group("/api/v1"), d, tokens, config.Config{})
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/capabilities", nil))
	if w.Code != 200 || bytes.Contains(w.Body.Bytes(), []byte(`"available":true`)) {
		t.Fatal(w.Body.String())
	}
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/api/v1/auth/wechat/callback?code=SECRET_CODE&state=SECRET_STATE", nil))
	if bytes.Contains(logs.Bytes(), []byte("SECRET")) {
		t.Fatal("secrets logged")
	}
	if w.Code != 503 {
		t.Fatal(w.Code)
	}
}
func TestProductionMockConfigCannotRegister(t *testing.T) {
	d := testutil.OpenDB(t)
	r := gin.New()
	_, err := Register(r.Group("/api/v1"), d, auth.NewTokenManager("test"), config.Config{Features: config.FeatureConfig{WechatMode: "mock"}})
	if err == nil {
		t.Fatal("unsafe mock registered")
	}
}
