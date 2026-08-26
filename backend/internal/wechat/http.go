package wechat

import (
	"errors"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/httpguard"
	"html"
	"net/http"
	"net/url"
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
	v1.POST("/auth/wechat/start", h.start)
	v1.GET("/auth/wechat/callback", h.callback)
	v1.POST("/auth/wechat/preview", h.preview)
	v1.POST("/auth/wechat/exchange", h.exchange)
	if h.cfg.WechatMode == "mock" {
		v1.GET("/auth/wechat/mock", h.mockPage)
		v1.POST("/auth/wechat/mock", h.mockConfirm)
	}
}
func (h *Handlers) limit(c *gin.Context, key string, max int) bool {
	ok, err := httpguard.Allow(c.Request.Context(), h.service.store.db, "wechat:"+key+":"+c.ClientIP(), max, time.Minute, h.service.store.now())
	if err != nil {
		c.JSON(503, gin.H{"error": "服务暂不可用"})
		return false
	}
	if !ok {
		c.JSON(429, gin.H{"error": "操作频繁，请稍后重试"})
		return false
	}
	return true
}
func (h *Handlers) available(c *gin.Context) bool {
	if !h.cfg.Capabilities().Wechat.Available {
		c.JSON(503, gin.H{"error": "微信登录暂未开通"})
		return false
	}
	return true
}
func (h *Handlers) start(c *gin.Context) {
	if !h.available(c) {
		return
	}
	var body struct {
		Intent    string `json:"intent"`
		Challenge string `json:"challenge"`
	}
	if !httpguard.JSON(c, &body) {
		return
	}
	var uid int64
	if body.Intent == "bind" {
		var ok bool
		uid, ok = httpguard.User(c, h.tokens)
		if !ok {
			return
		}
	}
	if !h.limit(c, "start", 10) {
		return
	}
	u, err := h.service.Start(c.Request.Context(), body.Intent, body.Challenge, uid)
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, gin.H{"url": u})
}
func (h *Handlers) callback(c *gin.Context) {
	c.Header("Referrer-Policy", "no-referrer")
	c.Header("Cache-Control", "no-store")
	if !h.available(c) || !h.limit(c, "callback", 30) {
		return
	}
	ticket, err := h.service.Callback(c.Request.Context(), c.Query("code"), c.Query("state"))
	if err != nil {
		writeError(c, err)
		return
	}
	c.Redirect(http.StatusSeeOther, h.cfg.WebOrigin+"/#wechat_ticket="+url.QueryEscape(ticket))
}

type exchangeRequest struct {
	Ticket   string `json:"ticket"`
	Verifier string `json:"verifier"`
	Intent   string `json:"intent"`
	Confirm  bool   `json:"confirm"`
}

func (h *Handlers) request(c *gin.Context) (exchangeRequest, int64, bool) {
	var body exchangeRequest
	if !h.available(c) || !httpguard.JSON(c, &body) {
		return body, 0, false
	}
	var uid int64
	if body.Intent == "bind" {
		var ok bool
		uid, ok = httpguard.User(c, h.tokens)
		if !ok {
			return body, 0, false
		}
	} else if body.Intent != "login" {
		writeError(c, ErrInvalid)
		return body, 0, false
	}
	return body, uid, h.limit(c, "exchange", 30)
}
func (h *Handlers) preview(c *gin.Context) {
	body, uid, ok := h.request(c)
	if !ok {
		return
	}
	id, err := h.service.Preview(c.Request.Context(), body.Ticket, body.Verifier, uid)
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, gin.H{"nickname": id.Nickname, "avatarUrl": id.AvatarURL})
}
func (h *Handlers) exchange(c *gin.Context) {
	body, uid, ok := h.request(c)
	if !ok {
		return
	}
	if body.Intent == "bind" && !body.Confirm {
		writeError(c, ErrInvalid)
		return
	}
	r, err := h.service.Exchange(c.Request.Context(), body.Ticket, body.Verifier, uid)
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, r)
}
func (h *Handlers) Me(c *gin.Context) {
	uid := c.GetInt64("userID")
	u, err := auth.NewStore(h.service.store.db).GetByID(uid)
	if err != nil {
		c.JSON(401, gin.H{"error": "登录已失效"})
		return
	}
	u.WechatLinked, err = h.service.store.Linked(c.Request.Context(), uid, h.cfg.WechatRealm())
	if err != nil {
		writeError(c, err)
		return
	}
	c.JSON(200, gin.H{"user": u})
}
func (h *Handlers) mockPage(c *gin.Context) {
	state := c.Query("state")
	if !validSecret(state) {
		writeError(c, ErrInvalid)
		return
	}
	c.Header("Content-Security-Policy", "default-src 'none'; form-action 'self'; frame-ancestors 'none'")
	c.Header("Referrer-Policy", "no-referrer")
	c.Data(200, "text/html; charset=utf-8", []byte(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>开发模拟微信登录</title><h1>开发模拟 · 不是真实微信</h1><p>仅使用本地模拟身份。已有账号请先登录再绑定。</p><form method="post"><input type="hidden" name="state" value="`+html.EscapeString(state)+`"><button type="submit">确认使用模拟微信账号</button></form><p>取消请关闭本页或返回应用。</p></html>`))
}
func (h *Handlers) mockConfirm(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8<<10)
	if err := c.Request.ParseForm(); err != nil {
		writeError(c, ErrInvalid)
		return
	}
	state := c.Request.PostForm.Get("state")
	if !validSecret(state) {
		writeError(c, ErrInvalid)
		return
	}
	c.Redirect(303, "/api/v1/auth/wechat/callback?code=local-demo-confirmed&state="+url.QueryEscape(state))
}
func writeError(c *gin.Context, err error) {
	status, message := 500, "服务暂不可用"
	switch {
	case errors.Is(err, ErrInvalid):
		status, message = 400, "授权无效，请重新发起微信登录"
	case errors.Is(err, ErrExpired):
		status, message = 410, "授权已过期，请重试"
	case errors.Is(err, ErrConflict):
		status, message = 409, "微信或当前账号已绑定，请登录原账号"
	case errors.Is(err, ErrUnavailable):
		status, message = 503, "微信登录暂不可用"
	}
	c.JSON(status, gin.H{"error": message})
}
