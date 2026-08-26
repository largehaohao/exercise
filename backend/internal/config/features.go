package config

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

type Capability struct {
	Mode      string `json:"mode"`
	Available bool   `json:"available"`
	Reason    string `json:"reason,omitempty"`
}
type Capabilities struct {
	Wechat       Capability `json:"wechat"`
	Payment      Capability `json:"payment"`
	SalesEnabled bool       `json:"salesEnabled"`
}
type FeatureConfig struct {
	AppEnv, WechatMode, PaymentMode, ListenHost, DevelopmentDBPath           string
	AllowMock, SalesEnabled                                                  bool
	WebOrigin, WechatAppID, WechatSecret, WechatNamespace, WechatCallbackURL string
	PayAppID, MerchantID, MerchantSerial, MerchantPrivateKey, APIv3Key       string
	PayPublicKeyID, PayPublicKey, PayNotifyURL                               string
}

func loadFeatures() FeatureConfig {
	return FeatureConfig{
		AppEnv: os.Getenv("APP_ENV"), WechatMode: getenv("WECHAT_MODE", "disabled"), PaymentMode: getenv("WECHAT_PAY_MODE", "disabled"),
		AllowMock: os.Getenv("ALLOW_FEATURE_MOCK") == "true", SalesEnabled: os.Getenv("MEMBERSHIP_SALES_ENABLED") == "true",
		ListenHost: os.Getenv("LISTEN_HOST"), DevelopmentDBPath: os.Getenv("FEATURE_MOCK_DB_PATH"), WebOrigin: os.Getenv("WEB_ORIGIN"),
		WechatAppID: os.Getenv("WECHAT_APP_ID"), WechatSecret: os.Getenv("WECHAT_APP_SECRET"), WechatNamespace: os.Getenv("WECHAT_NAMESPACE"), WechatCallbackURL: os.Getenv("WECHAT_CALLBACK_URL"),
		PayAppID: os.Getenv("WECHAT_PAY_APP_ID"), MerchantID: os.Getenv("WECHAT_PAY_MCH_ID"), MerchantSerial: os.Getenv("WECHAT_PAY_MERCHANT_SERIAL"),
		MerchantPrivateKey: os.Getenv("WECHAT_PAY_PRIVATE_KEY_PATH"), APIv3Key: os.Getenv("WECHAT_PAY_API_V3_KEY"),
		PayPublicKeyID: os.Getenv("WECHAT_PAY_PUBLIC_KEY_ID"), PayPublicKey: os.Getenv("WECHAT_PAY_PUBLIC_KEY_PATH"), PayNotifyURL: os.Getenv("WECHAT_PAY_NOTIFY_URL"),
	}
}

func (f FeatureConfig) Validate(c Config) error {
	for _, m := range []string{f.WechatMode, f.PaymentMode} {
		if m != "" && m != "disabled" && m != "mock" && m != "live" {
			return fmt.Errorf("invalid WeChat feature mode")
		}
	}
	if f.WechatMode != "mock" && f.PaymentMode != "mock" {
		return nil
	}
	ip := net.ParseIP(f.ListenHost)
	origin, err := url.Parse(f.WebOrigin)
	localOrigin := err == nil && origin != nil && (origin.Hostname() == "localhost" || net.ParseIP(origin.Hostname()).IsLoopback()) && (origin.Scheme == "http" || origin.Scheme == "https") && origin.User == nil && origin.RawQuery == "" && origin.Fragment == "" && origin.Path == ""
	actual, _ := filepath.Abs(c.DBPath)
	isolated, _ := filepath.Abs(f.DevelopmentDBPath)
	defaultDB, _ := filepath.Abs("data/training.db")
	for _, p := range []*string{&actual, &isolated, &defaultDB} {
		if resolved, e := filepath.EvalSymlinks(*p); e == nil {
			*p = resolved
		}
	}
	if f.AppEnv != "development" || !f.AllowMock || os.Getenv("VERCEL") != "" || c.UseTurso() || ip == nil || !ip.IsLoopback() || !localOrigin || f.DevelopmentDBPath == "" || actual != isolated || actual == defaultDB || strings.Contains(c.DBPath, ":") {
		return fmt.Errorf("mock features require explicit development, loopback listener/origin and isolated local FEATURE_MOCK_DB_PATH; remote deployment is forbidden")
	}
	return nil
}

func secureURL(raw string, origin bool) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && u.Host != "" && u.User == nil && u.Fragment == "" && u.RawQuery == "" && (!origin || u.Path == "")
}
func capability(mode string, configured bool) Capability {
	if mode == "" {
		mode = "disabled"
	}
	c := Capability{Mode: mode, Available: mode == "mock" || mode == "live" && configured}
	if !c.Available {
		c.Reason = "暂未开通"
	}
	return c
}
func (f FeatureConfig) Capabilities() Capabilities {
	w := capability(f.WechatMode, f.WechatAppID != "" && f.WechatSecret != "" && secureURL(f.WechatCallbackURL, false) && secureURL(f.WebOrigin, true))
	p := capability(f.PaymentMode, f.PayAppID != "" && f.MerchantID != "" && f.MerchantSerial != "" && f.MerchantPrivateKey != "" && len(f.APIv3Key) == 32 && f.PayPublicKeyID != "" && f.PayPublicKey != "" && secureURL(f.PayNotifyURL, false))
	return Capabilities{Wechat: w, Payment: p, SalesEnabled: f.SalesEnabled && p.Available}
}
func (f FeatureConfig) PaymentEnvironment() string {
	if f.PaymentMode == "mock" {
		return "mock"
	}
	return "live"
}
func (f FeatureConfig) WechatRealm() string {
	if f.WechatMode == "mock" {
		return "mock"
	}
	return "live"
}
