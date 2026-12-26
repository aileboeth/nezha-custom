import { useLayoutEffect, useRef } from "react";

const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Ref for the element whose content depends on `value`: when that changes, the
 * new content slides in. With `order` it comes from the side the choice went to.
 * `cascade` lets the parts matching a selector follow one after another.
 */
export function useSwap<T>(
	value: T,
	{ order, cascade }: { order?: readonly T[]; cascade?: string } = {},
) {
	const ref = useRef<HTMLDivElement>(null);
	const previous = useRef(value);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only a new value starts it
	useLayoutEffect(() => {
		const element = ref.current;
		const before = previous.current;
		previous.current = value;
		if (
			before === value ||
			typeof element?.animate !== "function" ||
			window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
		)
			return;
		const direction = order
			? Math.sign(order.indexOf(value) - order.indexOf(before))
			: 0;
		element.animate(
			{
				opacity: [0, 1],
				translate: [`${direction * 36}px ${direction ? 0 : 12}px`, "0 0"],
			},
			{ duration: 420, easing: EASING },
		);
		if (!cascade) return;
		element.querySelectorAll(cascade).forEach((part, index) => {
			part.animate(
				{
					opacity: [0, 1],
					translate: [`${direction * 28}px 14px`, "0 0"],
					scale: [0.97, 1],
				},
				{
					duration: 520,
					delay: Math.min(index, 12) * 38,
					easing: EASING,
					fill: "backwards",
				},
			);
		});
	}, [value]);
	return ref;
}
