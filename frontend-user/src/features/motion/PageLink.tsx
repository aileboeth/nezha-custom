import type { MouseEvent } from "react";
import { Link, type LinkProps, useNavigate } from "react-router-dom";
import { transitionTo } from "./page-transition";

/** A Link that changes the page with a transition. */
export function PageLink({ to, onClick, ...props }: LinkProps) {
	const navigate = useNavigate();
	return (
		<Link
			{...props}
			to={to}
			onClick={(event: MouseEvent<HTMLAnchorElement>) => {
				onClick?.(event);
				// New tab, new window, download: the browser's business.
				if (
					event.defaultPrevented ||
					event.button !== 0 ||
					event.metaKey ||
					event.ctrlKey ||
					event.shiftKey ||
					event.altKey
				)
					return;
				event.preventDefault();
				transitionTo(
					() => navigate(to),
					null,
					() => null,
				);
			}}
		/>
	);
}
