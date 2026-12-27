package sms

import (
	"context"
	"log"
)

// MockVerificationCode is the code every phone accepts in local development.
// Deployed environments get random codes instead, readable in the server log.
const MockVerificationCode = "666666"

// MockProvider logs codes to stdout instead of sending them.
type MockProvider struct{}

func NewMock() *MockProvider {
	return &MockProvider{}
}

func (m *MockProvider) Send(_ context.Context, phone, code string) error {
	log.Printf("[sms-mock] verification code for %s: %s", phone, code)
	return nil
}

func (m *MockProvider) Verify(_ context.Context, _, _ string) error {
	// Verification is handled by the auth store in mock mode.
	return nil
}

func (m *MockProvider) UsesLocalVerification() bool {
	return true
}
