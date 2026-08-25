package sms

import (
	"fmt"
	"strings"

	"github.com/zhanghao/daily-training/backend/internal/config"
)

func NewProvider(cfg config.Config) (Provider, error) {
	switch strings.ToLower(strings.TrimSpace(cfg.SMSProvider)) {
	case "", "mock":
		return NewMock(), nil
	case "aliyun":
		if cfg.AliyunAccessKeyID == "" || cfg.AliyunAccessKeySecret == "" {
			return nil, fmt.Errorf("ALIYUN_ACCESS_KEY_ID and ALIYUN_ACCESS_KEY_SECRET are required")
		}
		if cfg.AliyunSMSSignName == "" || cfg.AliyunSMSTemplateCode == "" {
			return nil, fmt.Errorf("ALIYUN_SMS_SIGN_NAME and ALIYUN_SMS_TEMPLATE_CODE are required")
		}
		return NewAliyun(
			cfg.AliyunAccessKeyID,
			cfg.AliyunAccessKeySecret,
			cfg.AliyunSMSSignName,
			cfg.AliyunSMSTemplateCode,
		), nil
	default:
		return nil, fmt.Errorf("unknown SMS_PROVIDER: %q", cfg.SMSProvider)
	}
}
