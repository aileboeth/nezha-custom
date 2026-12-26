import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { todayISO } from "@/features/subscriptions/items";
import { safeLocalStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type { NezhaServer } from "@/types/nezha-api";
import { type BillingPeriodType, parseServerBilling } from "./server-billing";
import { useThemeConfig } from "./theme-config";

export interface RenewalServerItem {
	id: number;
	name: string;
	remainDays: number;
	year: number;
	month: number; // 0-11
	date: number;
	cycle: BillingPeriodType | "none";
}

export function buildRenewalItems(servers: NezhaServer[]): RenewalServerItem[] {
	const items: RenewalServerItem[] = [];
	const today = new Date();
	today.setHours(0, 0, 0, 0);

	for (const srv of servers) {
		const b = parseServerBilling(srv);
		if (!b || b.isNeverExpire || b.isOneTime || b.remainingDays === null) {
			continue;
		}
		const exp = new Date(today.getTime() + b.remainingDays * 86_400_000);
		items.push({
			id: srv.id,
			name: srv.name,
			remainDays: b.remainingDays,
			year: exp.getFullYear(),
			month: exp.getMonth(),
			date: exp.getDate(),
			cycle: b.period,
		});
	}
	return items;
}

const MUTED_KEY = "nz-expiry-muted";
const VISIBLE_MS = 8500;
const LEAVE_MS = 220;

/** The reminders are off for the rest of the calendar month, in this browser. */
export const areAlertsMuted = () =>
	safeLocalStorage.getItem(MUTED_KEY) === todayISO().slice(0, 7);

const dueText = (days: number) =>
	days < 0 ? "已过期" : days === 0 ? "今天到期" : `${days} 天后`;

export function ExpiryAlertToasts({
	servers,
	onAllDismissed,
}: {
	servers: NezhaServer[];
	onAllDismissed?: () => void;
}) {
	const { renewal_calendar } = useThemeConfig();
	const [held, setHeld] = useState(false);
	const [leaving, setLeaving] = useState(false);

	const billingSig = servers
		.map((s) => `${s.id}:${s.name}:${s.public_note ?? ""}`)
		.join("|");

	// biome-ignore lint/correctness/useExhaustiveDependencies: keyed by billingSig so 1s WS ticks skip re-parsing
	const urgent = useMemo(() => {
		if (!renewal_calendar.enable_expiry_alerts || !billingSig) return [];
		return buildRenewalItems(servers)
			.filter((s) => s.remainDays <= renewal_calendar.urgent_days)
			.sort((a, b) => a.remainDays - b.remainDays);
	}, [
		billingSig,
		renewal_calendar.enable_expiry_alerts,
		renewal_calendar.urgent_days,
	]);
	const isShown = urgent.length > 0;

	// Goes by itself, but not from under the pointer that wants to press something.
	useEffect(() => {
		if (!isShown || held || leaving) return;
		const timer = setTimeout(() => setLeaving(true), VISIBLE_MS);
		return () => clearTimeout(timer);
	}, [isShown, held, leaving]);

	useEffect(() => {
		if (!leaving) return;
		const timer = setTimeout(() => onAllDismissed?.(), LEAVE_MS);
		return () => clearTimeout(timer);
	}, [leaving, onAllDismissed]);

	if (!isShown) return null;

	const listed = urgent.slice(0, Math.max(1, renewal_calendar.max_alert_count));
	return (
		<div
			role="status"
			aria-live="polite"
			data-leaving={leaving ? "" : undefined}
			onPointerEnter={() => setHeld(true)}
			onPointerLeave={() => setHeld(false)}
			onFocus={() => setHeld(true)}
			onBlur={() => setHeld(false)}
			className="nz-toast fixed right-5 bottom-5 z-50 w-[300px] rounded-2xl border border-border/60 bg-card p-4 shadow-2xl max-sm:inset-x-3 max-sm:bottom-20 max-sm:w-auto"
		>
			<div className="flex items-center justify-between">
				<p className="text-sm font-semibold">快到期了</p>
				<button
					type="button"
					aria-label="关闭到期提醒"
					onClick={() => setLeaving(true)}
					className="-mr-1 flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
				>
					<X className="size-4" />
				</button>
			</div>
			<ul className="mt-2 space-y-1.5 text-[13px]">
				{listed.map((item) => (
					<li key={item.id} className="flex items-baseline gap-2">
						<span className="min-w-0 flex-1 truncate">{item.name}</span>
						<span className="text-xs tabular-nums text-muted-foreground">
							{item.month + 1}.{item.date}
						</span>
						<span
							className={cn(
								"w-14 text-right text-xs font-medium tabular-nums",
								item.remainDays <= 0
									? "text-red-600 dark:text-red-400"
									: "text-amber-700 dark:text-amber-400",
							)}
						>
							{dueText(item.remainDays)}
						</span>
					</li>
				))}
				{urgent.length > listed.length && (
					<li className="text-xs text-muted-foreground">
						还有 {urgent.length - listed.length} 项
					</li>
				)}
			</ul>
			<button
				type="button"
				onClick={() => {
					safeLocalStorage.setItem(MUTED_KEY, todayISO().slice(0, 7));
					setLeaving(true);
				}}
				className="mt-3 h-8 w-full rounded-full bg-muted text-xs font-medium"
			>
				本月不再提醒
			</button>
		</div>
	);
}
