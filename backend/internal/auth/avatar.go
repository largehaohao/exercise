package auth

import (
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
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

type AvatarStore struct {
	dir string
}

func NewAvatarStore(dir string) (*AvatarStore, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, fmt.Errorf("create avatar dir: %w", err)
	}
	return &AvatarStore{dir: dir}, nil
}

func AvatarURLFor(userID int64) string {
	return fmt.Sprintf("%s%d", avatarURLPath, userID)
}

func (s *AvatarStore) Save(userID int64, file *multipart.FileHeader) (string, error) {
	if file.Size > maxAvatarBytes {
		return "", fmt.Errorf("%w: avatar must be at most 2 MiB", ErrValidation)
	}
	src, err := file.Open()
	if err != nil {
		return "", fmt.Errorf("open upload: %w", err)
	}
	defer src.Close()

	sniff := make([]byte, 512)
	n, err := src.Read(sniff)
	if err != nil && err != io.EOF {
		return "", fmt.Errorf("read upload: %w", err)
	}
	contentType := http.DetectContentType(sniff[:n])
	ext, ok := allowedAvatarTypes[contentType]
	if !ok {
		return "", fmt.Errorf("%w: avatar must be JPEG, PNG, or WebP", ErrValidation)
	}

	for _, oldExt := range []string{".jpg", ".png", ".webp"} {
		_ = os.Remove(s.avatarPath(userID, oldExt))
	}

	destPath := s.avatarPath(userID, ext)
	dest, err := os.Create(destPath)
	if err != nil {
		return "", fmt.Errorf("create avatar file: %w", err)
	}
	defer dest.Close()

	if _, err := dest.Write(sniff[:n]); err != nil {
		return "", fmt.Errorf("write avatar: %w", err)
	}
	if _, err := io.Copy(dest, src); err != nil {
		return "", fmt.Errorf("write avatar: %w", err)
	}
	return AvatarURLFor(userID), nil
}

func (s *AvatarStore) Open(userID int64) (path string, contentType string, err error) {
	for mime, ext := range allowedAvatarTypes {
		path = s.avatarPath(userID, ext)
		if _, statErr := os.Stat(path); statErr == nil {
			return path, mime, nil
		}
	}
	return "", "", os.ErrNotExist
}

func (s *AvatarStore) avatarPath(userID int64, ext string) string {
	return filepath.Join(s.dir, fmt.Sprintf("%d%s", userID, ext))
}

func isManagedAvatarURL(raw string) bool {
	return strings.HasPrefix(raw, avatarURLPath)
}
