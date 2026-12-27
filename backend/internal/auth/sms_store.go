package auth

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"math/big"
	"time"

	"golang.org/x/crypto/bcrypt"
)

const (
	smsCodeTTL        = 5 * time.Minute
	smsCooldown       = 60 * time.Second
	smsDailyLimit     = 10
	smsMaxVerifyTries = 5
)

var (
	ErrSmsCooldown     = errors.New("please wait before requesting another code")
	ErrSmsDailyLimit   = errors.New("daily sms limit reached")
	ErrSmsInvalidCode  = errors.New("invalid or expired verification code")
	ErrSmsTooManyTries = errors.New("too many verification attempts")
)

type SmsCodeStore struct {
	db        *sql.DB
	fixedCode string
}

// UseFixedCode makes every issued code the same known value. Only for local
// development and tests: anyone who knows it can sign in as any phone number.
func (s *SmsCodeStore) UseFixedCode(code string) { s.fixedCode = code }

func (s *SmsCodeStore) newCode() (string, error) {
	if s.fixedCode != "" {
		return s.fixedCode, nil
	}
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", fmt.Errorf("generate sms code: %w", err)
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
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

	code, err = s.newCode()
	if err != nil {
		return "", 0, err
	}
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

// Verify checks a code and uses it up. The attempt is counted before the
// comparison and in the same statement as the limit check, so parallel
// guesses cannot slip past the limit.
func (s *SmsCodeStore) Verify(phone, code string) error {
	var hash string
	err := s.db.QueryRow(`
UPDATE sms_codes SET attempts = attempts + 1
WHERE phone = ? AND code_hash IS NOT NULL AND attempts < ? AND expires_at >= ?
RETURNING code_hash`,
		phone, smsMaxVerifyTries, time.Now().UnixMilli(),
	).Scan(&hash)
	if errors.Is(err, sql.ErrNoRows) {
		var exhausted bool
		err = s.db.QueryRow(
			`SELECT attempts >= ? FROM sms_codes WHERE phone = ? AND code_hash IS NOT NULL`,
			smsMaxVerifyTries, phone,
		).Scan(&exhausted)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("query sms code: %w", err)
		}
		if exhausted {
			return ErrSmsTooManyTries
		}
		return ErrSmsInvalidCode
	}
	if err != nil {
		return fmt.Errorf("query sms code: %w", err)
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(code)) != nil {
		return ErrSmsInvalidCode
	}
	// Clear the code but keep the row: deleting it would also reset the resend
	// cooldown and the daily limit. Matching on the hash makes it single-use
	// even if the same code is submitted twice at once.
	res, err := s.db.Exec(
		`UPDATE sms_codes SET code_hash = NULL WHERE phone = ? AND code_hash = ?`,
		phone, hash,
	)
	if err != nil {
		return fmt.Errorf("consume sms code: %w", err)
	}
	if n, err := res.RowsAffected(); err != nil {
		return fmt.Errorf("consume sms code: %w", err)
	} else if n == 0 {
		return ErrSmsInvalidCode
	}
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
