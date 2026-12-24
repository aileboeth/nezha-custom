import { describe, expect, it } from "vitest";
import { formatMoney } from "@/features/subscriptions/items";
import {
	CURRENCY_CODES,
	CURRENCY_SYMBOLS,
	currencyLabel,
	DEFAULT_EXCHANGE_RATES,
	detectCurrency,
} from "@/features/theme-custom/currencies";
import {
	convertToCNY,
	parseCurrencyAndAmount,
} from "@/features/theme-custom/server-billing";

describe("currencies", () => {
	it("recognises every currency by its own sign and by its code", () => {
		for (const code of CURRENCY_CODES) {
			expect(detectCurrency(`${CURRENCY_SYMBOLS[code]}19.99`)).toBe(code);
			expect(detectCurrency(`19.99 ${code}`)).toBe(code);
		}
		expect(new Set(Object.values(CURRENCY_SYMBOLS)).size).toBe(
			CURRENCY_CODES.length,
		);
	});

	it("does not mistake combined signs for the plain one", () => {
		expect(detectCurrency("US$5")).toBe("USD");
		expect(detectCurrency("HK$48")).toBe("HKD");
		expect(detectCurrency("￥30")).toBe("CNY");
		expect(detectCurrency("RMB 30")).toBe("CNY");
		expect(detectCurrency("免费")).toBeUndefined();
	});

	it("reads amounts and falls back to the given sign", () => {
		expect(parseCurrencyAndAmount("₺1,499.99")).toEqual({
			value: 1499.99,
			currencyCode: "TRY",
			currencySymbol: "₺",
		});
		expect(parseCurrencyAndAmount("30", "¥").currencyCode).toBe("CNY");
	});

	it("converts even without live rates", () => {
		expect(convertToCNY(768, "TRY", DEFAULT_EXCHANGE_RATES)).toBeCloseTo(100);
		for (const code of CURRENCY_CODES)
			expect(DEFAULT_EXCHANGE_RATES[code]).toBeGreaterThan(0);
	});

	it("shows signs and names, not codes", () => {
		expect(currencyLabel("TRY")).toBe("₺ 土耳其里拉");
		expect(formatMoney(499.99, "TRY")).toBe("₺499.99");
		expect(formatMoney(20, "MYR")).toBe("RM 20");
	});
});
