package auth_test

import (
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
)

func TestRegisterLoginAndToken(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	store := auth.NewStore(sqlDB)
	tokens := auth.NewTokenManager("test-secret")

	user, err := store.CreateUser("alice", "secret12")
	require.NoError(t, err)
	require.Greater(t, user.ID, int64(0))

	_, err = store.CreateUser("Alice", "otherpass")
	require.ErrorIs(t, err, auth.ErrUserExists)

	got, err := store.Authenticate("alice", "secret12")
	require.NoError(t, err)
	require.Equal(t, user.ID, got.ID)

	_, err = store.Authenticate("alice", "wrong")
	require.ErrorIs(t, err, auth.ErrInvalidCreds)

	token, err := tokens.Issue(user)
	require.NoError(t, err)
	claims, err := tokens.Parse(token)
	require.NoError(t, err)
	require.Equal(t, user.ID, claims.UserID)
	require.Equal(t, "alice", claims.Username)
}

func TestFindOrCreateByPhoneWithSameMaskedDigits(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	store := auth.NewStore(sqlDB)
	u1, err := store.FindOrCreateByPhone("13800001234")
	require.NoError(t, err)
	u2, err := store.FindOrCreateByPhone("13899991234")
	require.NoError(t, err)
	require.NotEqual(t, u1.ID, u2.ID)
	require.NotEqual(t, u1.Username, u2.Username)

	again, err := store.FindOrCreateByPhone("13899991234")
	require.NoError(t, err)
	require.Equal(t, u2.ID, again.ID)
}
