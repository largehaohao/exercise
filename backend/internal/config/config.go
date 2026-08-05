package config

import (
	"os"
)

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
		JWTSecret:        getenv("JWT_SECRET", "dev-secret-change-me"),
		DBPath:           getenv("DB_PATH", "data/training.db"),
		TursoDatabaseURL: os.Getenv("TURSO_DATABASE_URL"),
		TursoAuthToken:   os.Getenv("TURSO_AUTH_TOKEN"),
	}
}

func (c Config) UseTurso() bool {
	return c.TursoDatabaseURL != ""
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
