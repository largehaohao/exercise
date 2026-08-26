package main

import (
	"io"
	"log"
	"net"
	"net/http"
	"os"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	"github.com/zhanghao/daily-training/backend/internal/features"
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
	tokens := auth.NewTokenManager(cfg.JWTSecret)
	authHandlers := auth.NewHandlers(authStore, tokens)
	smsProvider, err := sms.NewProvider(cfg)
	if err != nil {
		log.Fatalf("sms provider: %v", err)
	}
	smsHandlers := auth.NewSmsHandlers(authStore, smsCodeStore, tokens, smsProvider)
	syncHandlers := sync.NewHandlers(sync.NewStore(sqlDB))

	r := gin.New()
	_ = r.SetTrustedProxies(nil)
	r.Use(features.SafeLogger(os.Stdout), gin.RecoveryWithWriter(io.Discard, func(c *gin.Context, _ any) {
		c.AbortWithStatusJSON(500, gin.H{"error": "internal error"})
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
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization"},
		AllowCredentials: true,
	}))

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

	log.Printf("backend listening on :%s (db=%s)", cfg.Port, db.DriverLabel(cfg))
	if err := r.Run(net.JoinHostPort(cfg.Features.ListenHost, cfg.Port)); err != nil {
		log.Fatalf("server: %v", err)
	}
}
