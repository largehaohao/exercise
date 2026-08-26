package wechat

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"strings"
	"time"
)

type Service struct {
	store    *Store
	provider Provider
	tokens   *auth.TokenManager
}

func NewService(s *Store, p Provider, t *auth.TokenManager) *Service { return &Service{s, p, t} }
func hash(v string) string                                           { h := sha256.Sum256([]byte(v)); return hex.EncodeToString(h[:]) }
func random() string {
	var b [32]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b[:])
}
func validSecret(v string) bool {
	b, err := hex.DecodeString(v)
	return err == nil && len(b) == 32 && v == strings.ToLower(v)
}
func (s *Service) Start(ctx context.Context, intent, challenge string, uid int64) (string, error) {
	if s.provider == nil {
		return "", ErrUnavailable
	}
	if !validSecret(challenge) || intent != "login" && intent != "bind" || intent == "bind" && uid <= 0 || intent == "login" && uid != 0 {
		return "", ErrInvalid
	}
	if err := s.store.cleanup(ctx); err != nil {
		return "", err
	}
	state := random()
	_, err := s.store.db.ExecContext(ctx, `INSERT INTO wechat_auth_sessions(state_hash,challenge,intent,user_id,expires_at) VALUES(?,?,?,?,?)`, hash(state), challenge, intent, uid, s.store.now().Add(5*time.Minute).UnixMilli())
	if err != nil {
		return "", err
	}
	return s.provider.AuthorizationURL(state), nil
}
func (s *Service) Callback(ctx context.Context, code, state string) (string, error) {
	if s.provider == nil {
		return "", ErrUnavailable
	}
	if !validSecret(state) || code == "" || len(code) > 1024 {
		return "", ErrInvalid
	}
	var challenge, intent string
	var uid int64
	now := s.store.now()
	err := s.store.db.QueryRowContext(ctx, `UPDATE wechat_auth_sessions SET consumed_at=? WHERE state_hash=? AND consumed_at IS NULL AND expires_at>? RETURNING challenge,intent,user_id`, now.UnixMilli(), hash(state), now.UnixMilli()).Scan(&challenge, &intent, &uid)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrExpired
	}
	if err != nil {
		return "", err
	}
	id, err := s.provider.Exchange(ctx, code)
	if err != nil {
		return "", err
	}
	if id.OpenID == "" || id.AppID == "" || id.Realm != "live" && id.Realm != "mock" {
		return "", ErrInvalid
	}
	data, err := json.Marshal(id)
	if err != nil {
		return "", err
	}
	ticket := random()
	_, err = s.store.db.ExecContext(ctx, `INSERT INTO wechat_handoffs(ticket_hash,challenge,intent,user_id,identity_json,expires_at) VALUES(?,?,?,?,?,?)`, hash(ticket), challenge, intent, uid, string(data), s.store.now().Add(time.Minute).UnixMilli())
	if err != nil {
		return "", err
	}
	return ticket, nil
}
func (s *Service) Preview(ctx context.Context, ticket, verifier string, uid int64) (Identity, error) {
	if !validSecret(ticket) || !validSecret(verifier) || uid <= 0 {
		return Identity{}, ErrInvalid
	}
	var data string
	err := s.store.db.QueryRowContext(ctx, `SELECT identity_json FROM wechat_handoffs WHERE ticket_hash=? AND challenge=? AND intent='bind' AND user_id=? AND consumed_at IS NULL AND expires_at>?`, hash(ticket), hash(verifier), uid, s.store.now().UnixMilli()).Scan(&data)
	if errors.Is(err, sql.ErrNoRows) {
		return Identity{}, ErrInvalid
	}
	if err != nil {
		return Identity{}, err
	}
	var id Identity
	err = json.Unmarshal([]byte(data), &id)
	return id, err
}
func (s *Service) Exchange(ctx context.Context, ticket, verifier string, uid int64) (AuthResult, error) {
	if !validSecret(ticket) || !validSecret(verifier) {
		return AuthResult{}, ErrInvalid
	}
	tx, err := s.store.db.BeginTx(ctx, nil)
	if err != nil {
		return AuthResult{}, err
	}
	defer tx.Rollback()
	var data, intent string
	var owner int64
	now := s.store.now().UnixMilli()
	err = tx.QueryRowContext(ctx, `UPDATE wechat_handoffs SET consumed_at=? WHERE ticket_hash=? AND challenge=? AND consumed_at IS NULL AND expires_at>? RETURNING identity_json,intent,user_id`, now, hash(ticket), hash(verifier), now).Scan(&data, &intent, &owner)
	if errors.Is(err, sql.ErrNoRows) {
		return AuthResult{}, ErrInvalid
	}
	if err != nil {
		return AuthResult{}, err
	}
	if intent == "bind" && (uid <= 0 || uid != owner) || intent == "login" && uid != 0 {
		return AuthResult{}, ErrInvalid
	}
	var id Identity
	if err = json.Unmarshal([]byte(data), &id); err != nil {
		return AuthResult{}, err
	}
	var linked int64
	err = tx.QueryRowContext(ctx, `SELECT user_id FROM wechat_identities WHERE realm=? AND appid=? AND openid=?`, id.Realm, id.AppID, id.OpenID).Scan(&linked)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return AuthResult{}, err
	}
	if intent == "bind" {
		if linked != 0 && linked != uid {
			return AuthResult{}, ErrConflict
		}
		owner = uid
		var exists int
		if err = tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM users WHERE id=?`, owner).Scan(&exists); err != nil {
			return AuthResult{}, err
		}
		if exists != 1 {
			return AuthResult{}, ErrInvalid
		}
	} else if linked != 0 {
		owner = linked
	} else {
		result, e := tx.ExecContext(ctx, `INSERT INTO users(username,password_hash,nickname,created_at) VALUES(?,'',?,?)`, "wx_"+random()[:24], id.Nickname, now)
		if e != nil {
			return AuthResult{}, e
		}
		owner, e = result.LastInsertId()
		if e != nil {
			return AuthResult{}, e
		}
	}
	if linked == 0 {
		var count int
		if err = tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM wechat_identities WHERE realm=? AND appid=? AND user_id=?`, id.Realm, id.AppID, owner).Scan(&count); err != nil {
			return AuthResult{}, err
		}
		if count > 0 {
			return AuthResult{}, ErrConflict
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO wechat_identities(realm,appid,openid,user_id,unionid,namespace) VALUES(?,?,?,?,?,?)`, id.Realm, id.AppID, id.OpenID, owner, id.UnionID, id.Namespace)
		if err != nil {
			return AuthResult{}, err
		}
	}
	if err = tx.Commit(); err != nil {
		return AuthResult{}, err
	}
	user, err := auth.NewStore(s.store.db).GetByID(owner)
	if err != nil {
		return AuthResult{}, err
	}
	user.WechatLinked = true
	result := AuthResult{User: user, Intent: intent}
	if intent == "login" {
		result.Token, err = s.tokens.Issue(user)
	}
	return result, err
}
