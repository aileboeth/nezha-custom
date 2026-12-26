import {
	extractCycleTrafficMap,
	parseServerBilling,
} from "@/features/theme-custom/server-billing";
import type { CycleTransferStats, NezhaServer } from "@/types/nezha-api";

const DAY = 86_400_000;
const GB = 1024 ** 3;
/** Old configurations wrote "unlimited" as an absurdly large quota. */
const UNLIMITED_FROM = 1e10 * GB;

/** All amounts in bytes. `total` 0 = no limit. */
export interface ServerTraffic {
	id: number;
	name: string;
	country: string;
	used: number;
	total: number;
	/** Since the machine started counting. */
	lifetime: number;
	perDay: number;
	/** At the pace so far, at the end of the period. */
	expected: number;
	daysLeft: number;
	risky: boolean;
}

export const TRAFFIC_SORTS = {
	used: "已用最多",
	share: "占比最高",
	left: "剩余最多",
	perDay: "跑得最快",
	reset: "最早重置",
} as const;
export type TrafficSort = keyof typeof TRAFFIC_SORTS;

const shareOf = (server: ServerTraffic) =>
	server.total > 0 ? server.used / server.total : 0;

const SORT_VALUE: Record<TrafficSort, (server: ServerTraffic) => number> = {
	used: (server) => server.used,
	share: shareOf,
	left: (server) => server.total - server.used,
	perDay: (server) => server.perDay,
	reset: (server) => -server.daysLeft,
};

export function analyzeTraffic(
	servers: NezhaServer[],
	stats: CycleTransferStats | undefined,
	now = Date.now(),
): ServerTraffic[] {
	const cycles = extractCycleTrafficMap(stats);
	const found: ServerTraffic[] = [];
	for (const server of servers) {
		const cycle = cycles.get(server.id);
		const unlimitedPlan = /无限|不限|unlimited/i.test(
			parseServerBilling(server)?.trafficVol ?? "",
		);
		if (!cycle && !unlimitedPlan) continue;

		const lifetime =
			(server.state?.net_in_transfer || 0) +
			(server.state?.net_out_transfer || 0);
		const used = cycle ? cycle.transfer : lifetime;
		const total =
			!cycle || unlimitedPlan || cycle.max <= 0 || cycle.max > UNLIMITED_FROM
				? 0
				: cycle.max;
		const from = cycle ? Date.parse(cycle.from) : Number.NaN;
		const to = cycle ? Date.parse(cycle.to) : Number.NaN;
		// The first day says little about the month, so it counts in full.
		const elapsed = Math.max(1, (now - from) / DAY);
		const left = Math.max(0, (to - now) / DAY);
		const perDay = Number.isFinite(from) ? used / elapsed : 0;
		const expected = Number.isFinite(left) ? used + perDay * left : used;
		found.push({
			id: server.id,
			name: server.name,
			country: server.country_code,
			used,
			total,
			lifetime,
			perDay,
			expected,
			daysLeft: Number.isFinite(left) ? Math.ceil(left) : 0,
			risky: total > 0 && expected > total,
		});
	}
	return found;
}

export const sortTraffic = (servers: ServerTraffic[], by: TrafficSort) =>
	[...servers].sort((a, b) => SORT_VALUE[by](b) - SORT_VALUE[by](a));
