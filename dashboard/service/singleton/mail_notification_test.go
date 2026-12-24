package singleton

import (
	"bufio"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/nezhahq/nezha/model"
)

// fakeSMTP accepts one message and returns the envelope recipients and the raw data.
func fakeSMTP(t *testing.T) (port int, got <-chan []string) {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = l.Close() })
	out := make(chan []string, 1)
	go func() {
		c, err := l.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		_ = c.SetDeadline(time.Now().Add(10 * time.Second))
		r := bufio.NewReader(c)
		say := func(s string) { _, _ = c.Write([]byte(s + "\r\n")) }
		say("220 test")
		var rcpt []string
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				return
			}
			switch cmd := strings.ToUpper(line); {
			case strings.HasPrefix(cmd, "RCPT TO:"):
				rcpt = append(rcpt, strings.Trim(strings.TrimSpace(line[8:]), "<>"))
				say("250 ok")
			case strings.HasPrefix(cmd, "DATA"):
				say("354 go")
				var data strings.Builder
				for {
					l, err := r.ReadString('\n')
					if err != nil || l == ".\r\n" {
						break
					}
					data.WriteString(l)
				}
				say("250 ok")
				out <- append(rcpt, data.String())
			case strings.HasPrefix(cmd, "QUIT"):
				say("221 bye")
				return
			default:
				say("250 ok")
			}
		}
	}()
	return l.Addr().(*net.TCPAddr).Port, out
}

func withMailConfig(t *testing.T, cfg model.ExpiryNotifyConfig) {
	t.Helper()
	orig := ExpiryNotifyShared
	t.Cleanup(func() { ExpiryNotifyShared = orig })
	ExpiryNotifyShared = &ExpiryNotifyClass{cfg: cfg}
}

func sendTestNotification(url, message string) error {
	n := &model.Notification{Name: "mail", URL: url, RequestMethod: model.NotificationRequestMethodPOST, RequestType: model.NotificationRequestTypeJSON}
	return (&model.NotificationServerBundle{Notification: n, Loc: time.UTC}).Send(message)
}

func TestMailNotificationGoesToConfiguredRecipients(t *testing.T) {
	port, got := fakeSMTP(t)
	withMailConfig(t, model.ExpiryNotifyConfig{SMTPHost: "127.0.0.1", SMTPPort: port, SMTPEncryption: model.SMTPEncryptionNone, EmailFrom: "from@example.com", EmailTo: "a@example.com, b@example.com"})
	if err := sendTestNotification("mailto:", "[Incident] 掉线 <b>82</b>\nBcc: evil@example.com"); err != nil {
		t.Fatal(err)
	}
	m := <-got
	if len(m) != 3 || m[0] != "a@example.com" || m[1] != "b@example.com" {
		t.Fatalf("recipients: %v", m[:len(m)-1])
	}
	headers, _, _ := strings.Cut(m[2], "\r\n\r\n")
	if strings.Contains(headers, "evil") {
		t.Error("message text reached the headers")
	}
	if !strings.Contains(headers, "Subject: =?utf-8?b?") {
		t.Errorf("unexpected headers:\n%s", headers)
	}
}

func TestMailNotificationRefusesOwnAddressAndMissingAccount(t *testing.T) {
	withMailConfig(t, model.ExpiryNotifyConfig{})
	if err := sendTestNotification("mailto:", "x"); err == nil || !strings.Contains(err.Error(), "到期提醒") {
		t.Errorf("missing account: %v", err)
	}
	if err := sendTestNotification("mailto:someone@example.com", "x"); err == nil {
		t.Error("a free recipient must be refused")
	}
}

func TestBuildAlertMail(t *testing.T) {
	subject, plain, body := buildAlertMail("服务器", " [Incident] <82> down\r\nsecond line ", time.Date(2026, 12, 24, 22, 0, 0, 0, time.UTC))
	if subject != "[服务器] [Incident] <82> down" || !strings.Contains(plain, "second line") || strings.Contains(body, "<82>") || !strings.Contains(body, "&lt;82&gt;") {
		t.Errorf("%q\n%q\n%s", subject, plain, body)
	}
	if s, _, _ := buildAlertMail("x", strings.Repeat("长", 300), time.Now()); len([]rune(s)) > 110 {
		t.Error("subject not shortened")
	}
}
