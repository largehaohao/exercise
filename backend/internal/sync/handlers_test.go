package sync_test

import (
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	"github.com/zhanghao/daily-training/backend/internal/sync"
)

func TestSyncHTTP(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })
	user, err := auth.NewStore(sqlDB).CreateUser("bob", "secret12")
	require.NoError(t, err)

	gin.SetMode(gin.TestMode)
	h := sync.NewHandlers(sync.NewStore(sqlDB))
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set("userID", user.ID) })
	r.GET("/sync", h.Get)
	r.PUT("/sync", h.Put)
	do := func(method, body, etag string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, "/sync", strings.NewReader(body))
		if etag != "" {
			req.Header.Set("If-None-Match", etag)
		}
		r.ServeHTTP(w, req)
		return w
	}
	const data = `{"categories":[],"exercises":[],"sessions":[],"sessionItems":[],"templates":[]}`

	require.JSONEq(t, `{"updatedAt":0,"data":null}`, do("GET", "", `"5"`).Body.String())

	w := do("PUT", `{"updatedAt":100,"data":`+data+`}`, "")
	require.Equal(t, 200, w.Code)
	require.JSONEq(t, `{"updatedAt":100,"data":null}`, w.Body.String())

	w = do("GET", "", `"100"`)
	require.Equal(t, 304, w.Code)
	require.Empty(t, w.Body.String())
	w = do("GET", "", `"99"`)
	require.Equal(t, 200, w.Code)
	require.JSONEq(t, `{"updatedAt":100,"data":`+data+`}`, w.Body.String())

	w = do("PUT", `{"updatedAt":50,"data":`+data+`}`, "")
	require.Equal(t, 409, w.Code)
	require.Contains(t, w.Body.String(), `"updatedAt":100`)

	require.Equal(t, 400, do("PUT", `{"updatedAt":200,"data":{"categories":{}}}`, "").Code)

	// A storage failure is the server's fault and must not leak its wording.
	require.NoError(t, sqlDB.Close())
	w = do("PUT", `{"updatedAt":200,"data":`+data+`}`, "")
	require.Equal(t, 500, w.Code)
	require.NotContains(t, w.Body.String(), "sql")
}
