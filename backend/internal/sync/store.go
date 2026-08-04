package sync

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
)

var ErrConflict = errors.New("snapshot conflict")

type TrainingData struct {
	Categories   json.RawMessage `json:"categories"`
	Exercises    json.RawMessage `json:"exercises"`
	Sessions     json.RawMessage `json:"sessions"`
	SessionItems json.RawMessage `json:"sessionItems"`
	Templates    json.RawMessage `json:"templates"`
}

type Snapshot struct {
	UpdatedAt int64         `json:"updatedAt"`
	Data      *TrainingData `json:"data"`
}

type Store struct {
	db *sql.DB
}

func NewStore(db *sql.DB) *Store {
	return &Store{db: db}
}

func (s *Store) Get(userID int64) (Snapshot, error) {
	var payload string
	var updatedAt int64
	err := s.db.QueryRow(
		`SELECT payload, updated_at FROM training_snapshots WHERE user_id = ?`,
		userID,
	).Scan(&payload, &updatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return Snapshot{UpdatedAt: 0, Data: nil}, nil
	}
	if err != nil {
		return Snapshot{}, fmt.Errorf("get snapshot: %w", err)
	}
	var data TrainingData
	if err := json.Unmarshal([]byte(payload), &data); err != nil {
		return Snapshot{}, fmt.Errorf("decode snapshot: %w", err)
	}
	return Snapshot{UpdatedAt: updatedAt, Data: &data}, nil
}

// Put writes the snapshot when clientUpdatedAt >= server updated_at.
// force=true skips the conflict check (client chose to overwrite cloud).
func (s *Store) Put(userID int64, clientUpdatedAt int64, data TrainingData, force bool) (Snapshot, error) {
	if err := validateData(data); err != nil {
		return Snapshot{}, err
	}
	payload, err := json.Marshal(data)
	if err != nil {
		return Snapshot{}, fmt.Errorf("encode snapshot: %w", err)
	}

	tx, err := s.db.Begin()
	if err != nil {
		return Snapshot{}, err
	}
	defer func() { _ = tx.Rollback() }()

	var serverUpdatedAt int64
	err = tx.QueryRow(
		`SELECT updated_at FROM training_snapshots WHERE user_id = ?`,
		userID,
	).Scan(&serverUpdatedAt)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return Snapshot{}, fmt.Errorf("read server snapshot: %w", err)
	}
	hasRow := err == nil

	if hasRow && !force && clientUpdatedAt < serverUpdatedAt {
		_ = tx.Rollback()
		existing, getErr := s.Get(userID)
		if getErr != nil {
			return Snapshot{}, getErr
		}
		return existing, ErrConflict
	}

	if clientUpdatedAt < 1 {
		clientUpdatedAt = 1
	}

	if hasRow {
		_, err = tx.Exec(
			`UPDATE training_snapshots SET payload = ?, updated_at = ? WHERE user_id = ?`,
			string(payload), clientUpdatedAt, userID,
		)
	} else {
		_, err = tx.Exec(
			`INSERT INTO training_snapshots (user_id, payload, updated_at) VALUES (?, ?, ?)`,
			userID, string(payload), clientUpdatedAt,
		)
	}
	if err != nil {
		return Snapshot{}, fmt.Errorf("write snapshot: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return Snapshot{}, err
	}
	return Snapshot{UpdatedAt: clientUpdatedAt, Data: &data}, nil
}

func validateData(data TrainingData) error {
	if data.Categories == nil || data.Exercises == nil || data.Sessions == nil ||
		data.SessionItems == nil || data.Templates == nil {
		return fmt.Errorf("validation failed: all snapshot arrays are required")
	}
	for _, raw := range []json.RawMessage{
		data.Categories, data.Exercises, data.Sessions, data.SessionItems, data.Templates,
	} {
		if !json.Valid(raw) {
			return fmt.Errorf("validation failed: invalid json array")
		}
		if len(raw) == 0 || raw[0] != '[' {
			return fmt.Errorf("validation failed: snapshot fields must be json arrays")
		}
	}
	return nil
}
