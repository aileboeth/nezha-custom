import { useQuery } from "@tanstack/react-query";
import { memo, useMemo } from "react";
import {
	type LatencyLine,
	summarizeLines,
} from "@/features/latency-matrix/line-summary";
import { useThemeConfig } from "@/features/theme-custom/theme-config";
import { fetchLatencyOverview } from "@/lib/nezha-api";
import { cn } from "@/lib/utils";

type Level = "good" | "fair" | "bad" | "none";

const TEXT: Record<Level, string> = {
	good: "text-emerald-600 dark:text-emerald-400",
	fair: "text-amber-600 dark:text-amber-400",
	bad: "text-rose-600 dark:text-rose-400",
	none: "text-muted-foreground",
};
const FILL: Record<Level, string> = {
	good: "bg-emerald-500",
	fair: "bg-amber-500",
	bad: "bg-rose-500",
	none: "bg-foreground/10",
};

const delayLevel = (ms: number | null): Level =>
	ms === null ? "bad" : ms < 150 ? "good" : ms < 250 ? "fair" : "bad";
const lossLevel = (percent: number): Level =>
	percent < 1 ? "good" : percent < 5 ? "fair" : "bad";

function Line({
	label,
	value,
	level,
	bars,
}: {
	label: string;
	value: string;
	level: Level;
	bars: Level[];
}) {
	return (
		<div>
			<div className="flex items-center gap-1.5 text-xs">
				<span className={cn("size-1.5 shrink-0 rounded-full", FILL[level])} />
				<span className="truncate">{label}</span>
				<span
					className={cn(
						"ml-auto shrink-0 font-medium tabular-nums",
						TEXT[level],
					)}
				>
					{value}
				</span>
			</div>
			<div className="mt-1 flex h-2 gap-[2px]" aria-hidden="true">
				{bars.map((bar, index) => (
					<span key={index} className={cn("flex-1 rounded-[1px]", FILL[bar])} />
				))}
			</div>
		</div>
	);
}

const Column = ({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) => (
	<div className="min-w-0 space-y-2">
		<p className="text-[11px] text-muted-foreground">{title}</p>
		{children}
	</div>
);

/** Latency and packet loss of the last hour. One request serves all cards. */
export const CardLatency = memo(function CardLatency({
	serverId,
}: {
	serverId: number;
}) {
	const { ping_board } = useThemeConfig();
	const { data } = useQuery({
		queryKey: ["latency-overview", "1h"],
		queryFn: ({ signal }) => fetchLatencyOverview("1h", { signal }),
		enabled: ping_board.enabled,
		staleTime: 30_000,
		refetchInterval: 60_000,
		refetchIntervalInBackground: false,
		retry: false,
	});
	const lines = useMemo<LatencyLine[]>(
		() => summarizeLines(data?.data, serverId),
		[data?.data, serverId],
	);
	if (!ping_board.enabled || lines.length === 0) return null;

	return (
		<div
			data-testid="card-latency"
			className="grid grid-cols-2 border-t border-foreground/10 pt-3 [&>*:first-child]:pr-3 [&>*:last-child]:border-l [&>*:last-child]:border-foreground/10 [&>*:last-child]:pl-3"
		>
			<Column title="延迟">
				{lines.map((line) => (
					<Line
						key={line.label}
						label={line.label}
						value={
							line.latest === null ? "超时" : `${Math.round(line.latest)} ms`
						}
						level={delayLevel(line.latest)}
						bars={line.bars.map((bar) =>
							bar ? delayLevel(bar.delay) : "none",
						)}
					/>
				))}
			</Column>
			<Column title="丢包 · 1 小时">
				{lines.map((line) => (
					<Line
						key={line.label}
						label={line.label}
						value={`${(line.loss ?? 0).toFixed(1)}%`}
						level={lossLevel(line.loss ?? 0)}
						bars={line.bars.map((bar) => (bar ? lossLevel(bar.loss) : "none"))}
					/>
				))}
			</Column>
		</div>
	);
});
