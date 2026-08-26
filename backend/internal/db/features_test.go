package db

import (
	"github.com/zhanghao/daily-training/backend/internal/config"
	"path/filepath"
	"testing"
)

func TestFeatureMigrationPreservesUsersAndEnforcesUniqueness(t *testing.T) {
	d, err := Open(config.Config{DBPath: filepath.Join(t.TempDir(), "test.db")})
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err = d.Exec(`INSERT INTO users(id,username,created_at) VALUES(1,'old',1); INSERT INTO training_snapshots(user_id,payload,updated_at) VALUES(1,'{}',1)`); err != nil {
		t.Fatal(err)
	}
	if err = migrate(d); err != nil {
		t.Fatal(err)
	}
	var payload string
	if err = d.QueryRow(`SELECT payload FROM training_snapshots WHERE user_id=1`).Scan(&payload); err != nil || payload != "{}" {
		t.Fatalf("snapshot changed: %s %v", payload, err)
	}
	insert := `INSERT INTO wechat_identities(realm,appid,openid,user_id) VALUES('mock','app','identity',1)`
	if _, err = d.Exec(insert); err != nil {
		t.Fatal(err)
	}
	if _, err = d.Exec(insert); err == nil {
		t.Fatal("duplicate identity allowed")
	}
	if _, err = d.Exec(`INSERT INTO memberships(user_id,environment,expires_at,updated_at) VALUES(1,'mock',2,1),(1,'live',3,1)`); err != nil {
		t.Fatal(err)
	}
	if _, err = d.Exec(`INSERT INTO memberships(user_id,environment,expires_at,updated_at) VALUES(1,'live',4,1)`); err == nil {
		t.Fatal("duplicate membership allowed")
	}
}
