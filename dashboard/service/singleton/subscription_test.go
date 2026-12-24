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

func TestRenewPublicNote(t *testing.T) {
	loc := time.FixedZone("Asia/Shanghai", 8*3600)
	now := time.Date(2026, 12, 24, 22, 0, 0, 0, loc)
	note := func(start, end, cycle string) string {
		return `{"billingDataMod":{"amount":"¥30","autoRenewal":"0","cycle":"` + cycle + `","endDate":"` + end + `","startDate":"` + start + `"},"planDataMod":{"extra":"<a>&b"}}`
	}
	cases := []struct{ start, end, cycle, wantStart, wantEnd string }{
		{"2026-11-30T18:58:00+08:00", "2026-12-30T18:58:00+08:00", "Month", "2026-12-30T18:58:00+08:00", "2027-01-30T18:58:00+08:00"},
		{"2026-10-20T16:22:00+08:00", "2027-01-20T16:22:00+08:00", "季", "2027-01-20T16:22:00+08:00", "2027-04-20T16:22:00+08:00"},
		// the 31st survives February
		{"2027-01-31", "2027-02-28", "月", "2027-02-28", "2027-03-31"},
		// several months behind
		{"2026-08-05", "2026-09-05", "Month", "2026-12-05", "2027-01-05"},
		// written by the admin form: the 15th in Shanghai
		{"2025-12-14T16:00:00.000Z", "2026-12-14T16:00:00.000Z", "Year", "2026-12-14T16:00:00.000Z", "2027-12-14T16:00:00.000Z"},
	}
	for _, c := range cases {
		got, ok := renewPublicNote(note(c.start, c.end, c.cycle), now)
		if want := note(c.wantStart, c.wantEnd, c.cycle); !ok || got != want {
			t.Errorf("%s %s:\n got %s\nwant %s", c.end, c.cycle, got, want)
		}
	}
	for _, bad := range []string{"", "text", "{}", note("", "", "Month"), note("", "2026-12-30", "-"), note("", "0000-00-00T23:59:59+08:00", "Year")} {
		if got, ok := renewPublicNote(bad, now); ok || got != bad {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestRenewServerBilling(t *testing.T) {
	setupSubscriptionTest(t)
	if err := DB.AutoMigrate(&model.Server{}); err != nil {
		t.Fatal(err)
	}
	server := &model.Server{Common: model.Common{ID: 7}, Name: "82", PublicNote: `{"billingDataMod":{"cycle":"Month","endDate":"2026-12-30","startDate":"2026-11-30"}}`}
	if err := DB.Create(server).Error; err != nil {
		t.Fatal(err)
	}
	ServerShared.list[7] = server
	now := time.Date(2026, 12, 24, 9, 0, 0, 0, time.UTC)
	if err := RenewServerBilling(7, now); err != nil {
		t.Fatal(err)
	}
	var stored model.Server
	DB.First(&stored, 7)
	live, _ := ServerShared.Get(7)
	if !strings.Contains(stored.PublicNote, `"endDate":"2027-01-30"`) || live.PublicNote != stored.PublicNote {
		t.Fatalf("stored %s\nlive %s", stored.PublicNote, live.PublicNote)
	}
	if RenewServerBilling(99, now) == nil {
		t.Error("unknown server accepted")
	}
}

func TestRenewalCostsKeepCurrenciesApart(t *testing.T) {
	got := summarizeRenewalCosts([]ExpiryAlertEntry{{Amount: "₺499.99"}, {Amount: "¥30"}, {Amount: "$3"}, {Amount: "₹1,999"}, {Amount: "$5"}, {Amount: "免费"}})
	if got != "¥30.00 + $8.00 + ₺499.99 + ₹1999.00" {
		t.Error(got)
	}
}
