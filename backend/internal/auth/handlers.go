package auth

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

type Handlers struct {
	store  *Store
	tokens *TokenManager
	allow  RateLimiter
}

// RateLimiter reports whether one more hit on key fits within max per window.
// It is injected because the shared limiter's package depends on this one.
type RateLimiter func(ctx context.Context, key string, max int, window time.Duration) (bool, error)

const (
	loginAttemptsPerMinute = 20
	smsVerifyPer10Minutes  = 10
)

// LimitAttempts turns on throttling of password guesses per account.
func (h *Handlers) LimitAttempts(allow RateLimiter) { h.allow = allow }

// throttled answers the request itself and returns true when the subject has
// used up its attempts. The subject is hashed so the limiter table holds no
// usernames or phone numbers and keys stay short.
func throttled(c *gin.Context, allow RateLimiter, scope, subject string, max int, window time.Duration) bool {
	if allow == nil {
		return false
	}
	sum := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(subject))))
	ok, err := allow(c.Request.Context(), scope+":"+hex.EncodeToString(sum[:16]), max, window)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "服务器开小差了，请稍后重试"})
		return true
	}
	if !ok {
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "尝试次数过多，请稍后再试"})
		return true
	}
	return false
}

func NewHandlers(store *Store, tokens *TokenManager) *Handlers {
	return &Handlers{store: store, tokens: tokens}
}

type credsRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type authResponse struct {
	Token string `json:"token"`
	User  User   `json:"user"`
}

func (h *Handlers) Register(c *gin.Context) {
	var req credsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求格式不正确"})
		return
	}
	user, err := h.store.CreateUser(req.Username, req.Password)
	if err != nil {
		writeAuthError(c, err)
		return
	}
	token, err := h.tokens.Issue(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "登录失败，请稍后重试"})
		return
	}
	c.JSON(http.StatusCreated, authResponse{Token: token, User: user})
}

func (h *Handlers) Login(c *gin.Context) {
	var req credsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求格式不正确"})
		return
	}
	if throttled(c, h.allow, "login", req.Username, loginAttemptsPerMinute, time.Minute) {
		return
	}
	user, err := h.store.Authenticate(req.Username, req.Password)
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

func (h *Handlers) Me(c *gin.Context) {
	userID := c.GetInt64("userID")
	user, err := h.store.GetByID(userID)
	if err != nil {
		writeAuthError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

func (h *Handlers) UpdateProfile(c *gin.Context) {
	var req ProfileUpdate
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求格式不正确"})
		return
	}
	userID := c.GetInt64("userID")
	user, err := h.store.UpdateProfile(userID, req)
	if err != nil {
		writeAuthError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

func (h *Handlers) UploadAvatar(c *gin.Context) {
	// Leave room for the multipart framing around the image itself.
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxAvatarBytes+64<<10)
	file, err := c.FormFile("avatar")
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeAuthError(c, validationError("头像不能超过 2 MB"))
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": "请选择头像图片"})
		return
	}
	userID := c.GetInt64("userID")
	user, err := h.store.SaveAvatar(userID, file)
	if err != nil {
		writeAuthError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

func (h *Handlers) ServeAvatar(c *gin.Context) {
	var userID int64
	if _, err := fmt.Sscan(c.Param("userId"), &userID); err != nil || userID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "用户不存在"})
		return
	}
	data, contentType, err := h.store.GetAvatar(userID)
	if err != nil {
		c.Status(http.StatusNotFound)
		return
	}
	sum := sha256.Sum256(data)
	etag := `"` + hex.EncodeToString(sum[:8]) + `"`
	c.Header("ETag", etag)
	c.Header("Cache-Control", "public, max-age=3600, must-revalidate")
	if c.GetHeader("If-None-Match") == etag {
		c.Status(http.StatusNotModified)
		return
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.Data(http.StatusOK, contentType, data)
}

func (h *Handlers) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		if !strings.HasPrefix(header, "Bearer ") {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "请先登录"})
			return
		}
		claims, err := h.tokens.Parse(strings.TrimPrefix(header, "Bearer "))
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "登录已失效，请重新登录"})
			return
		}
		c.Set("userID", claims.UserID)
		c.Set("username", claims.Username)
		c.Next()
	}
}

func writeAuthError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, ErrValidation):
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
	case errors.Is(err, ErrUserExists):
		c.JSON(http.StatusConflict, gin.H{"error": "用户名已被使用"})
	case errors.Is(err, ErrInvalidCreds):
		c.JSON(http.StatusUnauthorized, gin.H{"error": "用户名或密码不正确"})
	case errors.Is(err, ErrUserNotFound):
		c.JSON(http.StatusUnauthorized, gin.H{"error": "账号不存在，请重新登录"})
	default:
		c.JSON(http.StatusInternalServerError, gin.H{"error": "服务器开小差了，请稍后重试"})
	}
}
