import {
	CURRENCY_SYMBOLS,
	type CurrencyCode,
	convertToCNY,
	formatLocalISODate,
	parseServerBilling,
} from "@/features/theme-custom/server-billing";
import type { NezhaServer } from "@/types/nezha-api";
import type {
	Subscription,
	SubscriptionCycle,
	SubscriptionOverview,
} from "./api";

export const CYCLE_MONTHS: Record<SubscriptionCycle, number> = {
	month: 1,
	quarter: 3,
	"half-year": 6,
	year: 12,
};

export const CYCLE_LABELS: Record<SubscriptionCycle, string> = {
	month: "月",
	quarter: "季",
	"half-year": "半年",
	year: "年",
};

/** One recurring payment, whether it is a subscription or a server with billing data. */
export interface PayItem {
	key: string;
	kind: "subscription" | "server";
	id: number;
	name: string;
	icon: string;
	country: string;
	detail: string;
	amount: number;
	currency: CurrencyCode;
	cycle: SubscriptionCycle;
	nextDate: string;
	remainDays: number;
	autoRenewal: boolean;
	paused: boolean;
}

const DAY = 86_400_000;

const utcDay = (iso: string) => {
	const [y, m, d] = iso.split("-").map(Number);
	return Date.UTC(y, m - 1, d);
};

export const daysBetween = (from: string, to: string) =>
	Math.round((utcDay(to) - utcDay(from)) / DAY);

export function addDays(iso: string, days: number): string {
	return new Date(utcDay(iso) + days * DAY).toISOString().slice(0, 10);
}

/** Month arithmetic that clamps instead of spilling over: 31 Jan + 1 = 28 Feb. */
export function addMonths(iso: string, months: number): string {
	const [y, m, d] = iso.split("-").map(Number);
	const last = new Date(Date.UTC(y, m - 1 + months + 1, 0));
	return new Date(
		Date.UTC(
			last.getUTCFullYear(),
			last.getUTCMonth(),
			Math.min(d, last.getUTCDate()),
		),
	)
		.toISOString()
		.slice(0, 10);
}

export const todayISO = () => formatLocalISODate(new Date());

export function buildPayItems(
	servers: NezhaServer[],
	{ today, subscriptions, server_dates }: SubscriptionOverview,
	defaultSymbol: string,
): PayItem[] {
	const items: PayItem[] = subscriptions.map((s) => ({
		key: `sub-${s.id}`,
		kind: "subscription",
		id: s.id,
		name: s.name,
		icon: s.icon,
		country: "",
		detail: [s.category, s.note].filter(Boolean).join(" · "),
		amount: s.amount,
		currency: s.currency,
		cycle: s.cycle,
		nextDate: s.next_date,
		remainDays: daysBetween(today, s.next_date),
		autoRenewal: s.auto_renewal,
		paused: s.paused,
	}));
	for (const server of servers) {
		const b = parseServerBilling(server, defaultSymbol);
		const nextDate = server_dates[server.id];
		if (!b || !nextDate) continue;
		items.push({
			key: `srv-${server.id}`,
			kind: "server",
			id: server.id,
			name: server.name,
			icon: "",
			country: b.countryCode,
			detail: ["服务器", b.merchant].filter(Boolean).join(" · "),
			amount: b.price,
			currency: b.currencyCode,
			cycle: b.period,
			nextDate,
			remainDays: daysBetween(today, nextDate),
			autoRenewal: b.autoRenewal,
			paused: false,
		});
	}
	return items.sort(
		(a, b) => a.remainDays - b.remainDays || a.name.localeCompare(b.name),
	);
}

export interface Charge {
	item: PayItem;
	/** Days from today; overdue payments count as due today. */
	day: number;
}

export function chargesWithin(items: PayItem[], days: number): Charge[] {
	const charges: Charge[] = [];
	for (const item of items) {
		if (item.paused) continue;
		if (item.remainDays < 0) {
			charges.push({ item, day: 0 });
			continue;
		}
		for (let step = 0; step < 40; step += 1) {
			const date = addMonths(item.nextDate, step * CYCLE_MONTHS[item.cycle]);
			const day = item.remainDays + daysBetween(item.nextDate, date);
			if (day > days) break;
			charges.push({ item, day });
		}
	}
	return charges.sort((a, b) => a.day - b.day);
}

export interface Occurrence {
	item: PayItem;
	date: string;
	/** False for the next payment, true for the ones expected after it. */
	projected: boolean;
}

/** Every payment due from `from` to `to`, both included. */
export function occurrences(
	items: PayItem[],
	from: string,
	to: string,
): Occurrence[] {
	const found: Occurrence[] = [];
	for (const item of items) {
		if (item.paused) continue;
		for (let step = 0; step < 240; step += 1) {
			const date = addMonths(item.nextDate, step * CYCLE_MONTHS[item.cycle]);
			if (date > to) break;
			if (date >= from) found.push({ item, date, projected: step > 0 });
		}
	}
	return found.sort((a, b) => a.date.localeCompare(b.date));
}

export function summarize(
	items: PayItem[],
	rates: Record<string, number>,
	charges: Charge[],
) {
	const cny = (item: PayItem) =>
		convertToCNY(item.amount, item.currency, rates);
	const monthly = items
		.filter((item) => !item.paused)
		.reduce((sum, item) => sum + cny(item) / CYCLE_MONTHS[item.cycle], 0);
	return {
		monthly,
		yearly: monthly * 12,
		upcoming: charges.reduce((sum, charge) => sum + cny(charge.item), 0),
	};
}

/** How much of the current paid period has gone by, 0..1. */
export function cycleProgress(item: PayItem): number {
	const start = addMonths(item.nextDate, -CYCLE_MONTHS[item.cycle]);
	const total = daysBetween(start, item.nextDate);
	return Math.min(1, Math.max(0, 1 - item.remainDays / total));
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
	const symbol = CURRENCY_SYMBOLS[currency];
	// "RM 20" reads better than "RM20"; signs stay attached.
	const gap = /[A-Za-z]$/.test(symbol) ? " " : "";
	return `${symbol}${gap}${amount.toLocaleString("en-US", {
		minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
		maximumFractionDigits: 2,
	})}`;
}

export function relativeDay(days: number): string {
	if (days < 0) return `过期 ${-days} 天`;
	if (days === 0) return "今天";
	if (days === 1) return "明天";
	if (days === 2) return "后天";
	return `${days} 天后`;
}

/**
 * The renewal calendar, totals and expiry toasts read billing from `public_note`.
 * Handing them subscriptions in that shape (negative ids) keeps those tools unchanged.
 * They round a time difference to days: local noon gives the right day at any hour, and
 * "0" stops them from rolling a payment that is due today (the server does the rolling).
 */
export function subscriptionsAsServers(list: Subscription[]): NezhaServer[] {
	return list
		.filter((s) => !s.paused)
		.map(
			(s) =>
				({
					id: -s.id,
					name: s.name,
					country_code: "",
					public_note: JSON.stringify({
						billingDataMod: {
							startDate: addMonths(s.next_date, -CYCLE_MONTHS[s.cycle]),
							endDate: `${s.next_date}T12:00:00`,
							autoRenewal: "0",
							cycle: CYCLE_LABELS[s.cycle],
							amount: `${s.amount} ${s.currency}`,
						},
						planDataMod: { extra: s.category || "订阅" },
					}),
				}) as NezhaServer,
		);
}
