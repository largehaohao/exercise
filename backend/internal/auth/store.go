package auth

import (
	"database/sql"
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

	username := MaskPhone(phone)
	now := time.Now().UnixMilli()
	var id int64
	err := s.db.QueryRow(
		`INSERT INTO users (username, password_hash, phone, created_at) VALUES (?, '', ?, ?) RETURNING id`,
		username, phone, now,
	).Scan(&id)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "unique") {
			// Race: another request created the user.
			return s.GetByPhone(phone)
		}
		return User{}, fmt.Errorf("insert phone user: %w", err)
	}
	return s.GetByID(id)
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
