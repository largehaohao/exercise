package billing

import (
	"errors"
	"fmt"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/httpguard"
	"net/http"
	"strconv"
	"time"
)

type Handlers struct {
	service *Service
	tokens  *auth.TokenManager
	cfg     config.FeatureConfig
}

func NewHandlers(s *Service, t *auth.TokenManager, c config.FeatureConfig) *Handlers {
	return &Handlers{s, t, c}
}
func (h *Handlers) Register(v1 *gin.RouterGroup) {
	v1.GET("/membership/plans", func(c *gin.Context) {
		caps := h.cfg.Capabilities()
		c.JSON(200, gin.H{"plans": Plans(), "payment": caps.Payment, "salesEnabled": caps.SalesEnabled})
	})
	v1.GET("/membership", h.membership)
	v1.POST("/billing/orders", h.create)
	v1.GET("/billing/orders", h.list)
	v1.GET("/billing/orders/:id", h.get)
	v1.POST("/billing/orders/:id/refresh", h.refresh)
	v1.POST("/billing/wechat/notify", h.notify)
	if h.cfg.PaymentMode == "mock" {
		v1.POST("/billing/orders/:id/mock-confirm", h.mockConfirm)
	}
}
func (h *Handlers) membership(c *gin.Context) {
	uid, ok := httpguard.User(c, h.tokens)
	if !ok {
		return
	}
	m, err := h.service.store.GetMembership(c.Request.Context(), uid)
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, m)
}
func (h *Handlers) create(c *gin.Context) {
	uid, ok := httpguard.User(c, h.tokens)
	if !ok {
		return
	}
	if !h.cfg.Capabilities().SalesEnabled {
		writeError(c, ErrUnavailable)
		return
	}
	var body struct {
		PlanID string `json:"planId"`
		Key    string `json:"idempotencyKey"`
	}
	if !httpguard.JSON(c, &body) {
		return
	}
	allowed, err := httpguard.Allow(c.Request.Context(), h.service.store.db, fmt.Sprintf("payment-create:%s:%d", h.service.store.environment, uid), 10, time.Minute, h.service.now())
	if err != nil {
		writeError(c, err)
		return
	}
	if !allowed {
		writeError(c, ErrRateLimited)
		return
	}
	o, err := h.service.Create(c.Request.Context(), uid, body.PlanID, body.Key)
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(201, o)
}
func (h *Handlers) get(c *gin.Context) {
	uid, ok := httpguard.User(c, h.tokens)
	if !ok {
		return
	}
	o, err := h.service.store.GetOrder(c.Request.Context(), uid, c.Param("id"))
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, o)
}
func (h *Handlers) list(c *gin.Context) {
	uid, ok := httpguard.User(c, h.tokens)
	if !ok {
		return
	}
	limit := 20
	if raw := c.Query("limit"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			writeError(c, ErrInvalid)
			return
		}
		limit = n
	}
	orders, err := h.service.store.ListOrders(c.Request.Context(), uid, c.Query("before"), limit)
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, gin.H{"orders": orders})
}
func (h *Handlers) refresh(c *gin.Context) {
	uid, ok := httpguard.User(c, h.tokens)
	if !ok {
		return
	}
	o, err := h.service.Refresh(c.Request.Context(), uid, c.Param("id"))
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, o)
}
func (h *Handlers) mockConfirm(c *gin.Context) {
	uid, ok := httpguard.User(c, h.tokens)
	if !ok {
		return
	}
	if !h.cfg.Capabilities().SalesEnabled {
		writeError(c, ErrUnavailable)
		return
	}
	var body struct{}
	if !httpguard.JSON(c, &body) {
		return
	}
	o, err := h.service.MockConfirm(c.Request.Context(), uid, c.Param("id"))
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, o)
}
func (h *Handlers) notify(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
	if err := h.service.Notify(c.Request); err != nil {
		writeError(c, err)
		return
	}
	c.Status(204)
}
func writeError(c *gin.Context, err error) {
	status, message := 500, "服务暂不可用，请稍后查询订单"
	switch {
	case errors.Is(err, ErrInvalid):
		status, message = 400, "请求或支付信息无效"
	case errors.Is(err, ErrNotFound):
		status, message = 404, "订单不存在"
	case errors.Is(err, ErrConflict):
		status, message = 409, "订单信息冲突，请重新查询"
	case errors.Is(err, ErrUnavailable):
		status, message = 503, "支付暂不可用，请稍后查询"
	case errors.Is(err, ErrRateLimited):
		status, message = 429, "操作频繁，请稍后重试"
	}
	c.JSON(status, gin.H{"error": message})
}
