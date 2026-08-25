package sms

import "context"

// Provider sends SMS verification codes.
type Provider interface {
	// Send delivers a verification code to the given mainland phone number.
	Send(ctx context.Context, phone, code string) error
	// Verify checks a code. Mock providers use local storage; Aliyun calls the API.
	Verify(ctx context.Context, phone, code string) error
	// UsesLocalVerification reports whether Verify uses server-side code storage.
	UsesLocalVerification() bool
}
