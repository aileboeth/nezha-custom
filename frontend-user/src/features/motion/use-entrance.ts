import { useEffect, useState } from "react";
import { isPageTransition } from "./page-transition";

const LENGTH = 1800;
let played = false;

/**
 * True while the home page makes its first entrance. It ends for good: cards
 * that are only re-sorted would otherwise play their animation again.
 */
export function useEntrance(ready: boolean) {
	const [entering, setEntering] = useState(
		() => !played && !isPageTransition(),
	);
	useEffect(() => {
		if (!ready || !entering) return;
		played = true;
		const timer = setTimeout(() => setEntering(false), LENGTH);
		return () => clearTimeout(timer);
	}, [ready, entering]);
	return entering;
}
