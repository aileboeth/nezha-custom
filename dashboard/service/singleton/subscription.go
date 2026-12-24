package singleton

import (
	"bytes"
	"encoding/json"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/nezhahq/nezha/model"
)

// ListSubscriptions returns every subscription, the next one due first and paused ones last.
func ListSubscriptions() ([]model.Subscription, error) {
	list := make([]model.Subscription, 0)
	err := DB.Order("paused, next_date, id").Find(&list).Error
	return list, err
}

// BuildSubscriptionOverview returns the subscriptions plus the next billing day of every server that has one.
func BuildSubscriptionOverview(now time.Time) (*model.SubscriptionOverview, error) {
	list, err := ListSubscriptions()
	if err != nil {
		return nil, err
	}
	local := now.In(currentLocation())
	dates := make(map[uint64]string)
	if ServerShared != nil {
		for _, server := range ServerShared.Range {
			if server == nil {
				continue
			}
			if _, date, _, _, _, _, ok := ParseBillingExpiryDetail(server.PublicNote, local); ok {
				dates[server.ID] = date.Format(model.SubscriptionDateLayout)
			}
		}
	}
	return &model.SubscriptionOverview{
		Today:         local.Format(model.SubscriptionDateLayout),
		Subscriptions: list,
		ServerDates:   dates,
	}, nil
}

// RefreshAutoRenewalSubscriptions rolls auto-renewing subscriptions whose charge day has passed
// to their next cycle. The charge day itself still shows as "today". Returns how many moved.
func RefreshAutoRenewalSubscriptions(now time.Time) int {
	if IsStandbyMode() || DB == nil {
		return 0
	}
	today := now.In(currentLocation())
	var due []model.Subscription
	if err := DB.Where("auto_renewal = ? AND paused = ? AND next_date < ?", true, false,
		today.Format(model.SubscriptionDateLayout)).Find(&due).Error; err != nil {
		log.Printf("NEZHA>> Subscription auto-renewal query failed: %v", err)
		return 0
	}
	moved := 0
	for i := range due {
		old := due[i].NextDate
		if !due[i].Advance(today) {
			continue
		}
		// Guarded by the old date: a concurrent edit in the UI wins.
		res := DB.Model(&model.Subscription{}).Where("id = ? AND next_date = ?", due[i].ID, old).
			Updates(map[string]any{"next_date": due[i].NextDate, "anchor_day": due[i].AnchorDay})
		if res.Error != nil {
			log.Printf("NEZHA>> Subscription #%d auto-renewal failed: %v", due[i].ID, res.Error)
			continue
		}
		moved += int(res.RowsAffected)
	}
	return moved
}

// subscriptionsForExpiry feeds the reminder with everything that is not paused.
func subscriptionsForExpiry() []model.Subscription {
	if DB == nil {
		return nil
	}
	var list []model.Subscription
	if err := DB.Where("paused = ?", false).Order("id").Find(&list).Error; err != nil {
		log.Printf("NEZHA>> Subscription reminder query failed: %v", err)
	}
	return list
}

// RenewServerBilling records that a server was paid for: its billing period moves on by one cycle.
func RenewServerBilling(id uint64, now time.Time) error {
	if ServerShared == nil {
		return errServerBillingMissing
	}
	server, ok := ServerShared.Get(id)
	if !ok || server == nil {
		return errServerBillingMissing
	}
	next, ok := renewPublicNote(server.PublicNote, now.In(currentLocation()))
	if !ok {
		return errServerBillingMissing
	}
	res := DB.Model(&model.Server{}).Where("id = ? AND public_note = ?", id, server.PublicNote).Update("public_note", next)
	if res.Error != nil {
		log.Printf("NEZHA>> Server #%d renewal failed: %v", id, res.Error)
		return errors.New("保存失败，请重试")
	}
	if res.RowsAffected == 0 || !ServerShared.UpdatePublicNote(id, server.PublicNote, next) {
		return errors.New("服务器信息刚被修改过，请刷新后重试")
	}
	InvalidateAutoCycleTrafficCache()
	return nil
}

var errServerBillingMissing = errors.New("这台服务器没有可续费的账单信息")

// renewPublicNote advances endDate by at least one cycle, then until it is today or later, and sets
// startDate to the cycle before it. Everything else in the note is kept.
func renewPublicNote(note string, now time.Time) (string, bool) {
	var root map[string]any
	if json.Unmarshal([]byte(strings.TrimSpace(note)), &root) != nil {
		return note, false
	}
	billing, _ := root["billingDataMod"].(map[string]any)
	text := func(key string) string { s, _ := billing[key].(string); return s }
	kind, count, ok := parseBillingCycleUnit(text("cycle"))
	end, style, parsed := parseBillingDateWithStyle(text("endDate"), now.Location())
	if !ok || !parsed {
		return note, false
	}
	zone, base := end.Location(), end.In(now.Location())

	// 31 Jan, 28 Feb, 31 Mar: a date clamped to the month end takes its day from the period start.
	anchor := base.Day()
	if start, _, ok := parseBillingDateWithStyle(text("startDate"), now.Location()); ok &&
		anchor == daysInMonth(base.Year(), base.Month()) {
		anchor = max(anchor, start.In(now.Location()).Day())
	}
	step := func(k int) time.Time {
		if kind != "month" {
			return base.AddDate(0, 0, k*count)
		}
		return makeClampedMonthDate(base.Year(), base.Month()+time.Month(k*count), anchor, base.Hour(), base.Minute(), base.Second(), base.Location())
	}
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	for k := 1; k <= 40000; k++ {
		next := step(k)
		if next.Before(today) {
			continue
		}
		billing["startDate"] = formatBillingDateWithStyle(step(k-1), style, zone, now.Location())
		billing["endDate"] = formatBillingDateWithStyle(next, style, zone, now.Location())
		var buf bytes.Buffer
		enc := json.NewEncoder(&buf)
		enc.SetEscapeHTML(false)
		if enc.Encode(root) != nil {
			return note, false
		}
		return strings.TrimSpace(buf.String()), true
	}
	return note, false
}
