import { describe, expect, it } from "vitest";
import {
	BAR_COUNT,
	MIN_BARS,
	summarizeLines,
} from "@/features/latency-matrix/line-summary";
import type { LatencyOverviewData } from "@/types/nezha-api";

const cell = (delays: (number | null)[], loss = 0) => ({
	latest_ms: delays[delays.length - 1] ?? null,
	loss_percent: loss,
	sparkline: delays.map((delay, i) => ({ ts: i * 1000, delay, loss })),
});

const overview = (cells: Record<string, ReturnType<typeof cell>>) =>
	({
		monitors: [
			{ id: 1, name: "上海电信" },
			{ id: 2, name: "北京电信" },
			{ id: 3, name: "上海电信 v6" },
			{ id: 4, name: "广州移动" },
			{ id: 5, name: "Hong Kong · ICMP" },
		],
		servers: [{ id: 9, cells }],
	}) as unknown as LatencyOverviewData;

describe("summarizeLines", () => {
	it("averages each carrier over its cities and prefers IPv4", () => {
		const lines = summarizeLines(
			overview({ 1: cell([100, 120], 2), 2: cell([200, 140]), 3: cell([900]) }),
			9,
		);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatchObject({ label: "电信", latest: 130, loss: 1 });
		expect(lines[0].bars).toHaveLength(MIN_BARS);
		expect(lines[0].bars.slice(-3)).toEqual([
			undefined,
			{ delay: 150, loss: 1 },
			{ delay: 130, loss: 1 },
		]);
	});

	it("condenses long histories and keeps total failures visible", () => {
		const [line] = summarizeLines(
			overview({
				4: cell(
					Array.from({ length: 41 }, () => null),
					100,
				),
			}),
			9,
		);
		expect(line).toMatchObject({ label: "移动", latest: null, loss: 100 });
		expect(line.bars.length).toBeLessThanOrEqual(BAR_COUNT);
		expect(line.bars[line.bars.length - 1]).toEqual({ delay: null, loss: 100 });
	});

	it("does not take ICMP for a carrier, and copes with missing data", () => {
		expect(summarizeLines(overview({ 5: cell([30]) }), 9)[0].label).toBe(
			"Hong Kong · ICMP",
		);
		expect(summarizeLines(undefined, 9)).toEqual([]);
		expect(summarizeLines(overview({}), 1)).toEqual([]);
	});
});
