package controller

import (
	"errors"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"github.com/nezhahq/nezha/model"
	"github.com/nezhahq/nezha/service/singleton"
)

// GET /api/v1/subscription (admin required)
func listSubscription(c *gin.Context) (*model.SubscriptionOverview, error) {
	overview, err := singleton.BuildSubscriptionOverview(time.Now())
	if err != nil {
		return nil, newGormError("%v", err)
	}
	return overview, nil
}

// POST /api/v1/subscription (admin required)
func createSubscription(c *gin.Context) (model.Subscription, error) {
	var form model.SubscriptionForm
	var sub model.Subscription
	if err := c.ShouldBindJSON(&form); err != nil {
		return sub, err
	}
	if err := form.ApplyTo(&sub); err != nil {
		return model.Subscription{}, err
	}
	if err := singleton.DB.Create(&sub).Error; err != nil {
		return model.Subscription{}, newGormError("%v", err)
	}
	return sub, nil
}

// PATCH /api/v1/subscription/:id (admin required)
func updateSubscription(c *gin.Context) (model.Subscription, error) {
	var form model.SubscriptionForm
	if err := c.ShouldBindJSON(&form); err != nil {
		return model.Subscription{}, err
	}
	return changeSubscription(c, form.ApplyTo)
}

// POST /api/v1/subscription/:id/renew (admin required): paid, move on to the next cycle
func renewSubscription(c *gin.Context) (model.Subscription, error) {
	return changeSubscription(c, func(sub *model.Subscription) error {
		if !sub.Advance(time.Now().In(singleton.CurrentLocation())) {
			return errors.New("无法推算下一次续费日期，请手动编辑")
		}
		return nil
	})
}

// POST /api/v1/subscription/server/:id/renew (admin required): the same for the billing data of a server
func renewServerBilling(c *gin.Context) (any, error) {
	id, err := subscriptionID(c)
	if err != nil {
		return nil, err
	}
	return nil, singleton.RenewServerBilling(id, time.Now())
}

// DELETE /api/v1/subscription/:id (admin required)
func deleteSubscription(c *gin.Context) (any, error) {
	id, err := subscriptionID(c)
	if err != nil {
		return nil, err
	}
	res := singleton.DB.Delete(&model.Subscription{}, id)
	if res.Error != nil {
		return nil, newGormError("%v", res.Error)
	}
	if res.RowsAffected == 0 {
		return nil, errSubscriptionNotFound
	}
	return nil, nil
}

var errSubscriptionNotFound = errors.New("订阅不存在，可能已被删除")

func subscriptionID(c *gin.Context) (uint64, error) {
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		return 0, errSubscriptionNotFound
	}
	return id, nil
}

func changeSubscription(c *gin.Context, change func(*model.Subscription) error) (model.Subscription, error) {
	id, err := subscriptionID(c)
	if err != nil {
		return model.Subscription{}, err
	}
	var sub model.Subscription
	var changeErr error
	err = singleton.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&sub, id).Error; err != nil {
			return err
		}
		if changeErr = change(&sub); changeErr != nil {
			return changeErr
		}
		return tx.Save(&sub).Error
	})
	switch {
	case err == nil:
		return sub, nil
	case changeErr != nil:
		return model.Subscription{}, changeErr
	case errors.Is(err, gorm.ErrRecordNotFound):
		return model.Subscription{}, errSubscriptionNotFound
	default:
		return model.Subscription{}, newGormError("%v", err)
	}
}
