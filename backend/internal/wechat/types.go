package wechat

import (
	"context"
	"errors"
	"github.com/zhanghao/daily-training/backend/internal/auth"
)

var (
	ErrUnavailable = errors.New("wechat unavailable")
	ErrInvalid     = errors.New("invalid authorization")
	ErrExpired     = errors.New("authorization expired or consumed")
	ErrConflict    = errors.New("wechat already linked to an account")
)

type Identity struct{ Realm, AppID, OpenID, UnionID, Namespace, Nickname, AvatarURL string }
type Provider interface {
	AuthorizationURL(string) string
	Exchange(context.Context, string) (Identity, error)
}
type AuthResult struct {
	User   auth.User `json:"user"`
	Token  string    `json:"token,omitempty"`
	Intent string    `json:"intent"`
}
