import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WallpaperLayer } from "@/features/wallpaper/WallpaperLayer";
import { toneOf, videoOf } from "@/features/wallpaper/wallpaper";

const animated = "/api/v1/wallpaper/desktop?v=12&tone=dark&video=mp4";

/** jsdom has no matchMedia; `matching` lists the queries that apply. */
const media = (...matching: string[]) =>
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: matching.includes(query),
		addEventListener: () => {},
		removeEventListener: () => {},
	}));

describe("WallpaperLayer", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("reads the tone and the video from the URL of an upload", () => {
		expect(toneOf(animated)).toBe("dark");
		expect(videoOf(animated)).toBe("/api/v1/wallpaper/desktop.mp4?v=12");
		expect(videoOf("/api/v1/wallpaper/mobile?v=3&tone=light")).toBeUndefined();
		expect(videoOf("https://example.test/a.png?video=mp4")).toBeUndefined();
	});

	it("plays the video on wide screens, phones show their own picture", () => {
		vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
		media("(min-width: 640px)");
		const { container, unmount } = render(
			<WallpaperLayer image={animated} mobileImage="/phone.png" />,
		);
		expect(container.querySelector("video")).toHaveAttribute(
			"src",
			"/api/v1/wallpaper/desktop.mp4?v=12",
		);
		unmount();

		media();
		const phone = render(
			<WallpaperLayer image={animated} mobileImage="/phone.png" />,
		);
		expect(screen.getByTestId("wallpaper").style.backgroundImage).toContain(
			"/phone.png",
		);
		expect(phone.container.querySelector("video")).toBeNull();
	});

	it("keeps still for people who asked for less motion", () => {
		media("(min-width: 640px)", "(prefers-reduced-motion: reduce)");
		const { container } = render(<WallpaperLayer image={animated} />);
		expect(screen.getByTestId("wallpaper")).toBeInTheDocument();
		expect(container.querySelector("video")).toBeNull();
	});
});
