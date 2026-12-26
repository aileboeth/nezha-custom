import { X } from "lucide-react";
import { type CSSProperties, type ReactNode, useId } from "react";
import {
	CustomModalDialog,
	useDialogClose,
} from "@/features/theme-custom/CustomModalDialog";
import { cn } from "@/lib/utils";

export interface ToolPanelProps {
	open: boolean;
	onClose: () => void;
	/** The dock button the panel grows out of. */
	origin?: DOMRect;
}

function CloseButton() {
	const close = useDialogClose();
	return (
		<button
			type="button"
			aria-label="关闭"
			onClick={close}
			className="flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
		>
			<X className="size-4" />
		</button>
	);
}

/** Shell of the dock tools: beside the dock, or in the middle when they need room. */
export function ToolPanel({
	open,
	onClose,
	origin,
	title,
	wide,
	steady,
	actions,
	children,
}: ToolPanelProps & {
	title: string;
	wide?: boolean;
	/** Keeps its full height, so that changing tabs does not move it. */
	steady?: boolean;
	actions?: ReactNode;
	children: ReactNode;
}) {
	const titleId = useId();
	return (
		<CustomModalDialog
			open={open}
			onClose={onClose}
			origin={origin}
			labelledBy={titleId}
			className={cn(
				"nz-panel",
				wide ? "nz-panel-wide" : "nz-panel-side",
				steady && "nz-panel-steady",
			)}
		>
			<header className="flex flex-none items-center gap-2 px-5 pt-4 pb-2 max-sm:pt-1">
				<h2 id={titleId} className="mr-auto text-sm font-semibold">
					{title}
				</h2>
				{actions}
				<CloseButton />
			</header>
			<div className="nz-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">
				{children}
			</div>
		</CustomModalDialog>
	);
}

/** Tabs whose highlight slides to the chosen one. */
export function Segmented<T extends string>({
	options,
	value,
	onChange,
	label,
	className,
}: {
	options: readonly (readonly [T, string])[];
	value: T;
	onChange: (value: T) => void;
	label: string;
	className?: string;
}) {
	const index = options.findIndex(([key]) => key === value);
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a grid in Safari 15
		<div
			role="group"
			aria-label={label}
			className={cn(
				"relative grid rounded-full bg-muted p-1 text-[13px]",
				className,
			)}
			style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
		>
			<span
				aria-hidden="true"
				className="nz-thumb absolute inset-y-1 left-1 rounded-full bg-card shadow-sm ring-1 ring-foreground/5"
				style={{
					width: `calc((100% - 8px) / ${options.length})`,
					translate: `${index * 100}% 0`,
				}}
			/>
			{options.map(([key, text]) => (
				<button
					key={key}
					type="button"
					aria-pressed={key === value}
					onClick={() => onChange(key)}
					className="relative rounded-full px-3 py-1 whitespace-nowrap text-muted-foreground aria-pressed:font-medium aria-pressed:text-foreground"
				>
					{text}
				</button>
			))}
		</div>
	);
}

/** One hue from strong to faint: the order is the message, not the colour. */
export const rampOpacity = (index: number, count: number) =>
	count < 2 ? 1 : 1 - (index / (count - 1)) * 0.82;

/** What a total is made of, as one line. */
export function ShareBar({
	parts,
	active,
	onActive,
}: {
	parts: { key: string; label: string; value: number }[];
	active?: string;
	onActive: (key: string | undefined) => void;
}) {
	return (
		<div
			aria-hidden="true"
			className="flex h-9 gap-[3px]"
			onPointerLeave={() => onActive(undefined)}
		>
			{parts.map((part, index) => (
				<span
					key={part.key}
					title={part.label}
					onPointerEnter={() => onActive(part.key)}
					onPointerDown={() => onActive(part.key)}
					className="nz-share min-w-[4px] rounded-[7px]"
					style={
						{
							"--i": index,
							"--o": rampOpacity(index, parts.length),
							flexGrow: part.value,
						} as CSSProperties
					}
					data-dim={
						active !== undefined && active !== part.key ? "" : undefined
					}
				/>
			))}
		</div>
	);
}
