import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { type CSSProperties, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import NumericText from "@/components/NumericText";
import ServerFlag from "@/components/ServerFlag";
import { fetchService } from "@/lib/nezha-api";
import { cn } from "@/lib/utils";
import type { NezhaServer } from "@/types/nezha-api";
import { ShareBar, ToolPanel, type ToolPanelProps } from "./ToolPanel";
import {
	analyzeTraffic,
	type ServerTraffic,
	sortTraffic,
	TRAFFIC_SORTS,
	type TrafficSort,
} from "./traffic";

const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

function bytes(value: number): string {
	let size = Math.max(0, value);
	let unit = 0;
	while (size >= 1000 && unit < UNITS.length - 1) {
		size /= 1024;
		unit += 1;
	}
	return `${size.toFixed(unit === 0 || size >= 100 ? 0 : size >= 10 ? 1 : 2)} ${UNITS[unit]}`;
}

const percent = (part: number, whole: number) => {
	const value = whole > 0 ? (part / whole) * 100 : 0;
	return `${value.toFixed(value < 10 ? 2 : 0)}%`;
};

const Detail = ({ label, value }: { label: string; value: string }) => (
	<div className="min-w-0">
		<dt className="text-xs text-muted-foreground">{label}</dt>
		<dd className="truncate text-[13px] font-medium tabular-nums">{value}</dd>
	</div>
);

function Details({ server }: { server: ServerTraffic }) {
	const { total, used, daysLeft } = server;
	return (
		<dl className="grid grid-cols-3 gap-3">
			{total > 0 && <Detail label="还剩" value={bytes(total - used)} />}
			{total > 0 && daysLeft > 0 && (
				<Detail
					label="每天可用"
					value={bytes(Math.max(0, total - used) / daysLeft)}
				/>
			)}
			<Detail label="现在每天" value={bytes(server.perDay)} />
			<Detail label="预计到重置" value={bytes(server.expected)} />
			<Detail label="开机以来" value={bytes(server.lifetime)} />
		</dl>
	);
}

/** Used so far, and in a lighter tone where the current pace leads. */
function Track({ server }: { server: ServerTraffic }) {
	const at = (value: number) =>
		`${Math.min(100, (value / server.total) * 100)}%`;
	return (
		<div
			className="relative h-2 overflow-hidden rounded-full bg-muted"
			data-risky={server.risky ? "" : undefined}
		>
			<span
				className="nz-track-expected absolute inset-y-0 left-0 rounded-full"
				style={{ width: `max(${at(server.expected)}, 10px)` }}
			/>
			<span
				className="nz-track-used absolute inset-y-0 left-0 rounded-full"
				style={{ width: `max(${at(server.used)}, 6px)` }}
			/>
		</div>
	);
}

function Row({
	server,
	index,
	open,
	dim,
	onToggle,
	onActive,
}: {
	server: ServerTraffic;
	index: number;
	open: boolean;
	dim: boolean;
	onToggle: () => void;
	onActive: (on: boolean) => void;
}) {
	return (
		<li
			style={{ "--i": index } as CSSProperties}
			className={cn("nz-cascade transition-opacity", dim && "opacity-45")}
			onPointerEnter={() => onActive(true)}
			onPointerLeave={() => onActive(false)}
		>
			<button
				type="button"
				aria-expanded={open}
				onClick={onToggle}
				className="block w-full rounded-2xl bg-muted/60 p-3.5 text-left"
			>
				<span className="flex items-center gap-2">
					<ServerFlag country_code={server.country} className="text-sm" />
					<span className="min-w-0 truncate text-sm font-medium">
						{server.name}
					</span>
					<span className="ml-auto shrink-0 text-sm font-semibold tabular-nums">
						{bytes(server.used)}
						{server.total > 0 && (
							<span className="font-normal text-muted-foreground">
								{" "}
								/ {bytes(server.total)}
							</span>
						)}
					</span>
					<ChevronDown
						aria-hidden="true"
						className={cn(
							"size-3.5 shrink-0 text-muted-foreground transition-transform duration-300",
							open && "rotate-180",
						)}
					/>
				</span>
				{server.total > 0 && (
					<span className="mt-2.5 block">
						<Track server={server} />
					</span>
				)}
				<span className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground">
					<span
						className={cn(
							server.risky && "font-medium text-red-600 dark:text-red-400",
						)}
					>
						{server.total === 0
							? "不限量"
							: server.risky
								? "照这个速度会超额"
								: `用了 ${percent(server.used, server.total)}`}
					</span>
					{server.daysLeft > 0 && <span>{server.daysLeft} 天后重置</span>}
				</span>
				<span className="nz-fold grid" data-open={open ? "" : undefined}>
					<span className="block min-h-0 overflow-hidden">
						<span className="mt-3 block border-t border-border pt-3">
							<Details server={server} />
						</span>
					</span>
				</span>
			</button>
		</li>
	);
}

function Gauge({ server }: { server: ServerTraffic }) {
	const share = server.total > 0 ? Math.min(1, server.used / server.total) : 1;
	return (
		<div className="relative mx-auto my-6 size-52">
			<svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
				<circle
					cx="60"
					cy="60"
					r="52"
					fill="none"
					strokeWidth="9"
					className="stroke-muted"
				/>
				<circle
					cx="60"
					cy="60"
					r="52"
					fill="none"
					strokeWidth="9"
					strokeLinecap="round"
					pathLength="100"
					strokeDasharray={`${Math.max(0.5, share * 100)} 200`}
					className="nz-gauge"
					data-risky={server.risky ? "" : undefined}
				/>
			</svg>
			<div className="absolute inset-0 flex flex-col items-center justify-center">
				<NumericText
					value={bytes(server.used)}
					className="text-2xl font-semibold tracking-tight"
				/>
				<span className="text-xs text-muted-foreground">
					{server.total > 0 ? `共 ${bytes(server.total)}` : "不限量"}
				</span>
			</div>
		</div>
	);
}

export function TrafficPanel({
	servers,
	...panel
}: ToolPanelProps & { servers: NezhaServer[] }) {
	const { pathname } = useLocation();
	const [sort, setSort] = useState<TrafficSort>("used");
	const [active, setActive] = useState<string>();
	const [opened, setOpened] = useState<number>();
	const { data } = useQuery({
		queryKey: ["service"],
		queryFn: () => fetchService(),
		retry: false,
	});
	const stats = data?.data?.cycle_transfer_stats;
	const all = useMemo(() => analyzeTraffic(servers, stats), [servers, stats]);

	const pageId = Number(/\/server\/(\d+)/.exec(pathname)?.[1]);
	const single = all.find((server) => server.id === pageId);
	if (single) {
		return (
			<ToolPanel {...panel} title={`${single.name} 的流量`}>
				<Gauge server={single} />
				<p className="mb-6 text-center text-sm">
					{single.total === 0
						? "这台不限量，放心用"
						: single.risky
							? "照现在的速度，重置前会超额"
							: `照现在的速度，重置时还剩 ${bytes(single.total - single.expected)}`}
					{single.daysLeft > 0 && (
						<span className="text-muted-foreground">
							{" "}
							· {single.daysLeft} 天后重置
						</span>
					)}
				</p>
				<Details server={single} />
			</ToolPanel>
		);
	}

	const sorted = sortTraffic(all, sort);
	const groups = [
		{ title: "有额度", rows: sorted.filter((server) => server.total > 0) },
		{ title: "不限量", rows: sorted.filter((server) => server.total === 0) },
	].filter((group) => group.rows.length > 0);
	const used = all.reduce((sum, server) => sum + server.used, 0);
	const quota = all.reduce((sum, server) => sum + server.total, 0);
	const quotaUsed = all.reduce(
		(sum, server) => sum + (server.total > 0 ? server.used : 0),
		0,
	);
	const risky = all.filter((server) => server.risky).length;
	const chosen = all.find((server) => String(server.id) === active);

	return (
		<ToolPanel
			{...panel}
			title="流量"
			actions={
				all.length > 0 && (
					<select
						aria-label="排序方式"
						value={sort}
						onChange={(event) => setSort(event.target.value as TrafficSort)}
						className="h-8 rounded-full bg-muted px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
					>
						{Object.entries(TRAFFIC_SORTS).map(([key, label]) => (
							<option key={key} value={key}>
								{label}
							</option>
						))}
					</select>
				)
			}
		>
			{all.length === 0 ? (
				<p className="py-20 text-center text-sm text-muted-foreground">
					还没有流量统计，在后台给服务器填上流量套餐就会出现
				</p>
			) : (
				<>
					<div className="pt-3 pb-4">
						<p className="truncate text-[13px] text-muted-foreground">
							{chosen ? chosen.name : "本期一共用了"}
						</p>
						<NumericText
							value={bytes(chosen ? chosen.used : used)}
							className="text-[40px] font-semibold tracking-tight"
						/>
						<p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
							<span
								className={cn(
									"size-1.5 rounded-full",
									risky > 0 ? "bg-red-500" : "bg-emerald-500",
								)}
							/>
							{risky > 0 ? `${risky} 台可能超额` : "都在额度内"}
							{quota > 0 &&
								` · ${bytes(quota)} 额度用了 ${percent(quotaUsed, quota)}`}
						</p>
					</div>
					<ShareBar
						parts={sortTraffic(all, "used")
							.filter((server) => server.used > 0)
							.map((server) => ({
								key: String(server.id),
								label: server.name,
								value: server.used,
							}))}
						active={active}
						onActive={setActive}
					/>
					{groups.map((group, section) => (
						<section key={group.title} className="mt-6">
							<h3 className="mb-2 text-xs text-muted-foreground">
								{group.title} · {group.rows.length} 台
							</h3>
							<ul className="space-y-2">
								{group.rows.map((server, index) => (
									<Row
										key={server.id}
										server={server}
										index={index + section * 3}
										open={opened === server.id}
										dim={active !== undefined && active !== String(server.id)}
										onToggle={() =>
											setOpened(opened === server.id ? undefined : server.id)
										}
										onActive={(on) =>
											setActive(on ? String(server.id) : undefined)
										}
									/>
								))}
							</ul>
						</section>
					))}
				</>
			)}
		</ToolPanel>
	);
}
