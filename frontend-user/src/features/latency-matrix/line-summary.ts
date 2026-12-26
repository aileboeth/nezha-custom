import type { LatencyOverviewData } from "@/types/nezha-api";

export const BAR_COUNT = 20;
/** Below this a line is padded; a slow probe interval still fills the width. */
export const MIN_BARS = 10;

const ISPS = [
	{ label: "电信", pattern: /电信|telecom|\bCT\b/i },
	{ label: "联通", pattern: /联通|unicom|\bCU\b/i },
	{ label: "移动", pattern: /移动|china\s?mobile|\bCM\b/i },
];

export interface LatencyLine {
	label: string;
	latest: number | null;
	loss: number | null;
	/** Oldest first, MIN_BARS to BAR_COUNT long; undefined = nothing measured yet. */
	bars: ({ delay: number | null; loss: number } | undefined)[];
}

const mean = (values: number[]) =>
	values.length > 0
		? values.reduce((sum, value) => sum + value, 0) / values.length
		: null;

/**
 * The three carriers of one server, each averaged over its probe cities (IPv4
 * when both exist). Without carrier probes: the first three monitors as they are.
 */
export function summarizeLines(
	overview: LatencyOverviewData | undefined,
	serverId: number,
): LatencyLine[] {
	const cells = overview?.servers?.find((s) => s.id === serverId)?.cells;
	if (!overview || !cells) return [];
	const monitors = overview.monitors.filter((monitor) => cells[monitor.id]);

	let groups = ISPS.map(({ label, pattern }) => {
		const all = monitors.filter((monitor) => pattern.test(monitor.name));
		const v4 = all.filter((monitor) => !/v6/i.test(monitor.name));
		return { label, monitors: v4.length > 0 ? v4 : all };
	}).filter((group) => group.monitors.length > 0);
	if (groups.length === 0)
		groups = monitors
			.slice(0, 3)
			.map((monitor) => ({ label: monitor.name, monitors: [monitor] }));

	return groups.map(({ label, monitors: members }) => {
		const stats = members.map((monitor) => cells[monitor.id]);
		const byTime = new Map<number, { delays: number[]; losses: number[] }>();
		for (const point of stats.flatMap((cell) => cell.sparkline ?? [])) {
			const slot = byTime.get(point.ts) ?? { delays: [], losses: [] };
			if (point.delay !== null) slot.delays.push(point.delay);
			slot.losses.push(point.loss);
			byTime.set(point.ts, slot);
		}
		const slots = [...byTime.entries()]
			.sort(([a], [b]) => a - b)
			.map(([, slot]) => slot);
		const size = Math.max(1, Math.ceil(slots.length / BAR_COUNT));
		const bars: LatencyLine["bars"] = [];
		for (let i = 0; i < slots.length; i += size) {
			const chunk = slots.slice(i, i + size);
			bars.push({
				delay: mean(chunk.flatMap((slot) => slot.delays)),
				loss: mean(chunk.flatMap((slot) => slot.losses)) ?? 0,
			});
		}
		return {
			label,
			latest: mean(
				stats.flatMap((cell) =>
					cell.latest_ms === null ? [] : [cell.latest_ms],
				),
			),
			loss: mean(stats.map((cell) => cell.loss_percent)),
			bars: [
				...Array.from(
					{ length: Math.max(0, MIN_BARS - bars.length) },
					() => undefined,
				),
				...bars,
			],
		};
	});
}
