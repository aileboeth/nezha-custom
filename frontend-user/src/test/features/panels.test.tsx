import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MonthBars } from "@/features/panels/MonthBars";
import { ToolPanel } from "@/features/panels/ToolPanel";
import { analyzeTraffic, sortTraffic } from "@/features/panels/traffic";
import { occurrences, type PayItem } from "@/features/subscriptions/items";
import { createServer } from "@/test/fixtures";

const pay = (overrides: Partial<PayItem>) =>
	({
		key: "a",
		name: "a",
		cycle: "month",
		nextDate: "2026-12-31",
		paused: false,
		...overrides,
	}) as PayItem;

describe("occurrences", () => {
	it("repeats a payment through the range, clamped to short months", () => {
		const found = occurrences([pay({})], "2026-12-01", "2027-03-31");
		expect(found.map(({ date }) => date)).toEqual([
			"2026-12-31",
			"2027-01-31",
			"2027-02-28",
			"2027-03-31",
		]);
		expect(found.map(({ projected }) => projected)).toEqual([
			false,
			true,
			true,
			true,
		]);
	});

	it("leaves out paused items and what is due outside the range", () => {
		const items = [
			pay({ paused: true }),
			pay({ cycle: "year", nextDate: "2027-05-01" }),
		];
		expect(occurrences(items, "2026-12-01", "2026-12-31")).toEqual([]);
	});
});

describe("analyzeTraffic", () => {
	const GB = 1024 ** 3;
	const stats = (transfer: number, max: number) => ({
		1: {
			name: "",
			from: "2026-12-01T00:00:00Z",
			to: "2026-12-31T00:00:00Z",
			max,
			min: 0,
			server_name: { 1: "edge" },
			transfer: { 1: transfer },
			next_update: {},
		},
	});
	const now = Date.parse("2026-12-11T00:00:00Z");
	const servers = [createServer({ id: 1 }), createServer({ id: 2 })];

	it("extends the pace so far to the end of the period", () => {
		const [server, ...others] = analyzeTraffic(
			servers,
			stats(500 * GB, 1000 * GB),
			now,
		);
		expect(others).toEqual([]);
		expect(server.perDay / GB).toBeCloseTo(50);
		expect(server.expected / GB).toBeCloseTo(1500);
		expect(server).toMatchObject({ daysLeft: 20, risky: true });
	});

	it("never warns about a server without a limit", () => {
		const [server] = analyzeTraffic(servers, stats(900 * GB, 0), now);
		expect(server).toMatchObject({ total: 0, risky: false });
		expect(sortTraffic([server], "share")).toHaveLength(1);
	});
});

describe("MonthBars", () => {
	it("moves with the arrow keys and stops at the ends", () => {
		const onSelect = vi.fn();
		render(
			<MonthBars
				months={[
					{ key: "1", label: "1", total: 5 },
					{ key: "2", label: "2", total: 0 },
				]}
				selected={0}
				onSelect={onSelect}
				valueText="x"
			/>,
		);
		const slider = screen.getByRole("slider");
		fireEvent.keyDown(slider, { key: "ArrowRight" });
		expect(onSelect).toHaveBeenLastCalledWith(1);
		fireEvent.keyDown(slider, { key: "ArrowLeft" });
		expect(onSelect).toHaveBeenLastCalledWith(0);
	});
});

describe("ToolPanel", () => {
	it("closes on cancel (Esc, click outside) and on its button", () => {
		const { prototype } = HTMLDialogElement;
		prototype.showModal ??= () => {};
		prototype.close ??= () => {};
		vi.spyOn(prototype, "showModal").mockImplementation(function (
			this: HTMLDialogElement,
		) {
			this.setAttribute("open", "");
		});
		vi.spyOn(prototype, "close").mockImplementation(function (
			this: HTMLDialogElement,
		) {
			this.removeAttribute("open");
			this.dispatchEvent(new Event("close"));
		});
		const onClose = vi.fn();
		const show = () =>
			render(
				<ToolPanel open onClose={onClose} title="流量">
					x
				</ToolPanel>,
			);
		const first = show();
		const cancel = new Event("cancel", { cancelable: true });
		screen.getByRole("dialog").dispatchEvent(cancel);
		expect(cancel.defaultPrevented).toBe(true);
		expect(onClose).toHaveBeenCalledTimes(1);
		first.unmount();
		show();
		fireEvent.click(screen.getByRole("button", { name: "关闭" }));
		expect(onClose).toHaveBeenCalledTimes(2);
	});
});
