package sync

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
)

var (
	ErrConflict   = errors.New("snapshot conflict")
	ErrValidation = errors.New("validation failed")
)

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

type RawSnapshot struct {
	UpdatedAt int64           `json:"updatedAt"`
	Data      json.RawMessage `json:"data"`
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

// GetRaw returns the stored snapshot JSON without decoding and re-encoding it.
func (s *Store) GetRaw(userID int64) (RawSnapshot, error) {
	var payload string
	var updatedAt int64
	err := s.db.QueryRow(
		`SELECT payload, updated_at FROM training_snapshots WHERE user_id = ?`,
		userID,
	).Scan(&payload, &updatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return RawSnapshot{UpdatedAt: 0, Data: json.RawMessage("null")}, nil
	}
	if err != nil {
		return RawSnapshot{}, fmt.Errorf("get snapshot: %w", err)
	}
	return RawSnapshot{UpdatedAt: updatedAt, Data: json.RawMessage(payload)}, nil
}

// UpdatedAt returns only the revision, so an unchanged snapshot can be answered
// without loading it. Zero means there is none.
func (s *Store) UpdatedAt(userID int64) (int64, error) {
	var updatedAt int64
	err := s.db.QueryRow(
		`SELECT updated_at FROM training_snapshots WHERE user_id = ?`, userID,
	).Scan(&updatedAt)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("get snapshot revision: %w", err)
	}
	return updatedAt, nil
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

	if clientUpdatedAt < 1 {
		clientUpdatedAt = 1
	}

	// Checking and writing in one statement means two devices pushing at the
	// same moment cannot both pass the check, and the stored payload is not
	// read back unless there is a conflict to report.
	res, err := s.db.Exec(`
INSERT INTO training_snapshots (user_id, payload, updated_at) VALUES (?, ?, ?)
ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
WHERE ? OR excluded.updated_at >= training_snapshots.updated_at`,
		userID, string(payload), clientUpdatedAt, force,
	)
	if err != nil {
		return Snapshot{}, fmt.Errorf("write snapshot: %w", err)
	}
	written, err := res.RowsAffected()
	if err != nil {
		return Snapshot{}, fmt.Errorf("write snapshot: %w", err)
	}
	if written == 0 {
		current, err := s.Get(userID)
		if err != nil {
			return Snapshot{}, err
		}
		return current, ErrConflict
	}
	return Snapshot{UpdatedAt: clientUpdatedAt, Data: &data}, nil
}

func validateData(data TrainingData) error {
	if data.Categories == nil || data.Exercises == nil || data.Sessions == nil ||
		data.SessionItems == nil || data.Templates == nil {
		return fmt.Errorf("%w: all snapshot arrays are required", ErrValidation)
	}
	for _, raw := range []json.RawMessage{
		data.Categories, data.Exercises, data.Sessions, data.SessionItems, data.Templates,
	} {
		if !json.Valid(raw) {
			return fmt.Errorf("%w: invalid json array", ErrValidation)
		}
		if len(raw) == 0 || raw[0] != '[' {
			return fmt.Errorf("%w: snapshot fields must be json arrays", ErrValidation)
		}
	}
	return nil
}
