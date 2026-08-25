package auth

import (
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"strings"
)

type User struct {
	ID        int64   `json:"id"`
	Username  string  `json:"username"`
	Nickname  *string `json:"nickname,omitempty"`
	AvatarURL *string `json:"avatarUrl,omitempty"`
	Phone     *string `json:"phone,omitempty"`
	CreatedAt int64   `json:"createdAt"`
}

func (s *Store) SetAvatarURL(userID int64, avatarURL string) (User, error) {
	_, err := s.db.Exec(`UPDATE users SET avatar_url = ? WHERE id = ?`, avatarURL, userID)
	if err != nil {
		return User{}, fmt.Errorf("set avatar url: %w", err)
	}
	return s.GetByID(userID)
}

func (u User) DisplayName() string {
	return DisplayName(derefString(u.Nickname), u.Username)
}

type ProfileUpdate struct {
	Nickname  *string `json:"nickname"`
	AvatarURL *string `json:"avatarUrl"`
}

func scanUser(row scanner) (User, error) {
	var u User
	var nickname, avatarURL, phone sql.NullString
	err := row.Scan(&u.ID, &u.Username, &nickname, &avatarURL, &phone, &u.CreatedAt)
	if err != nil {
		return User{}, err
	}
	if nickname.Valid {
		u.Nickname = &nickname.String
	}
	if avatarURL.Valid {
		u.AvatarURL = &avatarURL.String
	}
	if phone.Valid {
		u.Phone = &phone.String
	}
	return u, nil
}

type scanner interface {
	Scan(dest ...any) error
}

const userSelect = `SELECT id, username, nickname, avatar_url, phone, created_at FROM users`

func (s *Store) GetByID(id int64) (User, error) {
	row := s.db.QueryRow(userSelect+` WHERE id = ?`, id)
	u, err := scanUser(row)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrUserNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("query user: %w", err)
	}
	return u, nil
}

func (s *Store) GetByPhone(phone string) (User, error) {
	row := s.db.QueryRow(userSelect+` WHERE phone = ?`, phone)
	u, err := scanUser(row)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrUserNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("query user by phone: %w", err)
	}
	return u, nil
}

func (s *Store) UpdateProfile(userID int64, update ProfileUpdate) (User, error) {
	setClauses := make([]string, 0, 2)
	args := make([]any, 0, 3)

	if update.Nickname != nil {
		nickname, err := normalizeNickname(update.Nickname)
		if err != nil {
			return User{}, err
		}
		setClauses = append(setClauses, "nickname = ?")
		args = append(args, nullString(nickname))
	}
	if update.AvatarURL != nil {
		avatarURL, err := normalizeAvatarURL(update.AvatarURL)
		if err != nil {
			return User{}, err
		}
		setClauses = append(setClauses, "avatar_url = ?")
		args = append(args, nullString(avatarURL))
	}
	if len(setClauses) == 0 {
		return s.GetByID(userID)
	}

	args = append(args, userID)
	query := fmt.Sprintf(`UPDATE users SET %s WHERE id = ?`, strings.Join(setClauses, ", "))
	_, err := s.db.Exec(query, args...)
	if err != nil {
		return User{}, fmt.Errorf("update profile: %w", err)
	}
	return s.GetByID(userID)
}

func normalizeNickname(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		empty := ""
		return &empty, nil
	}
	if len(trimmed) < 2 || len(trimmed) > 32 {
		return nil, fmt.Errorf("%w: nickname must be 2-32 characters", ErrValidation)
	}
	return &trimmed, nil
}

func normalizeAvatarURL(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		empty := ""
		return &empty, nil
	}
	if isManagedAvatarURL(trimmed) {
		return &trimmed, nil
	}
	if len(trimmed) > 2048 {
		return nil, fmt.Errorf("%w: avatar URL too long", ErrValidation)
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Host == "" {
		return nil, fmt.Errorf("%w: avatar URL must be http(s)", ErrValidation)
	}
	return &trimmed, nil
}

func nullString(value *string) sql.NullString {
	if value == nil {
		return sql.NullString{}
	}
	if *value == "" {
		return sql.NullString{}
	}
	return sql.NullString{String: *value, Valid: true}
}

func derefString(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
