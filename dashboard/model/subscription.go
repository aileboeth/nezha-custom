package model

import (
	"errors"
	"math"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	SubscriptionCycleMonth    = "month"
	SubscriptionCycleQuarter  = "quarter"
	SubscriptionCycleHalfYear = "half-year"
	SubscriptionCycleYear     = "year"

	SubscriptionDateLayout = "2006-01-02"
)

var subscriptionCycleMonths = map[string]int{
	SubscriptionCycleMonth:    1,
	SubscriptionCycleQuarter:  3,
	SubscriptionCycleHalfYear: 6,
	SubscriptionCycleYear:     12,
}

var subscriptionCurrencySymbols = map[string]string{
	"CNY": "¥",
	"USD": "$",
	"HKD": "HK$",
	"EUR": "€",
	"GBP": "£",
}

// Subscription is a recurring payment that is not a monitored server: AI plans, domains, memberships…
// Server billing keeps living in Server.PublicNote; both feed the same calendar, totals and reminders.
type Subscription struct {
	ID        uint64    `gorm:"primaryKey" json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	Name     string  `json:"name"`
	Icon     string  `json:"icon"`     // brand key known to the frontend, empty = generic
	Category string  `json:"category"` // free text, e.g. "AI", "域名"
	Amount   float64 `json:"amount"`
	Currency string  `json:"currency"`
	Cycle    string  `json:"cycle"`
	// NextDate is the next charge/expiry day in the dashboard timezone (YYYY-MM-DD, no clock, no zone).
	NextDate string `json:"next_date"`
	// AnchorDay remembers the intended day of month, so 31 → 28 February → 31 March never drifts.
	AnchorDay   int    `json:"-"`
	AutoRenewal bool   `json:"auto_renewal"`
	Paused      bool   `json:"paused"` // kept in the list, excluded from totals and reminders
	URL         string `json:"url"`
	Note        string `json:"note"`
}

// SubscriptionOverview carries dates already resolved in the dashboard timezone, so the page,
// whatever timezone the browser is in, agrees with the reminder mails.
type SubscriptionOverview struct {
	Today         string            `json:"today"`
	Subscriptions []Subscription    `json:"subscriptions"`
	ServerDates   map[uint64]string `json:"server_dates"` // server ID -> next billing day
}

type SubscriptionForm struct {
	Name        string  `json:"name"`
	Icon        string  `json:"icon"`
	Category    string  `json:"category"`
	Amount      float64 `json:"amount"`
	Currency    string  `json:"currency"`
	Cycle       string  `json:"cycle"`
	NextDate    string  `json:"next_date"`
	AutoRenewal bool    `json:"auto_renewal"`
	Paused      bool    `json:"paused"`
	URL         string  `json:"url"`
	Note        string  `json:"note"`
}

// ApplyTo validates the form and copies it onto s. s is left untouched when an error is returned.
func (f SubscriptionForm) ApplyTo(s *Subscription) error {
	name := strings.TrimSpace(f.Name)
	if name == "" || utf8.RuneCountInString(name) > 60 {
		return errors.New("名称不能为空，且不超过 60 个字")
	}
	if math.IsNaN(f.Amount) || math.IsInf(f.Amount, 0) || f.Amount < 0 || f.Amount > 1e8 {
		return errors.New("金额无效")
	}
	currency := strings.ToUpper(strings.TrimSpace(f.Currency))
	if _, ok := subscriptionCurrencySymbols[currency]; !ok {
		return errors.New("不支持的币种")
	}
	if _, ok := subscriptionCycleMonths[f.Cycle]; !ok {
		return errors.New("不支持的付费周期")
	}
	next, err := time.Parse(SubscriptionDateLayout, strings.TrimSpace(f.NextDate))
	if err != nil || next.Year() < 2000 || next.Year() > 2200 {
		return errors.New("续费日期无效，格式应为 2027-01-15")
	}
	link := strings.TrimSpace(f.URL)
	if link != "" {
		u, err := url.Parse(link)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || len(link) > 500 {
			return errors.New("链接需以 http:// 或 https:// 开头")
		}
	}
	icon, category, note := strings.TrimSpace(f.Icon), strings.TrimSpace(f.Category), strings.TrimSpace(f.Note)
	if len(icon) > 40 || utf8.RuneCountInString(category) > 20 || utf8.RuneCountInString(note) > 300 {
		return errors.New("分类或备注过长")
	}

	nextDate := next.Format(SubscriptionDateLayout)
	// Editing other fields of a clamped date (28 Feb, anchor 31) must not lose the anchor.
	if s.NextDate != nextDate || s.AnchorDay == 0 {
		s.AnchorDay = next.Day()
	}
	s.Name, s.Icon, s.Category, s.Note, s.URL = name, icon, category, note, link
	s.Amount = math.Round(f.Amount*100) / 100
	s.Currency, s.Cycle, s.NextDate = currency, f.Cycle, nextDate
	s.AutoRenewal, s.Paused = f.AutoRenewal, f.Paused
	return nil
}

// AmountLabel renders the price the way server billing does, e.g. "$20" or "¥68.50".
func (s *Subscription) AmountLabel() string {
	text := strings.TrimSuffix(strconv.FormatFloat(s.Amount, 'f', 2, 64), ".00")
	return subscriptionCurrencySymbols[s.Currency] + text
}

// CycleLabel is the Chinese unit shared with server billing.
func (s *Subscription) CycleLabel() string {
	switch s.Cycle {
	case SubscriptionCycleQuarter:
		return "季"
	case SubscriptionCycleHalfYear:
		return "半年"
	case SubscriptionCycleYear:
		return "年"
	default:
		return "月"
	}
}

// RemainDays counts whole calendar days from today (any clock time) to NextDate. Negative = overdue.
func (s *Subscription) RemainDays(today time.Time) (int, bool) {
	next, err := time.Parse(SubscriptionDateLayout, s.NextDate)
	if err != nil {
		return 0, false
	}
	return int(next.Sub(dateOnlyUTC(today)).Hours() / 24), true
}

// Advance moves NextDate forward by at least one cycle and then until it is today or later.
func (s *Subscription) Advance(today time.Time) bool {
	next, err := time.Parse(SubscriptionDateLayout, s.NextDate)
	step := subscriptionCycleMonths[s.Cycle]
	if err != nil || step == 0 {
		return false
	}
	anchor := s.AnchorDay
	if anchor < 1 || anchor > 31 {
		anchor = next.Day()
	}
	limit := dateOnlyUTC(today)
	for k := 1; k <= 2400; k++ {
		first := time.Date(next.Year(), next.Month()+time.Month(k*step), 1, 0, 0, 0, 0, time.UTC)
		cand := first.AddDate(0, 0, min(anchor, first.AddDate(0, 1, -1).Day())-1)
		if !cand.Before(limit) {
			s.NextDate, s.AnchorDay = cand.Format(SubscriptionDateLayout), anchor
			return true
		}
	}
	return false
}

func dateOnlyUTC(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}
