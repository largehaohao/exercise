package wechat

import (
	"context"
	"encoding/json"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type officialProvider struct {
	cfg    config.FeatureConfig
	client *http.Client
}

func NewOfficialProvider(cfg config.FeatureConfig, client *http.Client) (Provider, error) {
	if cfg.WechatAppID == "" || cfg.WechatSecret == "" {
		return nil, ErrUnavailable
	}
	c := http.Client{Timeout: 8 * time.Second}
	if client != nil {
		c = *client
		c.Timeout = 8 * time.Second
	}
	c.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return &officialProvider{cfg: cfg, client: &c}, nil
}
func (p *officialProvider) AuthorizationURL(state string) string {
	q := url.Values{"appid": {p.cfg.WechatAppID}, "redirect_uri": {p.cfg.WechatCallbackURL}, "response_type": {"code"}, "scope": {"snsapi_login"}, "state": {state}}
	return "https://open.weixin.qq.com/connect/qrconnect?" + q.Encode() + "#wechat_redirect"
}
func (p *officialProvider) get(ctx context.Context, path string, q url.Values, out any) error {
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.weixin.qq.com"+path+"?"+q.Encode(), nil)
	if err != nil {
		return ErrInvalid
	}
	res, err := p.client.Do(r)
	if err != nil {
		return ErrUnavailable
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return ErrUnavailable
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, (1<<20)+1))
	if err != nil || len(data) > 1<<20 {
		return ErrInvalid
	}
	var status struct {
		ErrorCode int `json:"errcode"`
	}
	if json.Unmarshal(data, &status) != nil || status.ErrorCode != 0 {
		return ErrInvalid
	}
	if json.Unmarshal(data, out) != nil {
		return ErrInvalid
	}
	return nil
}
func (p *officialProvider) Exchange(ctx context.Context, code string) (Identity, error) {
	var token struct {
		AccessToken string `json:"access_token"`
		OpenID      string `json:"openid"`
		Scope       string `json:"scope"`
		UnionID     string `json:"unionid"`
	}
	err := p.get(ctx, "/sns/oauth2/access_token", url.Values{"appid": {p.cfg.WechatAppID}, "secret": {p.cfg.WechatSecret}, "code": {code}, "grant_type": {"authorization_code"}}, &token)
	if err != nil {
		return Identity{}, err
	}
	scopeOK := false
	for _, v := range strings.Split(token.Scope, ",") {
		if v == "snsapi_login" {
			scopeOK = true
		}
	}
	if token.AccessToken == "" || token.OpenID == "" || !scopeOK {
		return Identity{}, ErrInvalid
	}
	var info struct {
		OpenID    string `json:"openid"`
		Nickname  string `json:"nickname"`
		AvatarURL string `json:"headimgurl"`
		UnionID   string `json:"unionid"`
	}
	err = p.get(ctx, "/sns/userinfo", url.Values{"access_token": {token.AccessToken}, "openid": {token.OpenID}, "lang": {"zh_CN"}}, &info)
	if err != nil {
		return Identity{}, err
	}
	if info.OpenID != token.OpenID || token.UnionID != "" && info.UnionID != "" && token.UnionID != info.UnionID {
		return Identity{}, ErrInvalid
	}
	if info.UnionID == "" {
		info.UnionID = token.UnionID
	}
	// Profiles are display-only; never use nickname or unionid to merge accounts.
	return Identity{Realm: "live", AppID: p.cfg.WechatAppID, OpenID: token.OpenID, UnionID: info.UnionID, Namespace: p.cfg.WechatNamespace, Nickname: info.Nickname, AvatarURL: info.AvatarURL}, nil
}

type mockProvider struct{ appID string }

func NewMockProvider(appID string) Provider {
	if appID == "" {
		appID = "local-development"
	}
	return mockProvider{appID}
}
func (p mockProvider) AuthorizationURL(state string) string {
	return "/api/v1/auth/wechat/mock?state=" + url.QueryEscape(state)
}
func (p mockProvider) Exchange(_ context.Context, code string) (Identity, error) {
	if code != "local-demo-confirmed" {
		return Identity{}, ErrInvalid
	}
	return Identity{Realm: "mock", AppID: p.appID, OpenID: "local-demo", Nickname: "开发模拟微信用户"}, nil
}
