package wechat

import (
	"context"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"io"
	"net/http"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestOfficialProviderValidatesIdentityAndProviderErrors(t *testing.T) {
	for _, tc := range []struct {
		name, token, profile string
		valid                bool
	}{
		{"valid", `{"access_token":"token","openid":"one","scope":"snsapi_login"}`, `{"openid":"one","nickname":"name","unionid":"union"}`, true},
		{"provider error", `{"errcode":40029}`, `{}`, false},
		{"mismatched identity", `{"access_token":"token","openid":"one","scope":"snsapi_login"}`, `{"openid":"other"}`, false},
		{"missing scope", `{"access_token":"token","openid":"one"}`, `{"openid":"one"}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
				if r.URL.Host != "api.weixin.qq.com" || r.URL.Scheme != "https" {
					t.Fatal("untrusted destination")
				}
				body := tc.token
				if r.URL.Path == "/sns/userinfo" {
					body = tc.profile
					if r.URL.Query().Get("openid") != "one" {
						t.Fatal("wrong openid")
					}
				}
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
			})}
			p, _ := NewOfficialProvider(config.FeatureConfig{WechatAppID: "app", WechatSecret: "test", WechatCallbackURL: "https://example.com/callback"}, client)
			id, err := p.Exchange(context.Background(), "code")
			if (err == nil) != tc.valid {
				t.Fatalf("identity=%+v err=%v", id, err)
			}
		})
	}
}
