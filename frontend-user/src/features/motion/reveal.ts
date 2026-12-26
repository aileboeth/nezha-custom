import { flushSync } from "react-dom";

/**
 * Changes the look of the whole page: the new one opens as a circle from the
 * control that was used, or fades in when there is none.
 */
export function reveal(change: () => void, from?: Element | null) {
	if (
		typeof document.startViewTransition !== "function" ||
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		change();
		return;
	}
	const root = document.documentElement;
	const box = from?.getBoundingClientRect();
	root.dataset.reveal = box ? "circle" : "fade";
	const transition = document.startViewTransition(() => flushSync(change));
	transition.ready
		.then(() => {
			if (!box) return;
			const x = box.left + box.width / 2;
			const y = box.top + box.height / 2;
			const radius = Math.hypot(
				Math.max(x, window.innerWidth - x),
				Math.max(y, window.innerHeight - y),
			);
			root.animate(
				{
					clipPath: [
						`circle(0 at ${x}px ${y}px)`,
						`circle(${radius}px at ${x}px ${y}px)`,
					],
				},
				{
					duration: 560,
					easing: "cubic-bezier(0.4, 0, 0.2, 1)",
					pseudoElement: "::view-transition-new(root)",
				},
			);
		})
		.catch(() => undefined);
	transition.finished
		.catch(() => undefined)
		.finally(() => {
			delete root.dataset.reveal;
		});
}
