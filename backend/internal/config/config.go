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
}

func Load() Config {
	return Config{
		Port:             getenv("PORT", "8080"),
		JWTSecret:        getenv("JWT_SECRET", DevJWTSecret),
		DBPath:           getenv("DB_PATH", "data/training.db"),
		TursoDatabaseURL: os.Getenv("TURSO_DATABASE_URL"),
		TursoAuthToken:   os.Getenv("TURSO_AUTH_TOKEN"),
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
