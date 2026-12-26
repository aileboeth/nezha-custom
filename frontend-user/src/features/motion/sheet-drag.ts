import type { PointerEvent as ReactPointerEvent } from "react";

/** How far a release is carried on by its speed, in ms. */
const GLIDE = 180;
const FLICK = 0.9; // px per ms

/** Resistance of a rubber band: the further, the harder. */
export const rubberBand = (distance: number, size: number) =>
	(1 - 1 / ((distance * 0.55) / size + 1)) * size;

/** Where a released sheet goes: closed by distance and speed together. */
export const shouldClose = (offset: number, velocity: number, height: number) =>
	velocity > FLICK || offset + velocity * GLIDE > height * 0.4;

const springEasing = () => {
	const spring = getComputedStyle(document.documentElement)
		.getPropertyValue("--nz-spring-soft")
		.trim();
	return spring && CSS.supports("transition-timing-function", spring)
		? spring
		: "ease-out";
};

/** Pointer handler for the grip of a bottom sheet. */
export function dragSheet(
	event: ReactPointerEvent<HTMLElement>,
	sheet: HTMLDialogElement | null,
) {
	if (!sheet) return;
	const grip = event.currentTarget;
	const height = sheet.offsetHeight;
	const start = event.clientY;
	let last = { y: start, time: event.timeStamp };
	let velocity = 0;
	let offset = 0;
	grip.setPointerCapture(event.pointerId);
	for (const animation of sheet.getAnimations()) animation.finish();

	const move = (next: PointerEvent) => {
		const elapsed = next.timeStamp - last.time;
		if (elapsed > 0)
			velocity = 0.7 * ((next.clientY - last.y) / elapsed) + 0.3 * velocity;
		last = { y: next.clientY, time: next.timeStamp };
		const distance = next.clientY - start;
		offset = distance > 0 ? distance : -rubberBand(-distance, height);
		sheet.style.translate = `0 ${offset}px`;
	};
	const end = (last_: PointerEvent) => {
		grip.removeEventListener("pointermove", move);
		grip.removeEventListener("pointerup", end);
		grip.removeEventListener("pointercancel", end);
		// A finger that rests before it lifts has no speed left.
		if (last_.timeStamp - last.time > 80) velocity = 0;
		sheet.style.translate = "";
		if (last_.type === "pointerup" && shouldClose(offset, velocity, height)) {
			const animation = sheet.animate(
				{ translate: [`0 ${offset}px`, `0 ${height}px`] },
				{
					duration: Math.min(260, (height - offset) / Math.max(velocity, 1.6)),
					easing: "ease-out",
					fill: "forwards",
				},
			);
			animation.onfinish = () => {
				sheet.close();
				animation.cancel();
			};
			return;
		}
		sheet.animate(
			{ translate: [`0 ${offset}px`, "0 0"] },
			{ duration: 520, easing: springEasing() },
		);
	};
	grip.addEventListener("pointermove", move);
	grip.addEventListener("pointerup", end);
	grip.addEventListener("pointercancel", end);
}
