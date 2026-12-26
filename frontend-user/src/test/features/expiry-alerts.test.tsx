import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	areAlertsMuted,
	ExpiryAlertToasts,
} from "@/features/theme-custom/ExpiryAlertToasts";
import {
	DEFAULT_THEME_CONFIG,
	ThemeCustomProvider,
} from "@/features/theme-custom/theme-config";
import { createServer } from "@/test/fixtures";

const server = createServer({
	name: "edge",
	public_note: JSON.stringify({
		billingDataMod: {
			startDate: "2026-11-30T12:00:00",
			endDate: "2026-12-30T12:00:00",
			autoRenewal: "0",
			cycle: "月",
			amount: "$5",
		},
	}),
});

describe("expiry alerts", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 11, 27, 12));
		localStorage.removeItem("nz-expiry-muted");
	});
	afterEach(() => vi.useRealTimers());

	const show = () => {
		const onDone = vi.fn();
		render(
			<ThemeCustomProvider rawConfig={DEFAULT_THEME_CONFIG}>
				<ExpiryAlertToasts servers={[server]} onAllDismissed={onDone} />
			</ThemeCustomProvider>,
		);
		return onDone;
	};

	it("can be silenced until the month is over", () => {
		const onDone = show();
		expect(screen.getByText("3 天后")).toBeInTheDocument();
		expect(areAlertsMuted()).toBe(false);
		fireEvent.click(screen.getByRole("button", { name: "本月不再提醒" }));
		act(() => void vi.advanceTimersByTime(300));
		expect(onDone).toHaveBeenCalled();
		expect(areAlertsMuted()).toBe(true);
		vi.setSystemTime(new Date(2027, 0, 1, 0, 1));
		expect(areAlertsMuted()).toBe(false);
	});

	it("closing it keeps the reminder for the next visit", () => {
		const onDone = show();
		fireEvent.click(screen.getByRole("button", { name: "关闭到期提醒" }));
		act(() => void vi.advanceTimersByTime(300));
		expect(onDone).toHaveBeenCalled();
		expect(areAlertsMuted()).toBe(false);
	});

	it("does not leave from under the pointer", () => {
		const onDone = show();
		fireEvent.pointerEnter(screen.getByRole("status"));
		act(() => void vi.advanceTimersByTime(20_000));
		expect(onDone).not.toHaveBeenCalled();
		fireEvent.pointerLeave(screen.getByRole("status"));
		act(() => void vi.advanceTimersByTime(8500));
		act(() => void vi.advanceTimersByTime(300));
		expect(onDone).toHaveBeenCalled();
	});
});
