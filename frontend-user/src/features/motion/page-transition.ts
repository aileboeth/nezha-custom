/**
 * Card <-> detail page as one continuous surface, on the View Transitions API.
 * Browsers without it, or people who asked for less motion, just navigate.
 */
const NAME = "nz-server";
/** Longer than any render from memory; a slow page falls back to a cross-fade. */
const RENDER_TIMEOUT = 500;

let running = false;
let rendered: (() => void) | undefined;

export const isPageTransition = () => running;

/** The app calls this after the new page is in the DOM. */
export const pageRendered = () => rendered?.();

export const serverPanel = () =>
	document.querySelector<HTMLElement>("[data-server-panel]");

export const serverCard = (id: string | number) =>
	document.querySelector<HTMLElement>(`[data-server-id="${id}"] > *`);

export function transitionTo(
	navigate: () => void,
	from: HTMLElement | null,
	findTarget: () => HTMLElement | null,
) {
	if (
		running ||
		typeof document.startViewTransition !== "function" ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		navigate();
		return;
	}
	running = true;
	const { dataset } = document.documentElement;
	dataset.pageTransition = "";
	if (from) from.style.viewTransitionName = NAME;
	let target: HTMLElement | null = null;
	const transition = document.startViewTransition(async () => {
		if (from) from.style.viewTransitionName = "";
		await new Promise<void>((resolve) => {
			rendered = resolve;
			setTimeout(resolve, RENDER_TIMEOUT);
			navigate();
		});
		rendered = undefined;
		target = findTarget();
		if (target) target.style.viewTransitionName = NAME;
	});
	// Rejects when the browser skips the animation, e.g. in a hidden tab.
	transition.ready.catch(() => undefined);
	transition.finished
		.catch(() => undefined)
		.finally(() => {
			if (target) target.style.viewTransitionName = "";
			delete dataset.pageTransition;
			running = false;
		});
}
