import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import NumericText from "@/components/NumericText";
import {
	isPageTransition,
	pageRendered,
	transitionTo,
} from "@/features/motion/page-transition";
import { rubberBand, shouldClose } from "@/features/motion/sheet-drag";

describe("rolling numbers", () => {
	it("reads as plain text and keeps a digit's reel when the number grows", () => {
		const { container, rerender } = render(<NumericText value="9.5 GiB" />);
		expect(screen.getByText("9.5 GiB")).toBeInTheDocument();
		const reels = () => container.querySelectorAll<HTMLElement>(".nz-digit");
		const last = reels()[1];
		rerender(<NumericText value="10.7 GiB" />);
		expect(reels()).toHaveLength(3);
		expect(reels()[2]).toBe(last);
		expect((last.firstElementChild as HTMLElement).style.transform).toBe(
			"translateY(-70%)",
		);
	});
});

describe("bottom sheet", () => {
	it("closes by distance or by speed, and resists being pulled up", () => {
		expect(shouldClose(80, 0, 600)).toBe(false);
		expect(shouldClose(300, 0, 600)).toBe(true);
		expect(shouldClose(40, 1.2, 600)).toBe(true);
		expect(shouldClose(260, -0.8, 600)).toBe(false);
		expect(rubberBand(100, 600)).toBeLessThan(60);
		expect(rubberBand(1e6, 600)).toBeLessThan(600);
	});
});

describe("transitionTo", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		Reflect.deleteProperty(document, "startViewTransition");
	});

	it("just navigates where the browser has no view transitions", () => {
		const navigate = vi.fn();
		transitionTo(navigate, null, () => null);
		expect(navigate).toHaveBeenCalledOnce();
		expect(isPageTransition()).toBe(false);
	});

	it("hands the name from the card to the panel and cleans up", async () => {
		vi.stubGlobal("matchMedia", () => ({ matches: false }));
		const card = document.createElement("div");
		const panel = document.createElement("div");
		const names: string[] = [];
		let finish!: () => void;
		Object.assign(document, {
			startViewTransition: (update: () => Promise<void>) => {
				names.push(card.style.viewTransitionName);
				const done = update().then(() => {
					names.push(card.style.viewTransitionName);
					names.push(panel.style.viewTransitionName);
				});
				const finished = done.then(
					() =>
						new Promise<void>((resolve) => {
							finish = resolve;
						}),
				);
				return { ready: done, finished };
			},
		});
		transitionTo(
			() => queueMicrotask(pageRendered),
			card,
			() => panel,
		);
		await vi.waitFor(() => expect(names).toHaveLength(3));
		expect(names).toEqual(["nz-server", "", "nz-server"]);
		expect(isPageTransition()).toBe(true);
		await vi.waitFor(() => expect(finish).toBeDefined());
		finish();
		await vi.waitFor(() => expect(isPageTransition()).toBe(false));
		expect(panel.style.viewTransitionName).toBe("");
		expect(document.documentElement).not.toHaveAttribute(
			"data-page-transition",
		);
	});
});
