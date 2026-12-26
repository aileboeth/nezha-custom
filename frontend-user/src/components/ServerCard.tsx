import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { CardLatency } from "@/components/CardLatency";
import ServerFlag from "@/components/ServerFlag";
import {
	extractCycleTrafficMap,
	parseServerBilling,
} from "@/features/theme-custom/server-billing";
import { useThemeConfig } from "@/features/theme-custom/theme-config";
import { saveMainPageScrollPosition } from "@/lib/navigation";
import { fetchService } from "@/lib/nezha-api";
import { preloadServerDetail } from "@/lib/server-detail-preload";
import { cn, formatNezhaInfo } from "@/lib/utils";
import type { NezhaServer } from "@/types/nezha-api";
import { Card } from "./ui/card";

const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

/** Three significant digits: 1.26 KB, 44.7 GB, 442 MB. */
function shortBytes(bytes: number): string {
	let size = Math.max(0, bytes || 0);
	let unit = 0;
	while (size >= 1000 && unit < UNITS.length - 1) {
		size /= 1024;
		unit += 1;
	}
	const digits = unit === 0 || size >= 100 ? 0 : size >= 10 ? 1 : 2;
	return `${size.toFixed(digits)} ${UNITS[unit]}`;
}

/** "10TB/月" -> bytes; 0 when the plan names no amount. */
function planQuota(volume: string): number {
	const match = /([\d.]+)\s*([GT])i?B?/i.exec(volume);
	if (!match) return 0;
	return Number(match[1]) * 1024 ** (match[2].toUpperCase() === "T" ? 4 : 3);
}

function shortDuration(seconds: number): string {
	if (seconds >= 86_400) return `${Math.floor(seconds / 86_400)} 天`;
	if (seconds >= 3600) return `${Math.floor(seconds / 3600)} 小时`;
	return `${Math.max(1, Math.floor(seconds / 60))} 分钟`;
}

const Chip = ({
	children,
	className,
}: {
	children: React.ReactNode;
	className?: string;
}) => (
	<span
		className={cn(
			"rounded-full bg-foreground/6 px-2 py-0.5 text-[11px] whitespace-nowrap text-muted-foreground ring-1 ring-foreground/8",
			className,
		)}
	>
		{children}
	</span>
);

function Metric({
	label,
	percent,
	value,
	detail,
}: {
	label: string;
	percent: number | null;
	value: string;
	detail: string;
}) {
	return (
		<div className="min-w-0">
			<div className="flex items-baseline justify-between gap-2 text-xs">
				<span className="text-muted-foreground">{label}</span>
				<span className="font-semibold tabular-nums">{value}</span>
			</div>
			<div className="mt-1.5 h-1 overflow-hidden rounded-full bg-foreground/10">
				{percent !== null && (
					<div
						className={cn(
							"h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
							percent >= 90
								? "bg-rose-500"
								: percent >= 70
									? "bg-amber-500"
									: "bg-emerald-500",
						)}
						style={{ width: `${Math.min(100, Math.max(1, percent))}%` }}
					/>
				)}
			</div>
			<p className="mt-1.5 truncate text-[11px] tabular-nums text-muted-foreground">
				{detail}
			</p>
		</div>
	);
}

function useCycleTraffic(serverId: number) {
	const { data } = useQuery({
		queryKey: ["service"],
		queryFn: () => fetchService(),
		staleTime: 25_000,
		retry: false,
	});
	const stats = data?.data?.cycle_transfer_stats;
	return useMemo(
		() => extractCycleTrafficMap(stats).get(serverId),
		[stats, serverId],
	);
}

function ServerCard({
	now,
	serverInfo,
}: {
	now: number;
	serverInfo: NezhaServer;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { remaining_value } = useThemeConfig();
	const traffic = useCycleTraffic(serverInfo.id);
	const info = formatNezhaInfo(now, serverInfo);
	const { online, cpu, mem, stg } = info;
	const { state, host } = serverInfo;
	const href = `/server/${serverInfo.id}`;

	const billing = useMemo(
		() =>
			parseServerBilling(
				{
					id: serverInfo.id,
					name: serverInfo.name,
					country_code: serverInfo.country_code,
					public_note: serverInfo.public_note,
				} as NezhaServer,
				remaining_value.default_currency || "$",
			),
		[
			serverInfo.id,
			serverInfo.name,
			serverInfo.country_code,
			serverInfo.public_note,
			remaining_value.default_currency,
		],
	);

	const lastActive = info.last_active_time_string
		? Date.parse(serverInfo.last_active)
		: 0;
	const days = billing?.remainingDays ?? null;
	const plan = billing?.trafficVol ?? "";
	const quota =
		traffic && traffic.max > 0 ? traffic.max : traffic ? planQuota(plan) : 0;
	const used =
		traffic?.transfer ?? info.net_in_transfer + info.net_out_transfer;
	const usedPercent = quota ? (used / quota) * 100 : null;
	const reset = traffic ? new Date(traffic.to) : null;

	return (
		<Card
			onClick={() => {
				saveMainPageScrollPosition();
				navigate(href);
			}}
			onPointerEnter={preloadServerDetail}
			onPointerDown={preloadServerDetail}
			onFocus={preloadServerDetail}
			className="flex h-full cursor-pointer flex-col gap-3.5 p-4 transition-shadow hover:ring-foreground/25"
		>
			<div>
				<div className="flex items-center gap-2">
					<span
						className={cn(
							"size-2 shrink-0 rounded-full",
							online ? "bg-emerald-500" : "bg-rose-500",
						)}
					/>
					<Link
						to={href}
						title={serverInfo.name}
						onClick={(event) => {
							event.stopPropagation();
							saveMainPageScrollPosition();
						}}
						className="min-w-0 truncate text-[15px] font-semibold"
					>
						{serverInfo.name}
					</Link>
					<ServerFlag
						country_code={serverInfo.country_code}
						className="ml-auto shrink-0 text-sm"
					/>
				</div>
				<div className="mt-2.5 flex flex-wrap items-center gap-1.5">
					{online ? (
						<Chip>在线 {shortDuration(info.uptime)}</Chip>
					) : (
						<Chip className="bg-rose-500/12 text-rose-700 ring-rose-500/25 dark:text-rose-300">
							{lastActive
								? `离线 ${shortDuration((now - lastActive) / 1000)}`
								: "从未上线"}
						</Chip>
					)}
					{billing && !billing.isFree && (
						<Chip>
							{billing.currencySymbol}
							{billing.price} / {billing.cycleLabel}
						</Chip>
					)}
					{billing?.bandwidth && <Chip>{billing.bandwidth}</Chip>}
					{(billing?.routing || billing?.merchant) && (
						<Chip className="ml-auto">
							{billing.routing || billing.merchant}
						</Chip>
					)}
				</div>
			</div>

			<div
				className={cn(
					"grid grid-cols-2 gap-x-4 gap-y-3",
					!online && "opacity-45",
				)}
			>
				<Metric
					label="CPU"
					percent={cpu}
					value={`${cpu.toFixed(1)}%`}
					detail={`负载 ${[state.load_1, state.load_5, state.load_15]
						.map((load) => (load || 0).toFixed(2))
						.join(" · ")}`}
				/>
				<Metric
					label={t("serverCard.mem")}
					percent={mem}
					value={`${mem.toFixed(1)}%`}
					detail={`${shortBytes(state.mem_used)} / ${shortBytes(host.mem_total)}`}
				/>
				<Metric
					label={t("serverCard.stg")}
					percent={stg}
					value={`${stg.toFixed(1)}%`}
					detail={`${shortBytes(state.disk_used)} / ${shortBytes(host.disk_total)}`}
				/>
				<Metric
					label={traffic ? "本期流量" : "总流量"}
					percent={usedPercent}
					value={
						usedPercent === null
							? shortBytes(used)
							: `${usedPercent.toFixed(1)}%`
					}
					detail={[
						quota
							? `${shortBytes(used)} / ${shortBytes(quota)}`
							: /不限|unlimited/i.test(plan)
								? "不限量"
								: "",
						reset && !Number.isNaN(reset.getTime())
							? `${reset.getMonth() + 1}.${reset.getDate()} 重置`
							: "",
					]
						.filter(Boolean)
						.join(" · ")}
				/>
			</div>

			<div className="flex items-center gap-3 text-xs tabular-nums">
				{online && (
					<>
						<span
							title={t("serverCard.upload")}
							className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400"
						>
							<ArrowUp className="size-3" aria-hidden="true" />
							{shortBytes(state.net_out_speed)}/s
						</span>
						<span
							title={t("serverCard.download")}
							className="flex items-center gap-1"
						>
							<ArrowDown className="size-3" aria-hidden="true" />
							{shortBytes(state.net_in_speed)}/s
						</span>
					</>
				)}
				{billing && (days !== null || billing.isNeverExpire) && (
					<span
						className={cn(
							"ml-auto truncate text-[11px] text-muted-foreground",
							days !== null &&
								(days < 0 || (days <= 7 && !billing.autoRenewal)) &&
								"font-medium text-rose-600 dark:text-rose-400",
						)}
					>
						{days === null
							? "长期有效"
							: `${days < 0 ? `过期 ${-days}` : `剩 ${days}`} 天 / ${billing.expiryDateStr.slice(2).replace(/-/g, ".")}`}
					</span>
				)}
			</div>

			<CardLatency serverId={serverInfo.id} />
		</Card>
	);
}

export default memo(ServerCard);
