import { type CSSProperties, type PointerEvent, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Twelve months as capsules. Sliding across them snaps to the nearest one, so
 * the number above can follow the finger; arrow keys do the same.
 */
export function MonthBars({
	months,
	selected,
	onSelect,
	valueText,
}: {
	months: { key: string; label: string; total: number }[];
	selected: number;
	onSelect: (index: number) => void;
	valueText: string;
}) {
	const track = useRef<HTMLDivElement>(null);
	const max = Math.max(1, ...months.map((month) => month.total));

	const pick = (event: PointerEvent) => {
		const box = track.current?.getBoundingClientRect();
		if (!box) return;
		const position = (event.clientX - box.left) / box.width;
		const index = Math.floor(position * months.length);
		onSelect(Math.min(months.length - 1, Math.max(0, index)));
	};

	return (
		<div
			ref={track}
			role="slider"
			tabIndex={0}
			aria-label="月份"
			aria-valuemin={1}
			aria-valuemax={months.length}
			aria-valuenow={selected + 1}
			aria-valuetext={valueText}
			onPointerDown={(event) => {
				event.currentTarget.setPointerCapture(event.pointerId);
				pick(event);
			}}
			onPointerMove={(event) => {
				if (event.pointerType === "mouse" || event.buttons > 0) pick(event);
			}}
			onKeyDown={(event) => {
				const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
				if (!step) return;
				event.preventDefault();
				onSelect(Math.min(months.length - 1, Math.max(0, selected + step)));
			}}
			className="flex h-44 cursor-ew-resize touch-pan-y rounded-xl outline-none select-none focus-visible:ring-2 focus-visible:ring-foreground/30"
		>
			{months.map((month, index) => (
				<div
					key={month.key}
					className="flex flex-1 flex-col items-center gap-2 px-[3px]"
				>
					<div className="relative w-full max-w-7 flex-1">
						<span
							className="nz-bar absolute inset-x-0 bottom-0 rounded-full"
							data-selected={index === selected ? "" : undefined}
							style={
								{
									"--i": index,
									height: `max(${(month.total / max) * 100}%, 10px)`,
								} as CSSProperties
							}
						/>
					</div>
					<span
						className={cn(
							"text-[11px] tabular-nums text-muted-foreground transition-colors",
							index === selected && "font-semibold text-foreground",
						)}
					>
						{month.label}
					</span>
				</div>
			))}
		</div>
	);
}
