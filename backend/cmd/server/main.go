package main

import (
	"compress/gzip"
	"context"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	"github.com/zhanghao/daily-training/backend/internal/features"
	"github.com/zhanghao/daily-training/backend/internal/httpguard"
	"github.com/zhanghao/daily-training/backend/internal/sms"
	"github.com/zhanghao/daily-training/backend/internal/sync"
)

func main() {
	cfg := config.Load()
	if err := cfg.Validate(); err != nil {
		log.Fatalf("config: %v", err)
	}
	sqlDB, err := db.Open(cfg)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer sqlDB.Close()

	authStore := auth.NewStore(sqlDB)
	smsCodeStore := auth.NewSmsCodeStore(sqlDB)
	if !cfg.RequiresSecureJWT() {
		smsCodeStore.UseFixedCode(sms.MockVerificationCode)
	}
	tokens := auth.NewTokenManager(cfg.JWTSecret)
	authHandlers := auth.NewHandlers(authStore, tokens)
	smsProvider, err := sms.NewProvider(cfg)
	if err != nil {
		log.Fatalf("sms provider: %v", err)
	}
	smsHandlers := auth.NewSmsHandlers(authStore, smsCodeStore, tokens, smsProvider)
	limit := func(ctx context.Context, key string, max int, window time.Duration) (bool, error) {
		return httpguard.Allow(ctx, sqlDB, key, max, window, time.Now())
	}
	authHandlers.LimitAttempts(limit)
	smsHandlers.LimitAttempts(limit)
	syncHandlers := sync.NewHandlers(sync.NewStore(sqlDB))

	r := gin.New()
	_ = r.SetTrustedProxies(nil)
	if os.Getenv("VERCEL") != "" {
		// Vercel's edge overwrites this header, so it is the real client. Without
		// it every visitor shares the proxy's address and one rate limit.
		r.TrustedPlatform = "X-Real-IP"
	}
	r.Use(features.SafeLogger(os.Stdout), gin.RecoveryWithWriter(io.Discard, func(c *gin.Context, _ any) {
		c.AbortWithStatusJSON(500, gin.H{"error": "服务器开小差了，请稍后重试"})
	}))
	r.Use(func(c *gin.Context) {
		// Authenticated GETs must not be stored by CDNs or service workers.
		c.Header("Cache-Control", "private, no-store")
		c.Next()
	})
	origins := []string{
		"http://localhost:5173",
		"http://localhost:5174",
		"http://127.0.0.1:5173",
		"http://127.0.0.1:5174",
		"https://daily-training-manager.largehaohao.chatgpt.site",
		"https://daily-training-manager.vercel.app",
		"https://daily-training-manager-largehaohao-4847s-projects.vercel.app",
	}
	if cfg.Features.WebOrigin != "" {
		origins = append(origins, cfg.Features.WebOrigin)
	}
	r.Use(cors.New(cors.Config{
		AllowOrigins:     origins,
		AllowMethods:     []string{"GET", "POST", "PUT", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization", "If-None-Match"},
		ExposeHeaders:    []string{"ETag"},
		AllowCredentials: true,
	}))
	r.Use(gzipSyncMiddleware())

	r.GET("/healthz", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})

	v1 := r.Group("/api/v1")
	wechatHandlers, err := features.Register(v1, sqlDB, tokens, cfg)
	if err != nil {
		log.Fatalf("features: %v", err)
	}
	{
		v1.POST("/auth/register", authHandlers.Register)
		v1.POST("/auth/login", authHandlers.Login)
		v1.POST("/auth/sms/send", smsHandlers.Send)
		v1.POST("/auth/sms/verify", smsHandlers.Verify)
		v1.GET("/auth/avatars/:userId", authHandlers.ServeAvatar)

		authed := v1.Group("/")
		authed.Use(authHandlers.Middleware())
		{
			authed.GET("/auth/me", wechatHandlers.Me)
			authed.PUT("/auth/profile", authHandlers.UpdateProfile)
			authed.POST("/auth/profile/avatar", authHandlers.UploadAvatar)
			authed.GET("/sync", syncHandlers.Get)
			authed.PUT("/sync", syncHandlers.Put)
		}
	}

	srv := &http.Server{
		Addr:              net.JoinHostPort(cfg.Features.ListenHost, cfg.Port),
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-quit
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(ctx)
	}()

	log.Printf("backend listening on :%s (db=%s)", cfg.Port, db.DriverLabel(cfg))
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("server: %v", err)
	}
}

type gzipResponseWriter struct {
	gin.ResponseWriter
	writer *gzip.Writer
}

func (g *gzipResponseWriter) Write(data []byte) (int, error) {
	return g.writer.Write(data)
}

func (g *gzipResponseWriter) WriteString(s string) (int, error) {
	return g.writer.Write([]byte(s))
}

func gzipSyncMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !strings.Contains(c.GetHeader("Accept-Encoding"), "gzip") || !strings.HasPrefix(c.Request.URL.Path, "/api/v1/sync") {
			c.Next()
			return
		}
		gz, err := gzip.NewWriterLevel(c.Writer, gzip.BestSpeed)
		if err != nil {
			c.Next()
			return
		}
		c.Header("Content-Encoding", "gzip")
		c.Header("Vary", "Accept-Encoding")
		orig := c.Writer
		c.Writer = &gzipResponseWriter{ResponseWriter: orig, writer: gz}
		defer func() {
			if c.Writer.Status() == http.StatusNotModified || c.Writer.Status() == http.StatusNoContent {
				c.Header("Content-Encoding", "")
				gz.Reset(io.Discard)
			}
			_ = gz.Close()
		}()
		c.Next()
	}
}
