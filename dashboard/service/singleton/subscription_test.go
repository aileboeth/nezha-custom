package singleton

import (
	"path/filepath"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/nezhahq/nezha/model"
)

func setupSubscriptionTest(t *testing.T) {
	t.Helper()
	origDB, origServer, origLoc := DB, ServerShared, Loc
	t.Cleanup(func() { DB, ServerShared, Loc = origDB, origServer, origLoc })
	db, err := gorm.Open(openSQLiteDialector(filepath.Join(t.TempDir(), "sub.db")), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if sqlDB, err := db.DB(); err == nil {
		t.Cleanup(func() { _ = sqlDB.Close() })
	}
	if err := db.AutoMigrate(&model.Subscription{}); err != nil {
		t.Fatal(err)
	}
	DB, Loc = db, time.FixedZone("Asia/Shanghai", 8*3600)
	ServerShared = &ServerClass{class: class[uint64, *model.Server]{list: map[uint64]*model.Server{}}}
}

func TestRefreshAutoRenewalSubscriptions(t *testing.T) {
	setupSubscriptionTest(t)
	rows := []model.Subscription{
		{Name: "past", Cycle: "month", NextDate: "2026-12-23", AnchorDay: 23, AutoRenewal: true},
		{Name: "today", Cycle: "month", NextDate: "2026-12-24", AnchorDay: 24, AutoRenewal: true},
		{Name: "manual", Cycle: "month", NextDate: "2026-12-01", AnchorDay: 1},
		{Name: "paused", Cycle: "month", NextDate: "2026-12-01", AnchorDay: 1, AutoRenewal: true, Paused: true},
	}
	if err := DB.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	// 23 Dec 17:00 UTC is already 24 Dec in the dashboard timezone.
	now := time.Date(2026, 12, 23, 17, 0, 0, 0, time.UTC)
	if n := RefreshAutoRenewalSubscriptions(now); n != 1 {
		t.Fatalf("moved %d, want 1", n)
	}
	if n := RefreshAutoRenewalSubscriptions(now); n != 0 {
		t.Fatalf("second run moved %d", n)
	}
	want := map[string]string{"past": "2027-01-23", "today": "2026-12-24", "manual": "2026-12-01", "paused": "2026-12-01"}
	list, err := ListSubscriptions()
	if err != nil || len(list) != 4 || list[3].Name != "paused" {
		t.Fatalf("list: %v %+v", err, list)
	}
	for _, s := range list {
		if s.NextDate != want[s.Name] {
			t.Errorf("%s: %s, want %s", s.Name, s.NextDate, want[s.Name])
		}
	}
}

func TestSubscriptionOverviewUsesDashboardTimezone(t *testing.T) {
	setupSubscriptionTest(t)
	ServerShared.list[7] = &model.Server{Common: model.Common{ID: 7}, PublicNote: `{"billingDataMod":{"endDate":"2027-01-14T16:00:00.000Z","cycle":"月","autoRenewal":"0","amount":"$5"}}`}
	ServerShared.list[8] = &model.Server{Common: model.Common{ID: 8}, PublicNote: "plain text"}
	o, err := BuildSubscriptionOverview(time.Date(2026, 12, 24, 17, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if o.Today != "2026-12-25" || len(o.ServerDates) != 1 || o.ServerDates[7] != "2027-01-15" || o.Subscriptions == nil {
		t.Fatalf("unexpected overview: %+v", o)
	}
}

func TestExpiryOverviewIncludesSubscriptions(t *testing.T) {
	setupSubscriptionTest(t)
	DB.Create(&[]model.Subscription{
		{Name: "Claude Max", Category: "AI", Amount: 100, Currency: "USD", Cycle: "month", NextDate: "2026-12-27", AutoRenewal: true},
		{Name: "far away", Amount: 9, Currency: "CNY", Cycle: "year", NextDate: "2027-06-01"},
		{Name: "stopped", Amount: 9, Currency: "CNY", Cycle: "month", NextDate: "2026-12-25", Paused: true},
		{Name: "late", Amount: 68.5, Currency: "CNY", Cycle: "month", NextDate: "2026-12-22"},
	})
	now := time.Date(2026, 12, 24, 9, 0, 0, 0, Loc)
	cfg := defaultExpiryNotifyConfig()
	previews, tracked, untracked, window, urgent := CollectExpiryOverview(cfg, now)
	if tracked != 3 || untracked != 0 || len(previews) != 3 || urgent != 2 {
		t.Fatalf("tracked=%d untracked=%d previews=%d urgent=%d", tracked, untracked, len(previews), urgent)
	}
	if len(window) != 2 || window[0].ServerName != "late" || window[1].ServerName != "Claude Max" || !window[1].TriggerHit {
		t.Fatalf("window: %+v", window)
	}
	subject, plain, html, tg := buildAggregatedExpiryMessages("Test", cfg, window, now, false)
	for _, part := range []string{"Claude Max", "$100", "2026-12-27", "¥68.50"} {
		if !strings.Contains(plain, part) || !strings.Contains(html, part) || !strings.Contains(tg, part) {
			t.Errorf("message misses %q", part)
		}
	}
	if !strings.Contains(subject, "服务器与订阅即将到期聚合提醒（共 2 项）") || strings.Contains(html, "%!") {
		t.Errorf("subject %q", subject)
	}

	cfg.SkipAutoRenewal = true
	if _, _, _, window, _ = CollectExpiryOverview(cfg, now); len(window) != 1 {
		t.Errorf("skip auto-renewal ignored: %+v", window)
	}
}
