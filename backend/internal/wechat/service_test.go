package wechat

import (
	"context"
	"errors"
	"github.com/zhanghao/daily-training/backend/internal/auth"
	"github.com/zhanghao/daily-training/backend/internal/config"
	"github.com/zhanghao/daily-training/backend/internal/db"
	"github.com/zhanghao/daily-training/backend/internal/testutil"
	"net/url"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeProvider struct{}

func (fakeProvider) AuthorizationURL(state string) string {
	return "https://example.test/?state=" + state
}
func (fakeProvider) Exchange(_ context.Context, code string) (Identity, error) {
	if code == "bad" {
		return Identity{}, ErrInvalid
	}
	return Identity{Realm: "mock", AppID: "app", OpenID: code, Nickname: "微信用户"}, nil
}
func setup(t *testing.T) (*Service, *Store, *time.Time) {
	d := testutil.OpenDB(t)
	now := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	s := NewStore(d, func() time.Time { return now })
	return NewService(s, fakeProvider{}, auth.NewTokenManager("test")), s, &now
}

const verifier = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

func start(t *testing.T, s *Service, intent string, uid int64) string {
	t.Helper()
	u, err := s.Start(context.Background(), intent, hash(verifier), uid)
	if err != nil {
		t.Fatal(err)
	}
	parsed, _ := url.Parse(u)
	return parsed.Query().Get("state")
}
func ticket(t *testing.T, s *Service, intent string, uid int64, code string) string {
	t.Helper()
	v, err := s.Callback(context.Background(), code, start(t, s, intent, uid))
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func TestTicketBrowserBoundAndSingleUse(t *testing.T) {
	s, _, _ := setup(t)
	ctx := context.Background()
	v := ticket(t, s, "login", 0, "wechat-a")
	if _, err := s.Exchange(ctx, v, strings.Repeat("b", 64), 0); !errors.Is(err, ErrInvalid) {
		t.Fatalf("wrong browser: %v", err)
	}
	r, err := s.Exchange(ctx, v, verifier, 0)
	if err != nil || r.User.ID == 0 || r.Token == "" {
		t.Fatalf("login: %+v %v", r, err)
	}
	if _, err = s.Exchange(ctx, v, verifier, 0); err == nil {
		t.Fatal("replay succeeded")
	}
	r2, err := s.Exchange(ctx, ticket(t, s, "login", 0, "wechat-a"), verifier, 0)
	if err != nil || r2.User.ID != r.User.ID {
		t.Fatalf("identity did not resolve same account: %v", err)
	}
}
func TestBindingRequiresOriginalUserAndPreservesAccount(t *testing.T) {
	s, store, _ := setup(t)
	ctx := context.Background()
	_, err := store.db.Exec(`INSERT INTO users(id,username,nickname,created_at) VALUES(7,'old','old nickname',1),(8,'other',NULL,1)`)
	if err != nil {
		t.Fatal(err)
	}
	v := ticket(t, s, "bind", 7, "wechat-a")
	if _, err = s.Preview(ctx, v, verifier, 8); err == nil {
		t.Fatal("other user preview")
	}
	if _, err = s.Exchange(ctx, v, verifier, 8); err == nil {
		t.Fatal("other user bound")
	}
	if _, err = s.Preview(ctx, v, verifier, 7); err != nil {
		t.Fatal(err)
	}
	r, err := s.Exchange(ctx, v, verifier, 7)
	if err != nil || r.User.ID != 7 || r.Token != "" || *r.User.Nickname != "old nickname" {
		t.Fatalf("binding changed account: %+v %v", r, err)
	}
	if _, err = s.Exchange(ctx, ticket(t, s, "bind", 8, "wechat-a"), verifier, 8); !errors.Is(err, ErrConflict) {
		t.Fatalf("identity reassigned: %v", err)
	}
	if _, err = s.Exchange(ctx, ticket(t, s, "bind", 7, "wechat-b"), verifier, 7); !errors.Is(err, ErrConflict) {
		t.Fatalf("second identity replaced existing: %v", err)
	}
}
func TestStateExpiryFailureAndReplay(t *testing.T) {
	s, _, now := setup(t)
	ctx := context.Background()
	state := start(t, s, "login", 0)
	*now = now.Add(6 * time.Minute)
	if _, err := s.Callback(ctx, "a", state); err == nil {
		t.Fatal("expired state accepted")
	}
	state = start(t, s, "login", 0)
	if _, err := s.Callback(ctx, "bad", state); err == nil {
		t.Fatal("bad code")
	}
	if _, err := s.Callback(ctx, "a", state); err == nil {
		t.Fatal("state replay accepted")
	}
	v := ticket(t, s, "login", 0, "a")
	*now = now.Add(time.Minute)
	if _, err := s.Exchange(ctx, v, verifier, 0); err == nil {
		t.Fatal("expired ticket")
	}
}
func TestConcurrentExchangeOnlyOneSucceeds(t *testing.T) {
	s, _, _ := setup(t)
	v := ticket(t, s, "login", 0, "a")
	var wg sync.WaitGroup
	results := make(chan error, 6)
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, err := s.Exchange(context.Background(), v, verifier, 0); results <- err }()
	}
	wg.Wait()
	close(results)
	n := 0
	for err := range results {
		if err == nil {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("successful exchanges=%d", n)
	}
}

func TestStateAndTicketSurviveRestartWithoutAllowingReplay(t *testing.T) {
	cfg := config.Config{DBPath: filepath.Join(t.TempDir(), "restart.db")}
	open := func() (*Service, *Store) {
		t.Helper()
		d, err := db.Open(cfg)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { d.Close() })
		store := NewStore(d, time.Now)
		return NewService(store, fakeProvider{}, auth.NewTokenManager("test")), store
	}
	s, store := open()
	state := start(t, s, "login", 0)
	if err := store.db.Close(); err != nil {
		t.Fatal(err)
	}
	s, store = open()
	v, err := s.Callback(context.Background(), "wechat-restart", state)
	if err != nil {
		t.Fatal(err)
	}
	if err := store.db.Close(); err != nil {
		t.Fatal(err)
	}
	s, store = open()
	r, err := s.Exchange(context.Background(), v, verifier, 0)
	if err != nil || r.Token == "" {
		t.Fatalf("restart exchange: %+v %v", r, err)
	}
	if err := store.db.Close(); err != nil {
		t.Fatal(err)
	}
	s, _ = open()
	if _, err := s.Callback(context.Background(), "wechat-restart", state); err == nil {
		t.Fatal("state replay after restart")
	}
	if _, err := s.Exchange(context.Background(), v, verifier, 0); err == nil {
		t.Fatal("ticket replay after restart")
	}
	// A fresh authorization still resolves the same persistent identity.
	again, err := s.Exchange(context.Background(), ticket(t, s, "login", 0, "wechat-restart"), verifier, 0)
	if err != nil || again.User.ID != r.User.ID {
		t.Fatalf("identity after restart: %+v %v", again, err)
	}
}
