package config

import (
	"fmt"
	"os"
)

const DevJWTSecret = "dev-secret-change-me"

type Config struct {
	Port             string
	JWTSecret        string
	DBPath           string
	TursoDatabaseURL string
	TursoAuthToken   string
	SMSProvider      string
	AliyunAccessKeyID     string
	AliyunAccessKeySecret string
	AliyunSMSSignName     string
	AliyunSMSTemplateCode string
	AvatarDir             string
}

func Load() Config {
	return Config{
		Port:             getenv("PORT", "8080"),
		JWTSecret:        getenv("JWT_SECRET", DevJWTSecret),
		DBPath:           getenv("DB_PATH", "data/training.db"),
		TursoDatabaseURL: os.Getenv("TURSO_DATABASE_URL"),
		TursoAuthToken:   os.Getenv("TURSO_AUTH_TOKEN"),
		SMSProvider:      getenv("SMS_PROVIDER", "mock"),
		AliyunAccessKeyID:     os.Getenv("ALIYUN_ACCESS_KEY_ID"),
		AliyunAccessKeySecret: os.Getenv("ALIYUN_ACCESS_KEY_SECRET"),
		AliyunSMSSignName:     os.Getenv("ALIYUN_SMS_SIGN_NAME"),
		AliyunSMSTemplateCode: os.Getenv("ALIYUN_SMS_TEMPLATE_CODE"),
		AvatarDir:             getenv("AVATAR_DIR", "data/avatars"),
	}
}

func (c Config) UseTurso() bool {
	return c.TursoDatabaseURL != ""
}

func (c Config) RequiresSecureJWT() bool {
	if os.Getenv("VERCEL") != "" {
		return true
	}
	return c.UseTurso()
}

func (c Config) Validate() error {
	if c.JWTSecret == DevJWTSecret && c.RequiresSecureJWT() {
		return fmt.Errorf("JWT_SECRET must be set in production")
	}
	return nil
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
