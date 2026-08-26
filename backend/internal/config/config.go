package config

import (
	"fmt"
	"os"
)

const DevJWTSecret = "dev-secret-change-me"

type Config struct {
	Features              FeatureConfig
	Port                  string
	JWTSecret             string
	DBPath                string
	TursoDatabaseURL      string
	TursoAuthToken        string
	SMSProvider           string
	AliyunAccessKeyID     string
	AliyunAccessKeySecret string
	AliyunSMSSignName     string
	AliyunSMSTemplateCode string
}

func Load() Config {
	return Config{
		Features:              loadFeatures(),
		Port:                  getenv("PORT", "8080"),
		JWTSecret:             getenv("JWT_SECRET", DevJWTSecret),
		DBPath:                getenv("DB_PATH", "data/training.db"),
		TursoDatabaseURL:      os.Getenv("TURSO_DATABASE_URL"),
		TursoAuthToken:        os.Getenv("TURSO_AUTH_TOKEN"),
		SMSProvider:           getenv("SMS_PROVIDER", "mock"),
		AliyunAccessKeyID:     os.Getenv("ALIYUN_ACCESS_KEY_ID"),
		AliyunAccessKeySecret: os.Getenv("ALIYUN_ACCESS_KEY_SECRET"),
		AliyunSMSSignName:     os.Getenv("ALIYUN_SMS_SIGN_NAME"),
		AliyunSMSTemplateCode: os.Getenv("ALIYUN_SMS_TEMPLATE_CODE"),
	}
}

func (c Config) UseTurso() bool {
	return c.TursoDatabaseURL != ""
}

func (c Config) RequiresSecureJWT() bool {
	if c.Features.AppEnv == "production" || c.Features.WechatMode == "live" || c.Features.PaymentMode == "live" {
		return true
	}
	if os.Getenv("VERCEL") != "" {
		return true
	}
	return c.UseTurso()
}

func (c Config) Validate() error {
	if c.JWTSecret == DevJWTSecret && c.RequiresSecureJWT() {
		return fmt.Errorf("JWT_SECRET must be set in production")
	}
	return c.Features.Validate(c)
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
