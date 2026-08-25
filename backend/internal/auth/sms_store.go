package auth

import (
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/zhanghao/daily-training/backend/internal/sms"
	"golang.org/x/crypto/bcrypt"
)

const (
	smsCodeTTL         = 5 * time.Minute
	smsCooldown        = 60 * time.Second
	smsDailyLimit      = 10
	smsMaxVerifyTries  = 5
)

var (
	ErrSmsCooldown       = errors.New("please wait before requesting another code")
	ErrSmsDailyLimit     = errors.New("daily sms limit reached")
	ErrSmsInvalidCode    = errors.New("invalid or expired verification code")
	ErrSmsTooManyTries   = errors.New("too many verification attempts")
)

type SmsCodeStore struct {
	db *sql.DB
}

func NewSmsCodeStore(db *sql.DB) *SmsCodeStore {
	return &SmsCodeStore{db: db}
}

func (s *SmsCodeStore) Issue(phone string) (code string, cooldownSeconds int, err error) {
	now := time.Now()
	today := now.Format("2006-01-02")

	var lastSentAt int64
	var dailyCount int
	var dailyDate string
	err = s.db.QueryRow(
		`SELECT last_sent_at, daily_sent_count, daily_sent_date FROM sms_codes WHERE phone = ?`,
		phone,
	).Scan(&lastSentAt, &dailyCount, &dailyDate)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", 0, fmt.Errorf("query sms rate: %w", err)
	}
	if err == nil {
		elapsed := now.UnixMilli() - lastSentAt
		if elapsed < smsCooldown.Milliseconds() {
			remaining := int((smsCooldown.Milliseconds() - elapsed + 999) / 1000)
			return "", remaining, ErrSmsCooldown
		}
		if dailyDate == today && dailyCount >= smsDailyLimit {
			return "", 0, ErrSmsDailyLimit
		}
	}

	if dailyDate != today {
		dailyCount = 0
	}
	dailyCount++

	code = sms.MockVerificationCode
	hash, hashErr := bcrypt.GenerateFromPassword([]byte(code), bcrypt.DefaultCost)
	if hashErr != nil {
		return "", 0, fmt.Errorf("hash sms code: %w", hashErr)
	}
	expiresAt := now.Add(smsCodeTTL).UnixMilli()
	lastSent := now.UnixMilli()

	_, err = s.db.Exec(`
INSERT INTO sms_codes (phone, code_hash, expires_at, attempts, last_sent_at, daily_sent_count, daily_sent_date)
VALUES (?, ?, ?, 0, ?, ?, ?)
ON CONFLICT(phone) DO UPDATE SET
  code_hash = excluded.code_hash,
  expires_at = excluded.expires_at,
  attempts = 0,
  last_sent_at = excluded.last_sent_at,
  daily_sent_count = excluded.daily_sent_count,
  daily_sent_date = excluded.daily_sent_date
`, phone, string(hash), expiresAt, lastSent, dailyCount, today)
	if err != nil {
		return "", 0, fmt.Errorf("upsert sms code: %w", err)
	}
	return code, int(smsCooldown.Seconds()), nil
}

func (s *SmsCodeStore) Verify(phone, code string) error {
	var hash string
	var expiresAt int64
	var attempts int
	err := s.db.QueryRow(
		`SELECT code_hash, expires_at, attempts FROM sms_codes WHERE phone = ?`,
		phone,
	).Scan(&hash, &expiresAt, &attempts)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrSmsInvalidCode
	}
	if err != nil {
		return fmt.Errorf("query sms code: %w", err)
	}
	if attempts >= smsMaxVerifyTries {
		return ErrSmsTooManyTries
	}
	if time.Now().UnixMilli() > expiresAt {
		return ErrSmsInvalidCode
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(code)) != nil {
		_, _ = s.db.Exec(`UPDATE sms_codes SET attempts = attempts + 1 WHERE phone = ?`, phone)
		return ErrSmsInvalidCode
	}
	_, _ = s.db.Exec(`DELETE FROM sms_codes WHERE phone = ?`, phone)
	return nil
}

func (s *SmsCodeStore) RecordSend(phone string) (cooldownSeconds int, err error) {
	now := time.Now()
	today := now.Format("2006-01-02")

	var lastSentAt int64
	var dailyCount int
	var dailyDate string
	err = s.db.QueryRow(
		`SELECT last_sent_at, daily_sent_count, daily_sent_date FROM sms_codes WHERE phone = ?`,
		phone,
	).Scan(&lastSentAt, &dailyCount, &dailyDate)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("query sms rate: %w", err)
	}
	if err == nil {
		elapsed := now.UnixMilli() - lastSentAt
		if elapsed < smsCooldown.Milliseconds() {
			remaining := int((smsCooldown.Milliseconds() - elapsed + 999) / 1000)
			return remaining, ErrSmsCooldown
		}
		if dailyDate == today && dailyCount >= smsDailyLimit {
			return 0, ErrSmsDailyLimit
		}
	}

	if dailyDate != today {
		dailyCount = 0
	}
	dailyCount++
	lastSent := now.UnixMilli()
	expiresAt := now.Add(smsCodeTTL).UnixMilli()

	_, err = s.db.Exec(`
INSERT INTO sms_codes (phone, code_hash, expires_at, attempts, last_sent_at, daily_sent_count, daily_sent_date)
VALUES (?, NULL, ?, 0, ?, ?, ?)
ON CONFLICT(phone) DO UPDATE SET
  expires_at = excluded.expires_at,
  attempts = 0,
  last_sent_at = excluded.last_sent_at,
  daily_sent_count = excluded.daily_sent_count,
  daily_sent_date = excluded.daily_sent_date
`, phone, expiresAt, lastSent, dailyCount, today)
	if err != nil {
		return 0, fmt.Errorf("record sms send: %w", err)
	}
	return int(smsCooldown.Seconds()), nil
}
