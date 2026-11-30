package auth

import (
	"bytes"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
)

const (
	maxAvatarBytes = 2 << 20 // 2 MiB
	avatarURLPath  = "/api/v1/auth/avatars/"
)

var allowedAvatarTypes = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
}

func AvatarURLFor(userID int64) string {
	return fmt.Sprintf("%s%d", avatarURLPath, userID)
}

func (s *Store) SaveAvatar(userID int64, file *multipart.FileHeader) (User, error) {
	if file.Size > maxAvatarBytes {
		return User{}, fmt.Errorf("%w: avatar must be at most 2 MiB", ErrValidation)
	}
	src, err := file.Open()
	if err != nil {
		return User{}, fmt.Errorf("open upload: %w", err)
	}
	defer src.Close()

	sniff := make([]byte, 512)
	n, err := src.Read(sniff)
	if err != nil && err != io.EOF {
		return User{}, fmt.Errorf("read upload: %w", err)
	}
	contentType := http.DetectContentType(sniff[:n])
	if _, ok := allowedAvatarTypes[contentType]; !ok {
		return User{}, fmt.Errorf("%w: avatar must be JPEG, PNG, or WebP", ErrValidation)
	}

	var buf bytes.Buffer
	if file.Size > 0 && file.Size <= maxAvatarBytes {
		buf.Grow(int(file.Size))
	}
	if _, err := buf.Write(sniff[:n]); err != nil {
		return User{}, fmt.Errorf("buffer avatar: %w", err)
	}
	remaining := int64(maxAvatarBytes - n + 1)
	if _, err := io.Copy(&buf, io.LimitReader(src, remaining)); err != nil {
		return User{}, fmt.Errorf("read avatar: %w", err)
	}
	data := buf.Bytes()
	if len(data) > maxAvatarBytes {
		return User{}, fmt.Errorf("%w: avatar must be at most 2 MiB", ErrValidation)
	}

	avatarURL := AvatarURLFor(userID)
	_, err = s.db.Exec(
		`UPDATE users SET avatar_data = ?, avatar_content_type = ?, avatar_url = ? WHERE id = ?`,
		data, contentType, avatarURL, userID,
	)
	if err != nil {
		return User{}, fmt.Errorf("save avatar: %w", err)
	}
	return s.GetByID(userID)
}

func (s *Store) GetAvatar(userID int64) ([]byte, string, error) {
	var data []byte
	var contentType sql.NullString
	err := s.db.QueryRow(
		`SELECT avatar_data, avatar_content_type FROM users WHERE id = ?`,
		userID,
	).Scan(&data, &contentType)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", ErrUserNotFound
	}
	if err != nil {
		return nil, "", fmt.Errorf("query avatar: %w", err)
	}
	if len(data) == 0 || !contentType.Valid || contentType.String == "" {
		return nil, "", sql.ErrNoRows
	}
	return data, contentType.String, nil
}

func isManagedAvatarURL(raw string) bool {
	return strings.HasPrefix(raw, avatarURLPath)
}
