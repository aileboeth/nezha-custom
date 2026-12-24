package singleton

import (
	"log"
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
