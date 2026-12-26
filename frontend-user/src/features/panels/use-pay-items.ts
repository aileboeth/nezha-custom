import { useEffect, useMemo, useState } from "react";
import { useSubscriptions } from "@/features/subscriptions/api";
import {
	buildPayItems,
	type PayItem,
	todayISO,
} from "@/features/subscriptions/items";
import {
	CURRENCY_SYMBOLS,
	type CurrencyCode,
	convertToCNY,
	DEFAULT_EXCHANGE_RATES,
	fetchExchangeRates,
} from "@/features/theme-custom/server-billing";
import { useThemeConfig } from "@/features/theme-custom/theme-config";
import { safeLocalStorage } from "@/lib/storage";
import type { NezhaServer } from "@/types/nezha-api";

/** Everything that is paid for regularly, as on the subscriptions page. */
export function usePayItems(servers: NezhaServer[]) {
	const { remaining_value } = useThemeConfig();
	const { data } = useSubscriptions();
	const signature = servers
		.map((s) => `${s.id}:${s.name}:${s.country_code}:${s.public_note ?? ""}`)
		.join("|");
	// biome-ignore lint/correctness/useExhaustiveDependencies: the signature stands in for the per-second server list
	const items = useMemo<PayItem[]>(
		() =>
			data
				? buildPayItems(servers, data, remaining_value.default_currency || "$")
				: [],
		[signature, data, remaining_value.default_currency],
	);
	return { items, today: data?.today ?? todayISO(), loading: !data };
}

/** The currency totals are shown in; shared with the subscriptions page. */
export function useDisplayCurrency() {
	const { finance_widget } = useThemeConfig();
	const [rates, setRates] = useState<Record<string, number>>(
		DEFAULT_EXCHANGE_RATES,
	);
	const [currency, setStored] = useState<CurrencyCode>(() => {
		const saved = safeLocalStorage.getItem("fin_currency");
		return saved && saved in CURRENCY_SYMBOLS
			? (saved as CurrencyCode)
			: finance_widget.default_currency || "CNY";
	});
	useEffect(() => {
		void fetchExchangeRates().then(setRates);
	}, []);

	const symbol = CURRENCY_SYMBOLS[currency];
	const gap = /[A-Za-z]$/.test(symbol) ? " " : "";
	return {
		currency,
		setCurrency: (next: CurrencyCode) => {
			setStored(next);
			safeLocalStorage.setItem("fin_currency", next);
		},
		toCNY: (item: PayItem) => convertToCNY(item.amount, item.currency, rates),
		/** Always two decimals: a rolling number must not change its length. */
		format: (cny: number) =>
			`${symbol}${gap}${(cny * (rates[currency] || 1)).toLocaleString("en-US", {
				minimumFractionDigits: 2,
				maximumFractionDigits: 2,
			})}`,
	};
}
