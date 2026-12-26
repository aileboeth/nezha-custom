const MAX_DEGREES = 2.6;

/**
 * Ref for a list of .nz-tilt cards: the one under the mouse leans towards it and
 * catches some light. One listener serves the list, and nothing re-renders.
 * Touch is left alone, there the same gesture scrolls the page.
 */
export function cardTilt(list: HTMLElement | null) {
	if (
		!list ||
		!window.matchMedia?.(
			"(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
		).matches
	)
		return;
	let card: HTMLElement | null = null;
	let frame = 0;

	const release = () => {
		cancelAnimationFrame(frame);
		if (card) delete card.dataset.tilting;
		card = null;
	};
	const move = (event: PointerEvent) => {
		const next =
			event.target instanceof Element
				? event.target.closest<HTMLElement>(".nz-tilt")
				: null;
		if (next !== card) release();
		card = next;
		if (!card) return;
		const { clientX, clientY } = event;
		const current = card;
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			// The center does not move while the card leans, its edges do.
			const box = current.getBoundingClientRect();
			const x = clientX - (box.left + box.width / 2);
			const y = clientY - (box.top + box.height / 2);
			const { offsetWidth: width, offsetHeight: height, style } = current;
			style.setProperty("--ry", `${(x / width) * 2 * MAX_DEGREES}deg`);
			style.setProperty("--rx", `${(-y / height) * 2 * MAX_DEGREES}deg`);
			style.setProperty("--mx", `${x + width / 2}px`);
			style.setProperty("--my", `${y + height / 2}px`);
			current.dataset.tilting = "";
		});
	};
	list.addEventListener("pointermove", move);
	list.addEventListener("pointerleave", release);
	return () => {
		release();
		list.removeEventListener("pointermove", move);
		list.removeEventListener("pointerleave", release);
	};
}
