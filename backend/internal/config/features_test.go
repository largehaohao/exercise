package config

import (
	"path/filepath"
	"testing"
)

func TestFeatureModesDefaultDisabled(t *testing.T) {
	c := Load()
	caps := c.Features.Capabilities()
	if caps.Wechat.Available || caps.Payment.Available || caps.SalesEnabled {
		t.Fatal("features must fail closed")
	}
}

func TestMockRequiresIsolatedLocalDevelopment(t *testing.T) {
	path := filepath.Join(t.TempDir(), "mock.db")
	base := Config{DBPath: path, Features: FeatureConfig{AppEnv: "development", WechatMode: "mock", PaymentMode: "mock", AllowMock: true, ListenHost: "127.0.0.1", DevelopmentDBPath: path, WebOrigin: "http://localhost:5173"}}
	if err := base.Features.Validate(base); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name   string
		change func(*Config)
	}{
		{"production", func(c *Config) { c.Features.AppEnv = "production" }},
		{"implicit environment", func(c *Config) { c.Features.AppEnv = "" }},
		{"remote db", func(c *Config) { c.TursoDatabaseURL = "libsql://example" }},
		{"public listener", func(c *Config) { c.Features.ListenHost = "0.0.0.0" }},
		{"different db", func(c *Config) { c.DBPath = "data/training.db" }},
		{"opt out", func(c *Config) { c.Features.AllowMock = false }},
		{"public origin", func(c *Config) { c.Features.WebOrigin = "https://example.com" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := base
			tc.change(&c)
			if c.Features.Validate(c) == nil {
				t.Fatal("unsafe mock allowed")
			}
		})
	}
	t.Setenv("VERCEL", "1")
	if base.Features.Validate(base) == nil {
		t.Fatal("mock allowed on Vercel")
	}
}

func TestIncompleteLiveConfigDisablesCapabilities(t *testing.T) {
	f := FeatureConfig{WechatMode: "live", PaymentMode: "live", SalesEnabled: true}
	c := f.Capabilities()
	if c.Wechat.Available || c.Payment.Available || c.SalesEnabled {
		t.Fatal("incomplete live config available")
	}
}
