package features

import (
	"database/sql"
	"fmt"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/billing"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/wechat"
	"io"
	"time"
)

func Register(v1 *gin.RouterGroup, db *sql.DB, tokens *auth.TokenManager, cfg config.Config) (*wechat.Handlers, error) {
	if err := cfg.Features.Validate(cfg); err != nil {
		return nil, err
	}
	f := cfg.Features
	var provider wechat.Provider
	if f.Capabilities().Wechat.Available {
		if f.WechatMode == "mock" {
			provider = wechat.NewMockProvider("local-development")
		} else {
			var err error
			provider, err = wechat.NewOfficialProvider(f, nil)
			if err != nil {
				f.WechatMode = "disabled"
			}
		}
	}
	var gateway billing.Gateway
	if f.Capabilities().Payment.Available {
		if f.PaymentMode == "mock" {
			gateway = billing.NewMockGateway(time.Now)
		} else {
			var err error
			gateway, err = billing.NewWechatGateway(f)
			if err != nil {
				f.PaymentMode = "disabled"
			}
		}
	}
	// Disabled payment still reads live memberships; it never falls back to mock.
	store := billing.NewStore(db, f.PaymentEnvironment(), time.Now)
	merchant, app := f.MerchantID, f.PayAppID
	if f.PaymentMode == "mock" {
		merchant, app = "mock-merchant", "mock-app"
	}
	billing.NewHandlers(billing.NewService(store, gateway, merchant, app, time.Now), tokens, f).Register(v1)
	h := wechat.NewHandlers(wechat.NewService(wechat.NewStore(db, time.Now), provider, tokens), tokens, f)
	h.Register(v1)
	v1.GET("/capabilities", func(c *gin.Context) { c.JSON(200, f.Capabilities()) })
	return h, nil
}
func SafeLogger(w io.Writer) gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		fmt.Fprintf(w, "%s %s %d %s\n", c.Request.Method, c.Request.URL.Path, c.Writer.Status(), time.Since(start))
	}
}
