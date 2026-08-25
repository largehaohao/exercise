package sms

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

// AliyunProvider calls the Dypnsapi SMS verification APIs.
type AliyunProvider struct {
	accessKeyID     string
	accessKeySecret string
	signName        string
	templateCode    string
	client          *http.Client
}

func NewAliyun(accessKeyID, accessKeySecret, signName, templateCode string) *AliyunProvider {
	return &AliyunProvider{
		accessKeyID:     accessKeyID,
		accessKeySecret: accessKeySecret,
		signName:        signName,
		templateCode:    templateCode,
		client:          &http.Client{Timeout: 15 * time.Second},
	}
}

func (a *AliyunProvider) Send(ctx context.Context, phone, _ string) error {
	params := map[string]string{
		"Action":           "SendSmsVerifyCode",
		"Version":          "2017-05-25",
		"PhoneNumber":      phone,
		"SignName":         a.signName,
		"TemplateCode":     a.templateCode,
		"CodeLength":       "6",
		"ValidTime":        "300",
		"CodeType":         "1",
		"DuplicatePolicy":  "1",
		"Interval":         "60",
		"ReturnVerifyCode": "false",
	}
	var resp sendSmsVerifyCodeResponse
	if err := a.do(ctx, params, &resp); err != nil {
		return err
	}
	if !resp.Success {
		return fmt.Errorf("aliyun send sms: %s", resp.Message)
	}
	return nil
}

func (a *AliyunProvider) Verify(ctx context.Context, phone, code string) error {
	params := map[string]string{
		"Action":      "CheckSmsVerifyCode",
		"Version":     "2017-05-25",
		"PhoneNumber": phone,
		"VerifyCode":  code,
	}
	var resp checkSmsVerifyCodeResponse
	if err := a.do(ctx, params, &resp); err != nil {
		return err
	}
	if !resp.Success {
		return fmt.Errorf("aliyun verify sms: %s", resp.Message)
	}
	if !resp.Model.VerifyResult {
		return fmt.Errorf("invalid verification code")
	}
	return nil
}

func (a *AliyunProvider) UsesLocalVerification() bool {
	return false
}

type aliyunResponse struct {
	Code      string `json:"Code"`
	Message   string `json:"Message"`
	RequestID string `json:"RequestId"`
	Success   bool   `json:"Success"`
}

type sendSmsVerifyCodeResponse struct {
	aliyunResponse
}

type checkSmsVerifyCodeResponse struct {
	aliyunResponse
	Model struct {
		VerifyResult bool `json:"VerifyResult"`
	} `json:"Model"`
}

func (a *AliyunProvider) do(ctx context.Context, extra map[string]string, out any) error {
	params := map[string]string{
		"Format":           "JSON",
		"AccessKeyId":      a.accessKeyID,
		"SignatureMethod":  "HMAC-SHA1",
		"SignatureVersion": "1.0",
		"SignatureNonce":   fmt.Sprintf("%d", time.Now().UnixNano()),
		"Timestamp":        time.Now().UTC().Format("2006-01-02T15:04:05Z"),
	}
	for k, v := range extra {
		params[k] = v
	}
	params["Signature"] = signParams(params, a.accessKeySecret)

	form := url.Values{}
	for k, v := range params {
		form.Set(k, v)
	}
	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		"https://dypnsapi.aliyuncs.com/",
		strings.NewReader(form.Encode()),
	)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	res, err := a.client.Do(req)
	if err != nil {
		return fmt.Errorf("aliyun request: %w", err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(res.Body)
	if err != nil {
		return err
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("aliyun http %d: %s", res.StatusCode, string(body))
	}
	if err := json.Unmarshal(body, out); err != nil {
		return fmt.Errorf("aliyun decode: %w", err)
	}
	return nil
}

func signParams(params map[string]string, secret string) string {
	keys := make([]string, 0, len(params))
	for k := range params {
		if k != "Signature" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	var canonical bytes.Buffer
	for i, k := range keys {
		if i > 0 {
			canonical.WriteByte('&')
		}
		canonical.WriteString(percentEncode(k))
		canonical.WriteByte('=')
		canonical.WriteString(percentEncode(params[k]))
	}
	stringToSign := "POST&%2F&" + percentEncode(canonical.String())
	mac := hmac.New(sha1.New, []byte(secret+"&"))
	mac.Write([]byte(stringToSign))
	return base64.StdEncoding.EncodeToString(mac.Sum(nil))
}

func percentEncode(s string) string {
	encoded := url.QueryEscape(s)
	encoded = strings.ReplaceAll(encoded, "+", "%20")
	encoded = strings.ReplaceAll(encoded, "*", "%2A")
	encoded = strings.ReplaceAll(encoded, "%7E", "~")
	return encoded
}
