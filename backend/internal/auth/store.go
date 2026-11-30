package auth

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
)

var (
	ErrUserExists      = errors.New("username already taken")
	ErrInvalidCreds    = errors.New("invalid username or password")
	ErrUserNotFound    = errors.New("user not found")
	ErrValidation      = errors.New("validation failed")
	ErrPhoneExists     = errors.New("phone already registered")
)

type Store struct {
	db *sql.DB
}

func NewStore(db *sql.DB) *Store {
	return &Store{db: db}
}

func (s *Store) CreateUser(username, password string) (User, error) {
	username = strings.TrimSpace(username)
	if err := validateCredentials(username, password); err != nil {
		return User{}, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return User{}, fmt.Errorf("hash password: %w", err)
	}
	now := time.Now().UnixMilli()
	var id int64
	err = s.db.QueryRow(
		`INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?) RETURNING id`,
		username, string(hash), now,
	).Scan(&id)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "unique") {
			return User{}, ErrUserExists
		}
		return User{}, fmt.Errorf("insert user: %w", err)
	}
	return s.GetByID(id)
}

func (s *Store) Authenticate(username, password string) (User, error) {
	username = strings.TrimSpace(username)
	if username == "" || password == "" {
		return User{}, ErrInvalidCreds
	}
	var id int64
	var hash string
	err := s.db.QueryRow(
		`SELECT id, password_hash FROM users WHERE username = ? COLLATE NOCASE`,
		username,
	).Scan(&id, &hash)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrInvalidCreds
	}
	if err != nil {
		return User{}, fmt.Errorf("query user: %w", err)
	}
	if hash == "" {
		return User{}, ErrInvalidCreds
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) != nil {
		return User{}, ErrInvalidCreds
	}
	return s.GetByID(id)
}

func (s *Store) FindOrCreateByPhone(phone string) (User, error) {
	if u, err := s.GetByPhone(phone); err == nil {
		return u, nil
	} else if !errors.Is(err, ErrUserNotFound) {
		return User{}, err
	}

	masked := MaskPhone(phone)
	now := time.Now().UnixMilli()
	// First try the clean masked phone; if another user already owns the same
	// masked prefix/suffix (e.g. 13800001234 vs 13899991234), fall back to a
	// unique random suffix so the second phone can still register.
	for attempt := 0; attempt < 5; attempt++ {
		username := masked
		if attempt > 0 {
			var suffix [3]byte
			if _, err := rand.Read(suffix[:]); err != nil {
				return User{}, fmt.Errorf("generate phone username: %w", err)
			}
			username = fmt.Sprintf("%s_%s", masked, hex.EncodeToString(suffix[:]))
		}
		var id int64
		err := s.db.QueryRow(
			`INSERT INTO users (username, password_hash, phone, created_at) VALUES (?, '', ?, ?) RETURNING id`,
			username, phone, now,
		).Scan(&id)
		if err == nil {
			return s.GetByID(id)
		}
		if strings.Contains(strings.ToLower(err.Error()), "unique") {
			// If another request raced for the exact same phone, return it.
			if existing, getErr := s.GetByPhone(phone); getErr == nil {
				return existing, nil
			}
			// Otherwise it was a masked-username collision; retry with suffix.
			continue
		}
		return User{}, fmt.Errorf("insert phone user: %w", err)
	}
	return User{}, fmt.Errorf("insert phone user: exhausted unique username retries")
}

func validateCredentials(username, password string) error {
	if len(username) < 2 || len(username) > 64 {
		return fmt.Errorf("%w: username must be 2-64 characters", ErrValidation)
	}
	if len(password) < 6 || len(password) > 128 {
		return fmt.Errorf("%w: password must be 6-128 characters", ErrValidation)
	}
	return nil
}
