package auth

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/sms"
)

type SmsHandlers struct {
	users    *Store
	codes    *SmsCodeStore
	tokens   *TokenManager
	provider sms.Provider
	allow    RateLimiter
}

// LimitAttempts turns on throttling of code guesses per phone number. The
// code store counts its own tries, but a remote provider does the checking
// itself and has no such guard on our side.
func (h *SmsHandlers) LimitAttempts(allow RateLimiter) { h.allow = allow }

func NewSmsHandlers(users *Store, codes *SmsCodeStore, tokens *TokenManager, provider sms.Provider) *SmsHandlers {
	return &SmsHandlers{
		users:    users,
		codes:    codes,
		tokens:   tokens,
		provider: provider,
	}
}

type smsSendRequest struct {
	Phone string `json:"phone"`
}

type smsSendResponse struct {
	CooldownSeconds int `json:"cooldownSeconds"`
}

type smsVerifyRequest struct {
	Phone string `json:"phone"`
	Code  string `json:"code"`
}

func (h *SmsHandlers) Send(c *gin.Context) {
	var req smsSendRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求格式不正确"})
		return
	}
	phone, err := NormalizePhone(req.Phone)
	if err != nil {
		writeAuthError(c, err)
		return
	}

	ctx := c.Request.Context()
	var cooldown int
	if h.provider.UsesLocalVerification() {
		var code string
		code, cooldown, err = h.codes.Issue(phone)
		if err != nil {
			writeSmsError(c, err)
			return
		}
		if err := h.provider.Send(ctx, phone, code); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "验证码发送失败，请稍后重试"})
			return
		}
	} else {
		cooldown, err = h.codes.RecordSend(phone)
		if err != nil {
			writeSmsError(c, err)
			return
		}
		if err := h.provider.Send(ctx, phone, ""); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "验证码发送失败，请稍后重试"})
			return
		}
	}

	c.JSON(http.StatusOK, smsSendResponse{CooldownSeconds: cooldown})
}

func (h *SmsHandlers) Verify(c *gin.Context) {
	var req smsVerifyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求格式不正确"})
		return
	}
	phone, err := NormalizePhone(req.Phone)
	if err != nil {
		writeAuthError(c, err)
		return
	}
	code := trimCode(req.Code)
	if len(code) != 6 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请输入 6 位验证码"})
		return
	}

	if throttled(c, h.allow, "sms-verify", phone, smsVerifyPer10Minutes, 10*time.Minute) {
		return
	}
	ctx := c.Request.Context()
	if h.provider.UsesLocalVerification() {
		if err := h.codes.Verify(phone, code); err != nil {
			writeSmsError(c, err)
			return
		}
	} else if err := h.provider.Verify(ctx, phone, code); err != nil {
		writeSmsError(c, err)
		return
	}

	user, err := h.users.FindOrCreateByPhone(phone)
	if err != nil {
		writeAuthError(c, err)
		return
	}
	token, err := h.tokens.Issue(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "登录失败，请稍后重试"})
		return
	}
	c.JSON(http.StatusOK, authResponse{Token: token, User: user})
}

func trimCode(code string) string {
	out := make([]byte, 0, len(code))
	for i := 0; i < len(code); i++ {
		if code[i] >= '0' && code[i] <= '9' {
			out = append(out, code[i])
		}
	}
	return string(out)
}

func writeSmsError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, ErrSmsCooldown):
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "获取太频繁，请稍后再试"})
	case errors.Is(err, ErrSmsDailyLimit):
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "今日验证码次数已用完，请明天再试"})
	case errors.Is(err, ErrSmsInvalidCode):
		c.JSON(http.StatusUnauthorized, gin.H{"error": "验证码错误或已过期"})
	case errors.Is(err, ErrSmsTooManyTries):
		c.JSON(http.StatusUnauthorized, gin.H{"error": "验证码错误次数过多，请重新获取"})
	default:
		if errors.Is(err, ErrValidation) {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if err != nil && (err.Error() == "invalid verification code" || strings.Contains(err.Error(), "invalid or expired")) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "验证码错误或已过期"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "服务器开小差了，请稍后重试"})
	}
}
