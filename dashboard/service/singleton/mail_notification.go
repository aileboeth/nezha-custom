package singleton

import (
	"context"
	"errors"
	"html"
	"strings"
	"time"

	"github.com/nezhahq/nezha/model"
)

func init() { model.MailSender = sendMailNotification }

// sendMailNotification mails an alert with the SMTP account and the recipients of the expiry
// reminder. The address list is fixed there, so a notification entry cannot be used as a relay.
func sendMailNotification(ctx context.Context, message string) error {
	if ExpiryNotifyShared == nil {
		return errors.New("到期提醒服务尚未初始化")
	}
	cfg := ExpiryNotifyShared.GetConfigSnapshot()
	if strings.TrimSpace(cfg.SMTPHost) == "" {
		return errors.New("请先在「到期提醒」页面填写 SMTP 邮箱")
	}
	siteName := "Nezha Monitoring"
	if Conf != nil && strings.TrimSpace(Conf.SiteName) != "" {
		siteName = strings.TrimSpace(Conf.SiteName)
	}
	subject, plain, body := buildAlertMail(siteName, message, time.Now().In(currentLocation()))
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	return sendSMTPEmail(ctx, cfg, siteName, subject, plain, body)
}

func buildAlertMail(siteName, message string, now time.Time) (subject, plain, body string) {
	message = strings.TrimSpace(message)
	line, _, _ := strings.Cut(message, "\n")
	if r := []rune(line); len(r) > 100 {
		line = string(r[:100]) + "…"
	}
	at := now.Format("2006-01-02 15:04:05")
	subject = "[" + siteName + "] " + sanitizeMailHeader(line)
	plain = message + "\n\n" + at
	body = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:#18181b;">` +
		`<div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e4e4e7;border-radius:12px;padding:24px;">` +
		`<div style="font-size:15px;line-height:1.7;white-space:pre-wrap;word-break:break-word;">` + html.EscapeString(message) + `</div>` +
		`<div style="margin-top:16px;font-size:12px;color:#71717a;">` + html.EscapeString(siteName+" · "+at) + `</div></div></body></html>`
	return subject, plain, body
}
