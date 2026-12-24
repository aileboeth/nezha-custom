package model

import (
	"testing"
	"time"
)

func day(s string) time.Time {
	t, err := time.Parse(SubscriptionDateLayout, s)
	if err != nil {
		panic(err)
	}
	return t
}

func TestSubscriptionAdvanceKeepsAnchorDay(t *testing.T) {
	s := Subscription{Cycle: SubscriptionCycleMonth, NextDate: "2027-01-31", AnchorDay: 31}
	want := []string{"2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"}
	for _, w := range want {
		if !s.Advance(day("2027-01-31")) || s.NextDate != w {
			t.Fatalf("got %s, want %s", s.NextDate, w)
		}
	}

	leap := Subscription{Cycle: SubscriptionCycleYear, NextDate: "2028-02-29", AnchorDay: 29}
	if !leap.Advance(day("2028-02-29")) || leap.NextDate != "2029-02-28" {
		t.Fatalf("leap year: got %s", leap.NextDate)
	}
}

func TestSubscriptionAdvanceCatchesUpAndMovesAtLeastOneCycle(t *testing.T) {
	cases := []struct{ cycle, next, today, want string }{
		{SubscriptionCycleMonth, "2026-08-10", "2026-12-24", "2027-01-10"},
		{SubscriptionCycleMonth, "2026-12-01", "2027-01-01", "2027-01-01"}, // due today counts as current
		{SubscriptionCycleMonth, "2027-01-15", "2026-12-24", "2027-02-15"}, // paid early
		{SubscriptionCycleQuarter, "2026-11-30", "2026-12-24", "2027-02-28"},
		{SubscriptionCycleHalfYear, "2026-08-31", "2026-12-24", "2027-02-28"},
		{SubscriptionCycleYear, "2026-12-23", "2026-12-24", "2027-12-23"},
	}
	for _, c := range cases {
		s := Subscription{Cycle: c.cycle, NextDate: c.next}
		if !s.Advance(day(c.today)) || s.NextDate != c.want {
			t.Errorf("%+v: got %s", c, s.NextDate)
		}
	}
	if (&Subscription{Cycle: "week", NextDate: "2026-12-01"}).Advance(day("2026-12-24")) {
		t.Error("unknown cycle must not advance")
	}
}

func TestSubscriptionRemainDaysUsesCalendarDays(t *testing.T) {
	shanghai := time.FixedZone("CST", 8*3600)
	s := Subscription{NextDate: "2026-12-25"}
	for _, clock := range []int{0, 7, 9, 23} {
		if d, ok := s.RemainDays(time.Date(2026, 12, 24, clock, 59, 0, 0, shanghai)); !ok || d != 1 {
			t.Errorf("%02d:59 → %d", clock, d)
		}
	}
	if d, _ := s.RemainDays(time.Date(2026, 12, 27, 1, 0, 0, 0, shanghai)); d != -2 {
		t.Errorf("overdue: %d", d)
	}
}

func TestSubscriptionFormValidation(t *testing.T) {
	good := SubscriptionForm{Name: " Claude Max ", Amount: 100.005, Currency: "usd", Cycle: "month", NextDate: "2027-01-31", URL: "https://claude.ai"}
	var s Subscription
	if err := good.ApplyTo(&s); err != nil {
		t.Fatal(err)
	}
	if s.Name != "Claude Max" || s.Currency != "USD" || s.AnchorDay != 31 || s.AmountLabel() != "$100" && s.AmountLabel() != "$100.01" {
		t.Fatalf("unexpected: %+v %s", s, s.AmountLabel())
	}

	bad := map[string]func(*SubscriptionForm){
		"name":     func(f *SubscriptionForm) { f.Name = "  " },
		"amount":   func(f *SubscriptionForm) { f.Amount = -1 },
		"currency": func(f *SubscriptionForm) { f.Currency = "XXX" },
		"cycle":    func(f *SubscriptionForm) { f.Cycle = "week" },
		"date":     func(f *SubscriptionForm) { f.NextDate = "2027-02-30" },
		"url":      func(f *SubscriptionForm) { f.URL = "javascript:alert(1)" },
	}
	for name, change := range bad {
		f, before := good, s
		change(&f)
		if err := f.ApplyTo(&s); err == nil {
			t.Errorf("%s: accepted", name)
		}
		if s != before {
			t.Errorf("%s: rejected form changed the record", name)
		}
	}

	// Renaming a clamped date keeps the 31st; picking a new date replaces it.
	s.NextDate = "2027-02-28"
	f := good
	f.NextDate = "2027-02-28"
	_ = f.ApplyTo(&s)
	if s.AnchorDay != 31 {
		t.Errorf("anchor lost: %d", s.AnchorDay)
	}
	f.NextDate = "2027-02-15"
	_ = f.ApplyTo(&s)
	if s.AnchorDay != 15 {
		t.Errorf("anchor not replaced: %d", s.AnchorDay)
	}
}

func TestSubscriptionAmountLabel(t *testing.T) {
	for _, c := range []struct {
		amount   float64
		currency string
		want     string
	}{{20, "USD", "$20"}, {68.5, "CNY", "¥68.50"}, {0, "EUR", "€0"}, {1234.56, "HKD", "HK$1234.56"}} {
		if got := (&Subscription{Amount: c.amount, Currency: c.currency}).AmountLabel(); got != c.want {
			t.Errorf("got %s, want %s", got, c.want)
		}
	}
}
