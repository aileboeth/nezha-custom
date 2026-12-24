package model

import (
	"regexp"
	"slices"
	"strings"
)

type currency struct{ code, symbol string }

// currencies lists what subscriptions may be priced in, in display order.
// Keep in step with frontend-user/src/features/theme-custom/currencies.ts.
var currencies = []currency{
	{"CNY", "¥"}, {"USD", "$"}, {"EUR", "€"}, {"GBP", "£"}, {"HKD", "HK$"},
	{"TRY", "₺"}, {"INR", "₹"}, {"JPY", "JP¥"}, {"KRW", "₩"}, {"TWD", "NT$"},
	{"SGD", "S$"}, {"MYR", "RM"}, {"THB", "฿"}, {"PHP", "₱"}, {"IDR", "Rp"},
	{"VND", "₫"}, {"PKR", "₨"}, {"EGP", "E£"}, {"NGN", "₦"}, {"ARS", "AR$"},
	{"BRL", "R$"}, {"RUB", "₽"}, {"UAH", "₴"}, {"AUD", "A$"}, {"CAD", "C$"},
	{"CHF", "CHF"},
}

var (
	currencyCodePattern = regexp.MustCompile(`(?i)(?:^|[^A-Z])([A-Z]{3})(?:$|[^A-Z])`)
	currencySigns       = func() []currency {
		list := append(slices.Clone(currencies), currency{"USD", "US$"}, currency{"CNY", "CN¥"}, currency{"CNY", "￥"})
		// Longest first: "HK$" and "US$" must win over "$", "JP¥" over "¥".
		slices.SortStableFunc(list, func(a, b currency) int { return len([]rune(b.symbol)) - len([]rune(a.symbol)) })
		return list
	}()
)

// CurrencySymbol returns the sign of an ISO code, or "" when the currency is not supported.
func CurrencySymbol(code string) string {
	for _, c := range currencies {
		if c.code == code {
			return c.symbol
		}
	}
	return ""
}

// CurrencySymbols returns every sign in display order.
func CurrencySymbols() []string {
	list := make([]string, len(currencies))
	for i, c := range currencies {
		list[i] = c.symbol
	}
	return list
}

// DetectCurrencySymbol finds the currency in free text such as "₺499.99", "30 HKD" or "US$5" and
// returns its sign, or "" when there is none.
func DetectCurrencySymbol(text string) string {
	for _, m := range currencyCodePattern.FindAllStringSubmatch(text, -1) {
		code := strings.ToUpper(m[1])
		if code == "RMB" {
			code = "CNY"
		}
		if s := CurrencySymbol(code); s != "" {
			return s
		}
	}
	for _, c := range currencySigns {
		if strings.Contains(text, c.symbol) {
			return CurrencySymbol(c.code)
		}
	}
	return ""
}
