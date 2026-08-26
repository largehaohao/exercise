package billing

import (
	"bytes"
	"crypto"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"github.com/wechatpay-apiv3/wechatpay-go/core/auth/verifiers"
	"github.com/wechatpay-apiv3/wechatpay-go/core/notify"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

const testAPIKey = "0123456789abcdef0123456789abcdef"

func signedNotify(t *testing.T, key *rsa.PrivateKey, p VerifiedPayment, mutation string) *http.Request {
	t.Helper()
	plain, _ := json.Marshal(map[string]any{"out_trade_no": p.OrderID, "transaction_id": p.TransactionID, "mchid": p.MerchantID, "appid": p.AppID, "trade_state": "SUCCESS", "trade_type": "NATIVE", "amount": map[string]any{"total": p.Total, "payer_total": 1, "currency": p.Currency}})
	block, _ := aes.NewCipher([]byte(testAPIKey))
	aead, _ := cipher.NewGCM(block)
	nonce := "0123456789ab"
	encrypted := aead.Seal(nil, []byte(nonce), plain, []byte("transaction"))
	if mutation == "cipher" {
		encrypted[0] ^= 1
	}
	event := "TRANSACTION.SUCCESS"
	if mutation == "refund" {
		event = "REFUND.SUCCESS"
	}
	if mutation == "nonce" {
		nonce = "short"
	}
	body, _ := json.Marshal(map[string]any{"id": "notification", "event_type": event, "resource_type": "encrypt-resource", "resource": map[string]any{"algorithm": "AEAD_AES_256_GCM", "nonce": nonce, "associated_data": "transaction", "ciphertext": base64.StdEncoding.EncodeToString(encrypted)}})
	stamp := strconv.FormatInt(time.Now().Unix(), 10)
	if mutation == "old" {
		stamp = strconv.FormatInt(time.Now().Add(-time.Hour).Unix(), 10)
	}
	digest := sha256.Sum256([]byte(stamp + "\nnotify-nonce\n" + string(body) + "\n"))
	sig, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest("POST", "/api/v1/billing/wechat/notify", bytes.NewReader(body))
	r.Header.Set("Wechatpay-Timestamp", stamp)
	r.Header.Set("Wechatpay-Nonce", "notify-nonce")
	r.Header.Set("Wechatpay-Serial", "PUB_KEY_ID_TEST")
	r.Header.Set("Wechatpay-Signature", base64.StdEncoding.EncodeToString(sig))
	if mutation == "signature" {
		r.Header.Set("Wechatpay-Signature", "invalid")
	}
	if mutation == "serial" {
		r.Header.Set("Wechatpay-Serial", "WRONG")
	}
	if mutation == "unsigned" {
		r.Header = make(http.Header)
	}
	return r
}
func TestSignedNotificationsRejectTamperingAndGrantExactlyOnce(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	for _, mutation := range []string{"valid", "unsigned", "signature", "serial", "cipher", "old", "nonce", "amount", "currency", "merchant", "appid", "refund"} {
		t.Run(mutation, func(t *testing.T) {
			s, _ := setup(t)
			o := newOrder(t, s, "one")
			p := payment(o)
			switch mutation {
			case "amount":
				p.Total = 1
			case "currency":
				p.Currency = "USD"
			case "merchant":
				p.MerchantID = "other"
			case "appid":
				p.AppID = "other"
			}
			handler, err := notify.NewRSANotifyHandler(testAPIKey, verifiers.NewSHA256WithRSAPubkeyVerifier("PUB_KEY_ID_TEST", key.PublicKey))
			if err != nil {
				t.Fatal(err)
			}
			g := &wechatGateway{handler: handler}
			svc := NewService(s, g, "merchant", "app", s.now)
			err = svc.Notify(signedNotify(t, key, p, mutation))
			if (err == nil) != (mutation == "valid") {
				t.Fatalf("%s: %v", mutation, err)
			}
			var grants int
			s.db.QueryRow(`SELECT COUNT(*) FROM membership_grants`).Scan(&grants)
			if mutation == "valid" {
				if grants != 1 {
					t.Fatal(grants)
				}
				if err = svc.Notify(signedNotify(t, key, p, mutation)); err != nil {
					t.Fatal(err)
				}
			} else if grants != 0 {
				t.Fatal(fmt.Sprintf("%s granted", mutation))
			}
		})
	}
	// Oversized bodies must be rejected even outside Gin routing.
	handler, _ := notify.NewRSANotifyHandler(testAPIKey, verifiers.NewSHA256WithRSAPubkeyVerifier("PUB_KEY_ID_TEST", key.PublicKey))
	if _, err = (&wechatGateway{handler: handler}).Verify(httptest.NewRequest("POST", "/", strings.NewReader(strings.Repeat("x", (1<<20)+1)))); err == nil {
		t.Fatal("oversized notification")
	}
}
