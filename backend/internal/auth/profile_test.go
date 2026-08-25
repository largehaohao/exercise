package auth_test

import (
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
)

func TestUpdateProfile(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	store := auth.NewStore(sqlDB)
	user, err := store.CreateUser("alice", "secret12")
	require.NoError(t, err)

	nickname := "Alice"
	avatar := "https://example.com/a.png"
	updated, err := store.UpdateProfile(user.ID, auth.ProfileUpdate{
		Nickname:  &nickname,
		AvatarURL: &avatar,
	})
	require.NoError(t, err)
	require.NotNil(t, updated.Nickname)
	require.Equal(t, "Alice", *updated.Nickname)
	require.NotNil(t, updated.AvatarURL)
	require.Equal(t, avatar, *updated.AvatarURL)
	require.Equal(t, "Alice", updated.DisplayName())
}
