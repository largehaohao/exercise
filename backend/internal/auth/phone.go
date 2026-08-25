package auth

import (
	"fmt"
	"regexp"
	"strings"
)

var mainlandPhoneRE = regexp.MustCompile(`^1[3-9]\d{9}$`)

// NormalizePhone trims and validates a mainland China mobile number.
func NormalizePhone(raw string) (string, error) {
	phone := strings.TrimSpace(raw)
	phone = strings.NewReplacer(" ", "", "-", "").Replace(phone)
	switch {
	case strings.HasPrefix(phone, "+86"):
		phone = phone[3:]
	case strings.HasPrefix(phone, "0086") && len(phone) >= 14:
		phone = phone[4:]
	case strings.HasPrefix(phone, "86") && len(phone) == 13:
		phone = phone[2:]
	}
	if !mainlandPhoneRE.MatchString(phone) {
		return "", fmt.Errorf("%w: invalid phone number", ErrValidation)
	}
	return phone, nil
}

// DisplayName returns nickname when set, otherwise username.
func DisplayName(nickname, username string) string {
	nickname = strings.TrimSpace(nickname)
	if nickname != "" {
		return nickname
	}
	return username
}

// MaskPhone returns a display username like 138****1234.
func MaskPhone(phone string) string {
	if len(phone) != 11 {
		return phone
	}
	return phone[:3] + "****" + phone[7:]
}
