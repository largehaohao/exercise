package httpguard

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/zhanghao/daily-training/backend/internal/auth"
)

var lastRateLimitCleanupMs atomic.Int64

func JSON(c *gin.Context, out any) bool {
	d := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 8<<10))
	d.DisallowUnknownFields()
	if err := d.Decode(out); err != nil {
		c.JSON(400, gin.H{"error": "invalid request body"})
		return false
	}
	if err := d.Decode(new(any)); !errors.Is(err, io.EOF) {
		c.JSON(400, gin.H{"error": "invalid request body"})
		return false
	}
	return true
}
func User(c *gin.Context, tokens *auth.TokenManager) (int64, bool) {
	v := c.GetHeader("Authorization")
	if !strings.HasPrefix(v, "Bearer ") {
		c.JSON(401, gin.H{"error": "请先登录"})
		return 0, false
	}
	claims, err := tokens.Parse(strings.TrimPrefix(v, "Bearer "))
	if err != nil || claims.UserID <= 0 {
		c.JSON(401, gin.H{"error": "登录已失效"})
		return 0, false
	}
	return claims.UserID, true
}

// SQL upsert makes limits shared across processes and restarts.
func Allow(ctx context.Context, db *sql.DB, key string, max int, window time.Duration, now time.Time) (bool, error) {
	bucket := now.UnixMilli() / window.Milliseconds() * window.Milliseconds()
	var count int
	err := db.QueryRowContext(ctx, `INSERT INTO feature_rate_limits(key,window_start,count) VALUES(?,?,1)
 ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window_start=excluded.window_start THEN count+1 ELSE 1 END,window_start=excluded.window_start RETURNING count`, key, bucket).Scan(&count)
	if err != nil {
		return false, err
	}
	// Throttle expired-row pruning to at most once per minute instead of
	// running a DELETE on every single rate-limited request.
	nowMs := now.UnixMilli()
	prev := lastRateLimitCleanupMs.Load()
	if nowMs-prev >= int64(time.Minute/time.Millisecond) && lastRateLimitCleanupMs.CompareAndSwap(prev, nowMs) {
		_, err = db.ExecContext(ctx, `DELETE FROM feature_rate_limits WHERE window_start < ?`, now.Add(-24*time.Hour).UnixMilli())
		if err != nil {
			return count <= max, err
		}
	}
	return count <= max, nil
}
