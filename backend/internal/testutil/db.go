package testutil

import (
	"database/sql"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	"path/filepath"
	"testing"
)

func OpenDB(t *testing.T) *sql.DB {
	t.Helper()
	d, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	return d
}
