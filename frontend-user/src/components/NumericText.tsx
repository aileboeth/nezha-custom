import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

type NumericTextProps = Omit<ComponentPropsWithoutRef<"span">, "children"> & {
	value: number | string;
};

const REEL = "0\n1\n2\n3\n4\n5\n6\n7\n8\n9";

/** A text whose digits roll to their next value, like an odometer. */
export default function NumericText({
	value,
	className,
	...spanProps
}: NumericTextProps) {
	const text = String(value);
	return (
		<span {...spanProps} className={cn("nz-number", className)}>
			<span className="sr-only">{text}</span>
			{Array.from(text, (char, index) => {
				// Counted from the end, so a new leading digit does not shift the rest.
				const key = text.length - index;
				return /\d/.test(char) ? (
					<span key={key} aria-hidden="true" className="nz-digit">
						{/* Gives the slot the width of this digit: a 1 is narrower than an 8. */}
						<span className="invisible">{char}</span>
						<span
							className="nz-reel"
							style={{ transform: `translateY(${Number(char) * -10}%)` }}
						>
							{REEL}
						</span>
					</span>
				) : (
					<span key={key} aria-hidden="true">
						{char}
					</span>
				);
			})}
		</span>
	);
}
