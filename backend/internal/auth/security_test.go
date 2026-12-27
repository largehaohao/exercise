package auth_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	"github.com/zhanghao/daily-training/backend/internal/httpguard"
	"github.com/zhanghao/daily-training/backend/internal/sms"
)

const phone = "13800138000"

// The mock provider used to issue the same published code everywhere, which on
// a deployment without a real SMS provider let anyone into any phone account.
func TestSmsCodesAreRandomUnlessFixedForDevelopment(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	codes := auth.NewSmsCodeStore(sqlDB)
	seen := map[string]bool{}
	for _, p := range []string{"13800138001", "13800138002", "13800138003", "13800138004"} {
		code, _, err := codes.Issue(p)
		require.NoError(t, err)
		require.Regexp(t, `^\d{6}$`, code)
		seen[code] = true
	}
	require.Greater(t, len(seen), 1)

	codes.UseFixedCode(sms.MockVerificationCode)
	code, _, err := codes.Issue(phone)
	require.NoError(t, err)
	require.Equal(t, sms.MockVerificationCode, code)
}

func TestSmsVerifyLimitsParallelGuessesAndKeepsCooldown(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	codes := auth.NewSmsCodeStore(sqlDB)
	codes.UseFixedCode("123456")
	_, _, err = codes.Issue(phone)
	require.NoError(t, err)

	// Exactly one of several simultaneous uses of the right code succeeds.
	var wg sync.WaitGroup
	results := make(chan error, 4)
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results <- codes.Verify(phone, "123456")
		}()
	}
	wg.Wait()
	close(results)
	succeeded := 0
	for err := range results {
		if err == nil {
			succeeded++
		}
	}
	require.Equal(t, 1, succeeded)

	// Signing in must not hand out a fresh resend allowance.
	_, _, err = codes.Issue(phone)
	require.ErrorIs(t, err, auth.ErrSmsCooldown)

	other := "13900139000"
	_, _, err = codes.Issue(other)
	require.NoError(t, err)
	for range 5 {
		require.ErrorIs(t, codes.Verify(other, "000000"), auth.ErrSmsInvalidCode)
	}
	require.ErrorIs(t, codes.Verify(other, "123456"), auth.ErrSmsTooManyTries)
}

func TestLengthLimitsCountCharacters(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })
	store := auth.NewStore(sqlDB)

	user, err := store.CreateUser("alice", strings.Repeat("p", 72))
	require.NoError(t, err)

	nickname := strings.Repeat("练", 32)
	updated, err := store.UpdateProfile(user.ID, auth.ProfileUpdate{Nickname: &nickname})
	require.NoError(t, err)
	require.Equal(t, nickname, *updated.Nickname)

	tooLong := nickname + "练"
	_, err = store.UpdateProfile(user.ID, auth.ProfileUpdate{Nickname: &tooLong})
	require.ErrorIs(t, err, auth.ErrValidation)

	// bcrypt cannot hash these; it used to surface as a server error.
	_, err = store.CreateUser("bob", strings.Repeat("p", 73))
	require.ErrorIs(t, err, auth.ErrValidation)
	_, err = store.CreateUser("练", "secret12")
	require.ErrorIs(t, err, auth.ErrValidation)
}

func TestLoginAttemptsAreLimitedPerAccount(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	gin.SetMode(gin.TestMode)
	now := time.Now()
	h := auth.NewHandlers(auth.NewStore(sqlDB), auth.NewTokenManager("test"))
	h.LimitAttempts(func(ctx context.Context, key string, max int, window time.Duration) (bool, error) {
		return httpguard.Allow(ctx, sqlDB, key, max, window, now)
	})
	r := gin.New()
	r.POST("/login", h.Login)
	login := func(username string) int {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("POST", "/login",
			strings.NewReader(`{"username":"`+username+`","password":"nope-nope"}`)))
		return w.Code
	}
	for range 20 {
		require.Equal(t, http.StatusUnauthorized, login("alice"))
	}
	require.Equal(t, http.StatusTooManyRequests, login(" ALICE "))
	require.Equal(t, http.StatusUnauthorized, login("bob"))
}
