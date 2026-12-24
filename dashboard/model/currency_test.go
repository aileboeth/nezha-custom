package model

import (
	"os"
	"regexp"
	"testing"
)

func TestDetectCurrencySymbol(t *testing.T) {
	for text, want := range map[string]string{
		"₺499.99": "₺", "₹ 1,999": "₹", "$5": "$", "US$5": "$", "HK$48": "HK$", "NT$ 390": "NT$", "S$9.9": "S$", "AR$1": "AR$", "R$ 20": "R$",
		"¥30": "¥", "￥30": "¥", "JP¥980": "JP¥", "£5": "£", "E£99": "E£", "RM20": "RM", "Rp50000": "Rp",
		"30 HKD": "HK$", "500TRY": "₺", "20 usd/mo": "$", "RMB 30": "¥", "30": "", "免费": "", "20 abc": "",
	} {
		if got := DetectCurrencySymbol(text); got != want {
			t.Errorf("%q: got %q, want %q", text, got, want)
		}
	}
}

// The two lists are maintained by hand; this keeps them equal.
func TestCurrenciesMatchFrontend(t *testing.T) {
	src, err := os.ReadFile("../../frontend-user/src/features/theme-custom/currencies.ts")
	if err != nil {
		t.Skip("frontend sources not available")
	}
	rows := regexp.MustCompile(`(?m)^\t([A-Z]{3}): \{ symbol: "([^"]+)"`).FindAllStringSubmatch(string(src), -1)
	if len(rows) != len(currencies) {
		t.Fatalf("frontend has %d currencies, backend %d", len(rows), len(currencies))
	}
	for i, row := range rows {
		if row[1] != currencies[i].code || row[2] != currencies[i].symbol {
			t.Errorf("row %d: frontend %s %s, backend %s %s", i, row[1], row[2], currencies[i].code, currencies[i].symbol)
		}
	}
}
