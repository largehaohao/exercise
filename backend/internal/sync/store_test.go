package sync_test

import (
	"encoding/json"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	"github.com/zhanghao/daily-training/backend/internal/sync"
)

func emptyData() sync.TrainingData {
	arr := json.RawMessage("[]")
	return sync.TrainingData{
		Categories:   arr,
		Exercises:    arr,
		Sessions:     arr,
		SessionItems: arr,
		Templates:    arr,
	}
}

func TestSnapshotLWWAndConflict(t *testing.T) {
	sqlDB, err := db.Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	require.NoError(t, err)
	t.Cleanup(func() { _ = sqlDB.Close() })

	user, err := auth.NewStore(sqlDB).CreateUser("bob", "secret12")
	require.NoError(t, err)

	store := sync.NewStore(sqlDB)
	empty, err := store.Get(user.ID)
	require.NoError(t, err)
	require.Nil(t, empty.Data)

	data := emptyData()
	data.Categories = json.RawMessage(`[{"id":1,"name":"核心","sortOrder":0}]`)

	saved, err := store.Put(user.ID, 100, data, false)
	require.NoError(t, err)
	require.Equal(t, int64(100), saved.UpdatedAt)
	require.NotNil(t, saved.Data)

	older := emptyData()
	_, err = store.Put(user.ID, 50, older, false)
	require.ErrorIs(t, err, sync.ErrConflict)

	forced, err := store.Put(user.ID, 50, older, true)
	require.NoError(t, err)
	require.Equal(t, int64(50), forced.UpdatedAt)

	newer := emptyData()
	newer.Categories = json.RawMessage(`[{"id":1,"name":"背部","sortOrder":0}]`)
	updated, err := store.Put(user.ID, 200, newer, false)
	require.NoError(t, err)
	require.Equal(t, int64(200), updated.UpdatedAt)

	got, err := store.Get(user.ID)
	require.NoError(t, err)
	require.Equal(t, int64(200), got.UpdatedAt)
	require.JSONEq(t, `[{"id":1,"name":"背部","sortOrder":0}]`, string(got.Data.Categories))
}
