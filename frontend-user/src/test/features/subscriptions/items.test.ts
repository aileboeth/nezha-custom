import { describe, expect, it } from "vitest";
import type { Subscription } from "@/features/subscriptions/api";
import { detectBrand } from "@/features/subscriptions/brands";
import {
	addMonths,
	buildPayItems,
	chargesWithin,
	cycleProgress,
	formatMoney,
	subscriptionsAsServers,
	summarize,
} from "@/features/subscriptions/items";
import { parseServerBilling } from "@/features/theme-custom/server-billing";
import type { NezhaServer } from "@/types/nezha-api";

const TODAY = "2026-12-24";
const RATES = { CNY: 1, USD: 0.125 };
const sub = (patch: Partial<Subscription>): Subscription => ({
	id: 1,
	name: "Claude Max",
	icon: "claude",
	category: "AI",
	amount: 100,
	currency: "USD",
	cycle: "month",
	next_date: "2026-12-27",
	auto_renewal: true,
	paused: false,
	url: "",
	note: "",
	...patch,
});
const items = (...list: Subscription[]) =>
	buildPayItems(
		[],
		{ today: TODAY, subscriptions: list, server_dates: {} },
		"$",
	);

describe("subscription items", () => {
	it("clamps month ends instead of spilling into the next month", () => {
		expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
		expect(addMonths("2027-01-31", 2)).toBe("2027-03-31");
		expect(addMonths("2027-03-31", -1)).toBe("2027-02-28");
		expect(addMonths("2026-12-15", 12)).toBe("2027-12-15");
	});

	it("sorts by due day and counts whole calendar days", () => {
		const list = items(
			sub({ id: 1, next_date: "2027-01-10" }),
			sub({ id: 2, next_date: "2026-12-22" }),
			sub({ id: 3, next_date: TODAY }),
		);
		expect(list.map((i) => [i.id, i.remainDays])).toEqual([
			[2, -2],
			[3, 0],
			[1, 17],
		]);
	});

	it("puts overdue payments on today, repeats short cycles and skips paused ones", () => {
		const list = items(
			sub({ id: 1, next_date: "2026-12-20", auto_renewal: false }),
			sub({ id: 2, next_date: TODAY }),
			sub({ id: 3, next_date: "2026-12-25", paused: true }),
			sub({ id: 4, next_date: "2027-01-24" }),
		);
		expect(chargesWithin(list, 31).map((c) => [c.item.id, c.day])).toEqual([
			[1, 0],
			[2, 0],
			[2, 31],
			[4, 31],
		]);
	});

	it("spreads yearly prices over months and converts currencies", () => {
		const list = items(
			sub({ amount: 100 }),
			sub({ id: 2, amount: 120, currency: "CNY", cycle: "year" }),
			sub({ id: 3, amount: 999, paused: true }),
		);
		const totals = summarize(list, RATES, chargesWithin(list, 30));
		expect(totals.monthly).toBeCloseTo(810);
		expect(totals.yearly).toBeCloseTo(9720);
	});

	it("reports how much of the period is used", () => {
		expect(cycleProgress(items(sub({ next_date: TODAY }))[0])).toBe(1);
		expect(cycleProgress(items(sub({ next_date: "2027-01-24" }))[0])).toBe(0);
		expect(cycleProgress(items(sub({ next_date: "2026-12-01" }))[0])).toBe(1);
	});

	it("round-trips through the server billing format used by the other tools", () => {
		const nextMonth = addMonths(new Date().toISOString().slice(0, 10), 1);
		const [server, ...rest] = subscriptionsAsServers([
			sub({ next_date: nextMonth, cycle: "half-year", currency: "HKD" }),
			sub({ id: 2, paused: true }),
		]);
		expect(rest).toEqual([]);
		expect(server.id).toBe(-1);
		expect(parseServerBilling(server)).toMatchObject({
			price: 100,
			currencyCode: "HKD",
			period: "half-year",
			merchant: "AI",
			expiryDateStr: nextMonth,
			isFree: false,
		});
	});

	it("includes servers with billing data and ignores the rest", () => {
		const server = (id: number, public_note: string) =>
			({ id, name: `s${id}`, country_code: "us", public_note }) as NezhaServer;
		const note = (billing: object) =>
			JSON.stringify({ billingDataMod: { autoRenewal: "0", ...billing } });
		const list = buildPayItems(
			[
				server(
					1,
					note({ endDate: "2099-01-01", cycle: "年", amount: "$49.99" }),
				),
				server(2, note({ endDate: "0000-00-00", cycle: "月", amount: "$1" })),
				server(3, ""),
			],
			{ today: TODAY, subscriptions: [], server_dates: { 1: "2027-01-01" } },
			"$",
		);
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({
			kind: "server",
			amount: 49.99,
			remainDays: 8,
			cycle: "year",
			country: "US",
		});
	});

	it("recognises brands and formats money", () => {
		expect(detectBrand("claude max 5x")?.key).toBe("claude");
		expect(detectBrand("GitHub Copilot")?.key).toBe("copilot");
		expect(detectBrand("房租")).toBeUndefined();
		expect(formatMoney(1234.5, "CNY")).toBe("¥1,234.50");
		expect(formatMoney(20, "USD")).toBe("$20");
	});
});
