package auth_test

import (
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
)

func TestNormalizePhone(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"13800138000", "13800138000"},
		{"+8613800138000", "13800138000"},
		{"+86 13800138000", "13800138000"},
		{"+86-138-0013-8000", "13800138000"},
		{"8613800138000", "13800138000"},
		{"008613800138000", "13800138000"},
	}
	for _, tc := range cases {
		got, err := auth.NormalizePhone(tc.in)
		require.NoError(t, err, tc.in)
		require.Equal(t, tc.want, got, tc.in)
	}

	_, err := auth.NormalizePhone("12345")
	require.Error(t, err)
}

func TestFindOrCreateByPhone(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	store := auth.NewStore(sqlDB)
	user, err := store.FindOrCreateByPhone("13800138000")
	require.NoError(t, err)
	require.Equal(t, "138****8000", user.Username)

	again, err := store.FindOrCreateByPhone("13800138000")
	require.NoError(t, err)
	require.Equal(t, user.ID, again.ID)
}

func TestSmsCodeIssueAndVerify(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	codes := auth.NewSmsCodeStore(sqlDB)
	code, cooldown, err := codes.Issue("13800138000")
	require.NoError(t, err)
	require.Len(t, code, 6)
	require.Equal(t, 60, cooldown)

	_, _, err = codes.Issue("13800138000")
	require.ErrorIs(t, err, auth.ErrSmsCooldown)

	require.NoError(t, codes.Verify("13800138000", code))
	require.ErrorIs(t, codes.Verify("13800138000", code), auth.ErrSmsInvalidCode)
}
