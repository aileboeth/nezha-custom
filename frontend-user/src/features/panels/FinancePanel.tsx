import { Cloud, Server } from "lucide-react";
import { type CSSProperties, useMemo, useState } from "react";
import NumericText from "@/components/NumericText";
import ServerFlag from "@/components/ServerFlag";
import { ItemIcon } from "@/features/subscriptions/ItemIcon";
import {
	addDays,
	addMonths,
	CYCLE_MONTHS,
	cycleProgress,
	occurrences,
	type PayItem,
} from "@/features/subscriptions/items";
import {
	CURRENCY_CODES,
	currencyLabel,
} from "@/features/theme-custom/currencies";
import type { CurrencyCode } from "@/features/theme-custom/server-billing";
import type { NezhaServer } from "@/types/nezha-api";
import { MonthBars } from "./MonthBars";
import {
	Segmented,
	ShareBar,
	ToolPanel,
	type ToolPanelProps,
} from "./ToolPanel";
import { useDisplayCurrency, usePayItems } from "./use-pay-items";

const REGION_NAMES =
	typeof Intl.DisplayNames === "function"
		? new Intl.DisplayNames(["zh-CN"], { type: "region" })
		: undefined;

function regionName(code: string): string {
	if (!code) return "未知";
	try {
		return REGION_NAMES?.of(code) ?? code;
	} catch {
		return code; // not a region code
	}
}

const TABS = [
	["overview", "总览"],
	["cashflow", "现金流"],
	["groups", "构成"],
] as const;
type Tab = (typeof TABS)[number][0];

const Hero = ({
	label,
	value,
	note,
}: {
	label: string;
	value: string;
	note: string;
}) => (
	<div className="pt-5 pb-4">
		<p className="truncate text-[13px] text-muted-foreground">{label}</p>
		<NumericText
			value={value}
			className="text-[40px] font-semibold tracking-tight"
		/>
		<p className="text-[13px] text-muted-foreground">{note}</p>
	</div>
);

const Figure = ({ label, value }: { label: string; value: string }) => (
	<div className="min-w-0 flex-1 px-3 first:pl-0 last:pr-0">
		<p className="text-xs text-muted-foreground">{label}</p>
		<p className="mt-0.5 truncate text-[15px] font-semibold tabular-nums">
			{value}
		</p>
	</div>
);

function ShareRow({
	index,
	share,
	icon,
	name,
	detail,
	value,
	active,
	onActive,
}: {
	index: number;
	/** Draws the share of the total under the name. */
	share?: number;
	icon: React.ReactNode;
	name: string;
	detail: string;
	value: string;
	active?: boolean;
	onActive?: (on: boolean) => void;
}) {
	return (
		<li
			style={{ "--i": index } as CSSProperties}
			data-active={active ? "" : undefined}
			onPointerEnter={() => onActive?.(true)}
			onPointerLeave={() => onActive?.(false)}
			className="nz-share-row nz-cascade flex items-center gap-3 rounded-xl p-2"
		>
			{icon}
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-medium" title={name}>
					{name}
				</p>
				<p className="truncate text-xs text-muted-foreground">{detail}</p>
				{share !== undefined && (
					<span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted">
						<span
							className="nz-track-used block h-full rounded-full"
							style={{ width: `max(${share * 100}%, 4px)` }}
						/>
					</span>
				)}
			</div>
			<span className="min-w-20 text-right text-sm font-semibold tabular-nums">
				{value}
			</span>
		</li>
	);
}

export function FinancePanel({
	servers,
	...panel
}: ToolPanelProps & { servers: NezhaServer[] }) {
	const { items, today, loading } = usePayItems(servers);
	const { currency, setCurrency, toCNY, format } = useDisplayCurrency();
	const [tab, setTab] = useState<Tab>("overview");
	const [active, setActive] = useState<string>();
	const [month, setMonth] = useState(0);

	const rows = items
		.filter((item) => !item.paused && item.amount > 0)
		.map((item) => ({ item, monthly: toCNY(item) / CYCLE_MONTHS[item.cycle] }))
		.sort((a, b) => b.monthly - a.monthly);
	const monthly = rows.reduce((sum, row) => sum + row.monthly, 0);
	const sumOf = (value: (item: PayItem) => number) =>
		rows.reduce((sum, row) => sum + value(row.item), 0);
	const chosen = rows.find((row) => row.item.key === active);
	const shareOf = (value: number) => (monthly > 0 ? value / monthly : 0);
	const percent = (value: number) =>
		shareOf(value) < 0.01 ? "<1%" : `${(shareOf(value) * 100).toFixed(0)}%`;

	const months = useMemo(() => {
		const first = `${today.slice(0, 7)}-01`;
		return Array.from({ length: 12 }, (_, index) => {
			const from = addMonths(first, index);
			return {
				key: from.slice(0, 7),
				label: String(Number(from.slice(5, 7))),
				due: occurrences(items, from, addDays(addMonths(from, 1), -1)).filter(
					({ item }) => item.amount > 0,
				),
			};
		});
	}, [items, today]);
	const totals = months.map(({ due }) =>
		due.reduce((sum, { item }) => sum + toCNY(item), 0),
	);
	const yearTotal = totals.reduce((sum, total) => sum + total, 0);
	const monthName = `${months[month].key.slice(0, 4)} 年 ${months[month].label} 月`;

	const groupBy = (nameOf: (item: PayItem) => string) => {
		const groups = new Map<
			string,
			{ value: number; count: number; item: PayItem }
		>();
		for (const { item, monthly: value } of rows) {
			const name = nameOf(item);
			const group = groups.get(name) ?? { value: 0, count: 0, item };
			group.value += value;
			group.count += 1;
			groups.set(name, group);
		}
		return [...groups].sort(([, a], [, b]) => b.value - a.value);
	};

	return (
		<ToolPanel
			{...panel}
			title="资产与账单"
			steady
			actions={
				<select
					aria-label="选择币种"
					value={currency}
					onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
					className="h-8 max-w-[132px] rounded-full bg-muted px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
				>
					{CURRENCY_CODES.map((code) => (
						<option key={code} value={code}>
							{currencyLabel(code)}
						</option>
					))}
				</select>
			}
		>
			<Segmented
				label="视图"
				options={TABS}
				value={tab}
				onChange={setTab}
				className="mt-2"
			/>

			{rows.length === 0 ? (
				<p className="py-20 text-center text-sm text-muted-foreground">
					{loading ? "加载中…" : "还没有填写价格的服务器或订阅"}
				</p>
			) : tab === "overview" ? (
				<div key="overview" className="nz-swap">
					<Hero
						label={chosen ? chosen.item.name : "每月平均"}
						value={format(chosen ? chosen.monthly : monthly)}
						note={
							chosen
								? `占每月的 ${percent(chosen.monthly)}`
								: `一年约 ${format(monthly * 12)}`
						}
					/>
					<ShareBar
						parts={rows.map(({ item, monthly: value }) => ({
							key: item.key,
							label: item.name,
							value,
						}))}
						active={active}
						onActive={setActive}
					/>
					<div className="my-5 flex divide-x divide-border">
						<Figure
							label="按月付的"
							value={format(
								sumOf((item) => (item.cycle === "month" ? toCNY(item) : 0)),
							)}
						/>
						<Figure label="本期已付" value={format(sumOf(toCNY))} />
						<Figure
							label="还没用完"
							value={format(
								sumOf((item) => toCNY(item) * (1 - cycleProgress(item))),
							)}
						/>
					</div>
					<ul className="-mx-2 space-y-1">
						{rows.map(({ item, monthly: value }, index) => (
							<ShareRow
								key={item.key}
								index={index}
								icon={<ItemIcon item={item} />}
								name={item.name}
								detail={`${item.detail || "未分类"} · ${percent(value)}`}
								value={format(value)}
								active={active === item.key}
								onActive={(on) => setActive(on ? item.key : undefined)}
							/>
						))}
					</ul>
				</div>
			) : tab === "cashflow" ? (
				<div key="cashflow" className="nz-swap">
					<Hero
						label={monthName}
						value={format(totals[month])}
						note={`${months[month].due.length} 笔 · 未来一年共 ${format(yearTotal)}`}
					/>
					<MonthBars
						months={months.map(({ key, label }, index) => ({
							key,
							label,
							total: totals[index],
						}))}
						selected={month}
						onSelect={setMonth}
						valueText={`${monthName}，${format(totals[month])}`}
					/>
					<ul key={month} className="mt-4 space-y-3">
						{months[month].due.length === 0 && (
							<li className="py-6 text-center text-sm text-muted-foreground">
								这个月没有要付的
							</li>
						)}
						{months[month].due.map(({ item, date }, index) => (
							<li
								key={`${item.key}-${date}`}
								style={{ "--i": index } as CSSProperties}
								className="nz-cascade flex items-center gap-3 text-sm"
							>
								<span className="w-9 text-xs tabular-nums text-muted-foreground">
									{Number(date.slice(8))} 日
								</span>
								<ItemIcon item={item} small />
								<span className="min-w-0 flex-1 truncate">{item.name}</span>
								<span className="font-medium tabular-nums">
									{format(toCNY(item))}
								</span>
							</li>
						))}
					</ul>
				</div>
			) : (
				<div key="groups" className="nz-swap space-y-6 pt-5">
					{(
						[
							[
								"按类别",
								(item: PayItem) =>
									item.kind === "server"
										? "服务器"
										: item.detail.split(" · ")[0] || "未分类",
							],
							[
								"按地区",
								(item: PayItem) =>
									item.kind === "server"
										? regionName(item.country)
										: "线上服务",
							],
						] as const
					).map(([title, nameOf], section) => (
						<section key={title}>
							<h3 className="mb-2 text-xs text-muted-foreground">{title}</h3>
							<ul className="-mx-2 space-y-1">
								{groupBy(nameOf).map(([name, group], index) => (
									<ShareRow
										key={name}
										index={index + section * 3}
										share={shareOf(group.value)}
										icon={
											// Sums over many things get a neutral sign, not the flag or brand of one.
											section === 0 && group.item.kind !== "server" ? (
												<ItemIcon item={group.item} />
											) : (
												<span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-muted-foreground ring-1 ring-border">
													{group.item.kind !== "server" ? (
														<Cloud className="size-4.5" />
													) : section === 0 ? (
														<Server className="size-4.5" />
													) : (
														<ServerFlag
															country_code={group.item.country}
															className="text-lg"
														/>
													)}
												</span>
											)
										}
										name={name}
										detail={`${group.count} 项 · ${percent(group.value)}`}
										value={`${format(group.value)}/月`}
									/>
								))}
							</ul>
						</section>
					))}
				</div>
			)}
		</ToolPanel>
	);
}
