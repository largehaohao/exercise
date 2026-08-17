package config_test

import (
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/zhanghao/daily-training/backend/internal/config"
)

func TestValidateAllowsDevSecretLocally(t *testing.T) {
	t.Setenv("VERCEL", "")
	cfg := config.Config{JWTSecret: config.DevJWTSecret}
	require.NoError(t, cfg.Validate())
}

func TestValidateRejectsDevSecretOnVercel(t *testing.T) {
	t.Setenv("VERCEL", "1")
	cfg := config.Config{JWTSecret: config.DevJWTSecret}
	require.Error(t, cfg.Validate())
}

func TestValidateRejectsDevSecretWithTurso(t *testing.T) {
	cfg := config.Config{
		JWTSecret:        config.DevJWTSecret,
		TursoDatabaseURL: "libsql://example.turso.io",
	}
	require.Error(t, cfg.Validate())
}

func TestValidateAcceptsCustomSecretInProduction(t *testing.T) {
	t.Setenv("VERCEL", "1")
	cfg := config.Config{JWTSecret: "not-the-dev-secret"}
	require.NoError(t, cfg.Validate())
}
