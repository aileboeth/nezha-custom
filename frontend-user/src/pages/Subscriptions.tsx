import { Check, ExternalLink, Pencil, Plus, Repeat2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ServerFlag from "@/components/ServerFlag";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import {
	type Subscription,
	type SubscriptionInput,
	useSubscriptionActions,
	useSubscriptions,
} from "@/features/subscriptions/api";
import { BRANDS, BrandIcon } from "@/features/subscriptions/brands";
import {
	addDays,
	buildPayItems,
	type Charge,
	CYCLE_LABELS,
	chargesWithin,
	cycleProgress,
	formatMoney,
	type PayItem,
	relativeDay,
	summarize,
	todayISO,
} from "@/features/subscriptions/items";
import {
	emptySubscription,
	SubscriptionDialog,
} from "@/features/subscriptions/SubscriptionDialog";
import {
	CURRENCY_CODES,
	currencyLabel,
} from "@/features/theme-custom/currencies";
import {
	CURRENCY_SYMBOLS,
	type CurrencyCode,
	DEFAULT_EXCHANGE_RATES,
	fetchExchangeRates,
} from "@/features/theme-custom/server-billing";
import { useThemeConfig } from "@/features/theme-custom/theme-config";
import { useWebSocketContext } from "@/hooks/use-websocket-context";
import { safeLocalStorage } from "@/lib/storage";
import { cn } from "@/lib/utils";

const HORIZON = 30;
/** The paid button appears a week before the due day, together with the first reminder mail. */
const RENEW_WINDOW = 8;
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const SCOPES = [
	{ key: "all", label: "全部" },
	{ key: "subscription", label: "订阅" },
	{ key: "server", label: "服务器" },
] as const;
type Scope = (typeof SCOPES)[number]["key"];

const urgency = (item: PayItem) =>
	item.paused
		? "text-muted-foreground"
		: item.remainDays < 0 || (item.remainDays <= 3 && !item.autoRenewal)
			? "text-red-600 dark:text-red-400"
			: item.remainDays <= 7
				? "text-amber-600 dark:text-amber-400"
				: "text-muted-foreground";

const shortDate = (iso: string) => {
	const [, m, d] = iso.split("-").map(Number);
	return `${m}月${d}日`;
};

function ItemIcon({ item, small }: { item: PayItem; small?: boolean }) {
	return (
		<span
			className={cn(
				"flex shrink-0 items-center justify-center bg-card ring-1 ring-border",
				small ? "size-7 rounded-lg" : "size-10 rounded-xl",
			)}
		>
			{item.kind === "server" ? (
				<ServerFlag
					country_code={item.country}
					className={small ? "text-sm" : "text-lg"}
				/>
			) : (
				<BrandIcon icon={item.icon} className={small ? "size-4" : "size-5"} />
			)}
		</span>
	);
}

function Stat({
	label,
	value,
	note,
}: {
	label: string;
	value: React.ReactNode;
	note?: string;
}) {
	return (
		<div className="min-w-0 px-6 py-4">
			<p className="text-sm text-muted-foreground">{label}</p>
			<p className="mt-1 truncate text-xl font-semibold tabular-nums">
				{value}
			</p>
			{note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
		</div>
	);
}

/** Every payment of the next 30 days on one line: gaps and clusters are visible at a glance. */
function Timeline({
	charges,
	today,
	money,
	onPick,
}: {
	charges: Charge[];
	today: string;
	money: (item: PayItem) => string;
	onPick: (item: PayItem) => void;
}) {
	const byDay = new Map<number, Charge[]>();
	for (const charge of charges) {
		byDay.set(charge.day, [...(byDay.get(charge.day) ?? []), charge]);
	}
	return (
		// relative: keeps the absolutely positioned sr-only labels inside the scroller
		<div className="scrollbar-hidden relative overflow-x-auto px-4 pb-4">
			<ol
				className="grid min-w-[840px] items-end"
				style={{
					gridTemplateColumns: `repeat(${HORIZON + 1}, minmax(0, 1fr))`,
				}}
			>
				{Array.from({ length: HORIZON + 1 }, (_, day) => {
					const iso = addDays(today, day);
					const [, month, date] = iso.split("-").map(Number);
					const weekday = new Date(`${iso}T12:00:00`).getDay();
					const due = byDay.get(day) ?? [];
					const shown = due.length > 3 ? due.slice(0, 2) : due;
					return (
						<li key={iso} className="flex flex-col items-center">
							<div className="flex min-h-[100px] flex-col items-center justify-end gap-1 pb-2">
								{due.length > shown.length && (
									<span className="text-[11px] text-muted-foreground">
										+{due.length - shown.length}
									</span>
								)}
								{shown.map(({ item }) => (
									<Tooltip key={item.key}>
										<TooltipTrigger asChild>
											<button
												type="button"
												aria-label={`${item.name}，${relativeDay(item.remainDays)}，${money(item)}`}
												onClick={() => onPick(item)}
												className="rounded-lg transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-foreground"
											>
												<ItemIcon item={item} small />
											</button>
										</TooltipTrigger>
										<TooltipContent className="text-xs">
											<div className="font-medium">{item.name}</div>
											<div className="tabular-nums text-muted-foreground">
												{shortDate(iso)} · {money(item)}
											</div>
										</TooltipContent>
									</Tooltip>
								))}
							</div>
							<div
								className={cn(
									"h-1 w-full",
									day === 0 && "rounded-l-full",
									day === HORIZON && "rounded-r-full",
									due.length > 0 ? "bg-foreground" : "bg-muted",
								)}
							/>
							<span
								className={cn(
									"mt-2 flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-xs tabular-nums",
									day === 0
										? "bg-foreground font-medium text-background"
										: due.length > 0
											? "font-medium"
											: "text-muted-foreground/70",
								)}
							>
								{date}
							</span>
							<span className="mt-0.5 h-4 text-[10px] whitespace-nowrap text-muted-foreground/70">
								{day === 0
									? "今天"
									: date === 1
										? `${month}月`
										: weekday === 1
											? "周一"
											: ""}
							</span>
							<span className="sr-only">周{WEEKDAYS[weekday]}</span>
						</li>
					);
				})}
			</ol>
		</div>
	);
}

function Row({
	item,
	url,
	money,
	onEdit,
	onRenew,
	renewing,
}: {
	item: PayItem;
	url?: string;
	money: (item: PayItem) => string;
	onEdit?: () => void;
	onRenew?: () => void;
	renewing: boolean;
}) {
	const progress = cycleProgress(item);
	const canRenew =
		onRenew &&
		!item.paused &&
		item.remainDays < (item.autoRenewal ? 0 : RENEW_WINDOW);
	const name = (
		<>
			<span className="truncate font-medium">{item.name}</span>
			{item.autoRenewal && !item.paused && (
				<Repeat2
					aria-label="自动续费"
					className="size-3.5 shrink-0 text-muted-foreground/70"
				/>
			)}
		</>
	);
	return (
		<li
			id={item.key}
			className={cn(
				"group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-3 transition-colors hover:bg-muted/50 md:grid-cols-[auto_minmax(0,1fr)_150px_110px_104px]",
				item.paused && "opacity-55",
			)}
		>
			<ItemIcon item={item} />
			<div className="min-w-0">
				{onEdit ? (
					<button
						type="button"
						onClick={onEdit}
						className="flex max-w-full items-center gap-1.5 text-left text-sm hover:underline hover:underline-offset-4"
					>
						{name}
					</button>
				) : (
					<Link
						to={`/server/${item.id}`}
						className="flex max-w-full items-center gap-1.5 text-sm hover:underline hover:underline-offset-4"
					>
						{name}
					</Link>
				)}
				<p className="truncate text-xs text-muted-foreground">
					{item.detail || "未分类"}
				</p>
			</div>

			<div className="hidden md:block">
				<div className="flex items-baseline justify-between text-xs">
					<span className={cn("font-medium", urgency(item))}>
						{item.paused ? "已暂停" : relativeDay(item.remainDays)}
					</span>
					<span className="tabular-nums text-muted-foreground">
						{shortDate(item.nextDate)}
					</span>
				</div>
				<div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
					<div
						className={cn(
							"h-full rounded-full bg-current",
							item.remainDays <= 7 ? urgency(item) : "text-foreground/60",
						)}
						style={{ width: `${progress * 100}%` }}
					/>
				</div>
			</div>

			<div className="text-right">
				<span className="text-sm font-semibold tabular-nums">
					{money(item)}
				</span>
				<span className="text-xs text-muted-foreground">
					/{CYCLE_LABELS[item.cycle]}
				</span>
				<p className={cn("text-xs md:hidden", urgency(item))}>
					{item.paused ? "已暂停" : relativeDay(item.remainDays)}
				</p>
				{canRenew && (
					<button
						type="button"
						disabled={renewing}
						onClick={onRenew}
						className="mt-1 rounded-md border border-input px-2 py-1 text-xs md:hidden"
					>
						已续费
					</button>
				)}
			</div>

			<div className="hidden justify-end gap-1 md:flex">
				{canRenew && (
					<Button
						variant="outline"
						size="sm"
						disabled={renewing}
						onClick={onRenew}
						title="已付款，进入下个周期"
						className="h-8 gap-1 px-2 text-xs"
					>
						<Check className="!size-3.5" />
						已续费
					</Button>
				)}
				{url && (
					<a
						href={url}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={`打开 ${item.name} 的管理页面`}
						className="flex size-8 items-center justify-center rounded-md text-muted-foreground opacity-40 transition-opacity group-hover:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100"
					>
						<ExternalLink className="size-3.5" />
					</a>
				)}
				{onEdit && (
					<button
						type="button"
						aria-label={`编辑 ${item.name}`}
						onClick={onEdit}
						className="flex size-8 items-center justify-center rounded-md text-muted-foreground opacity-40 transition-opacity group-hover:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100"
					>
						<Pencil className="size-3.5" />
					</button>
				)}
			</div>
		</li>
	);
}

type DialogState = {
	key: number;
	editing?: Subscription;
	initial: SubscriptionInput;
};

export default function Subscriptions() {
	const { data, error, isPending, authStatus } = useSubscriptions();
	const { renew } = useSubscriptionActions();
	const { lastData } = useWebSocketContext();
	const { remaining_value, finance_widget } = useThemeConfig();
	const [rates, setRates] = useState<Record<string, number>>(
		DEFAULT_EXCHANGE_RATES,
	);
	const [scope, setScope] = useState<Scope>("all");
	const [dialog, setDialog] = useState<DialogState | null>(null);
	const [currency, setCurrency] = useState<CurrencyCode>(() => {
		const saved = safeLocalStorage.getItem("fin_currency");
		return saved && saved in CURRENCY_SYMBOLS
			? (saved as CurrencyCode)
			: finance_widget.default_currency || "CNY";
	});

	useEffect(() => {
		void fetchExchangeRates().then(setRates);
	}, []);

	const today = data?.today ?? todayISO();
	const servers = lastData?.servers ?? [];
	const billingSig = servers
		.map((s) => `${s.id}:${s.name}:${s.country_code}:${s.public_note ?? ""}`)
		.join("|");
	// biome-ignore lint/correctness/useExhaustiveDependencies: billingSig stands in for the per-second server list
	const items = useMemo(
		() =>
			data
				? buildPayItems(servers, data, remaining_value.default_currency || "$")
				: [],
		[billingSig, data, remaining_value.default_currency],
	);

	const visible = useMemo(
		() => items.filter((item) => scope === "all" || item.kind === scope),
		[items, scope],
	);
	const charges = useMemo(() => chargesWithin(visible, HORIZON), [visible]);
	const totals = summarize(visible, rates, charges);
	const total = (cny: number) =>
		formatMoney(Math.round(cny * (rates[currency] || 1)), currency);
	const money = (item: PayItem) => formatMoney(item.amount, item.currency);
	const next = charges[0]?.item;
	const monthlyOf = (kind: PayItem["kind"]) =>
		total(
			summarize(
				visible.filter((item) => item.kind === kind),
				rates,
				[],
			).monthly,
		);
	const monthlyNote =
		scope === "all"
			? `订阅 ${monthlyOf("subscription")} · 服务器 ${monthlyOf("server")}`
			: "按年付的已折算到每月";

	if (authStatus === "anonymous") {
		return (
			<div className="mx-auto w-full max-w-6xl py-20 text-center">
				<p className="text-sm text-muted-foreground">登录后才能查看订阅</p>
				<Button asChild size="sm" className="mt-4">
					<a href="/dashboard">去登录</a>
				</Button>
			</div>
		);
	}

	const openNew = (brand?: string) =>
		setDialog({ key: Date.now(), initial: emptySubscription(today, brand) });
	const openEdit = (id: number) => {
		const editing = data?.subscriptions.find((s) => s.id === id);
		if (editing) setDialog({ key: Date.now(), editing, initial: editing });
	};

	const groups = [
		{ title: "已过期", test: (i: PayItem) => i.remainDays < 0 },
		{ title: "7 天内", test: (i: PayItem) => i.remainDays <= 7 },
		{ title: "30 天内", test: (i: PayItem) => i.remainDays <= 30 },
		{ title: "30 天以后", test: () => true },
	].map((group) => ({
		title: group.title,
		test: group.test,
		rows: [] as PayItem[],
	}));
	const paused = { title: "已暂停", rows: [] as PayItem[] };
	for (const item of visible) {
		if (item.paused) paused.rows.push(item);
		else groups.find((group) => group.test(item))?.rows.push(item);
	}
	const sections = [...groups, paused].filter((group) => group.rows.length > 0);
	const loading = isPending || !lastData;

	return (
		<TooltipProvider delayDuration={80}>
			<div className="mx-auto w-full max-w-6xl space-y-4">
				<div className="flex flex-wrap items-center gap-3">
					<h1 className="text-lg font-semibold">订阅与续费</h1>
					<div className="flex rounded-full bg-muted p-1 text-sm">
						{SCOPES.map(({ key, label }) => (
							<button
								key={key}
								type="button"
								aria-pressed={scope === key}
								onClick={() => setScope(key)}
								className={cn(
									"rounded-full px-3 py-1 transition-colors",
									scope === key
										? "bg-card font-medium shadow-xs"
										: "text-muted-foreground hover:text-foreground",
								)}
							>
								{label}
							</button>
						))}
					</div>
					<div className="flex-1" />
					<select
						aria-label="统计币种"
						value={currency}
						onChange={(e) => {
							setCurrency(e.target.value as CurrencyCode);
							safeLocalStorage.setItem("fin_currency", e.target.value);
						}}
						className="h-9 rounded-full border border-input bg-card px-3 text-sm outline-none"
					>
						{CURRENCY_CODES.map((code) => (
							<option key={code} value={code}>
								{currencyLabel(code)}
							</option>
						))}
					</select>
					<Button size="sm" className="rounded-full" onClick={() => openNew()}>
						<Plus />
						添加订阅
					</Button>
				</div>

				{error && (
					<p role="alert" className="text-sm text-red-600 dark:text-red-400">
						订阅加载失败：{error.message}
					</p>
				)}

				{loading && !error ? (
					<>
						<Skeleton className="h-24 rounded-lg" />
						<Skeleton className="h-48 rounded-lg" />
						<Skeleton className="h-72 rounded-lg" />
					</>
				) : visible.length === 0 ? (
					<Card className="px-6 py-14 text-center">
						<p className="font-medium">
							{scope === "server" ? "还没有填写价格的服务器" : "还没有订阅"}
						</p>
						<p className="mt-1 text-sm text-muted-foreground">
							{scope === "server"
								? "在管理后台给服务器填上价格和到期日，就会出现在这里"
								: "选一个开始，或者点右上角自己填"}
						</p>
						{scope !== "server" && (
							<div className="mx-auto mt-6 flex max-w-xl flex-wrap justify-center gap-2">
								{BRANDS.slice(0, 10).map((brand) => (
									<button
										key={brand.key}
										type="button"
										onClick={() => openNew(brand.key)}
										className="flex items-center gap-2 rounded-full border border-input px-3 py-1.5 text-sm transition-colors hover:bg-muted"
									>
										<BrandIcon icon={brand.key} className="size-4" />
										{brand.name}
									</button>
								))}
							</div>
						)}
					</Card>
				) : (
					<>
						<Card className="grid grid-cols-2 lg:grid-cols-4">
							<Stat
								label="未来 30 天要付"
								value={total(totals.upcoming)}
								note={`${charges.length} 笔`}
							/>
							<Stat
								label="平均每月"
								value={total(totals.monthly)}
								note={monthlyNote}
							/>
							<Stat
								label="一年合计"
								value={total(totals.yearly)}
								note={`共 ${visible.filter((item) => !item.paused).length} 项`}
							/>
							<Stat
								label="最近一笔"
								value={next ? next.name : "无"}
								note={
									next
										? `${relativeDay(next.remainDays)} · ${money(next)}`
										: "30 天内没有要付的"
								}
							/>
						</Card>

						<Card>
							<h2 className="px-6 pt-4 text-sm font-medium">接下来 30 天</h2>
							<Timeline
								charges={charges}
								today={today}
								money={money}
								onPick={(item) =>
									item.kind === "subscription"
										? openEdit(item.id)
										: document.getElementById(item.key)?.scrollIntoView({
												behavior: "smooth",
												block: "center",
											})
								}
							/>
						</Card>

						<Card className="overflow-hidden pb-2">
							{sections.map((section) => (
								<section key={section.title}>
									<h2 className="px-5 pt-5 pb-1 text-xs font-medium text-muted-foreground">
										{section.title}
									</h2>
									<ul>
										{section.rows.map((item) => (
											<Row
												key={item.key}
												item={item}
												money={money}
												url={
													item.kind === "subscription"
														? data?.subscriptions.find((s) => s.id === item.id)
																?.url
														: undefined
												}
												renewing={
													renew.isPending &&
													renew.variables?.kind === item.kind &&
													renew.variables.id === item.id
												}
												onEdit={
													item.kind === "subscription"
														? () => openEdit(item.id)
														: undefined
												}
												onRenew={() =>
													renew.mutate({ kind: item.kind, id: item.id })
												}
											/>
										))}
									</ul>
								</section>
							))}
						</Card>
						{renew.error && (
							<p role="alert" className="text-sm text-red-600">
								{renew.error.message}
							</p>
						)}
					</>
				)}
			</div>
			{dialog && (
				<SubscriptionDialog
					key={dialog.key}
					editing={dialog.editing}
					initial={dialog.initial}
					onClose={() => setDialog(null)}
				/>
			)}
		</TooltipProvider>
	);
}
