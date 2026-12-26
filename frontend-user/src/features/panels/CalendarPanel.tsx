import { ChevronLeft, ChevronRight } from "lucide-react";
import { type CSSProperties, useMemo, useState } from "react";
import NumericText from "@/components/NumericText";
import { ItemIcon } from "@/features/subscriptions/ItemIcon";
import {
	addDays,
	addMonths,
	daysBetween,
	formatMoney,
	type Occurrence,
	occurrences,
	relativeDay,
} from "@/features/subscriptions/items";
import { cn } from "@/lib/utils";
import type { NezhaServer } from "@/types/nezha-api";
import { Segmented, ToolPanel, type ToolPanelProps } from "./ToolPanel";
import { useDisplayCurrency, usePayItems } from "./use-pay-items";

const VIEWS = [
	["week", "周"],
	["month", "月"],
	["year", "年"],
] as const;
type View = (typeof VIEWS)[number][0];

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const SOON = 7;

const firstOfMonth = (iso: string) => `${iso.slice(0, 7)}-01`;
const monthOf = (iso: string) => Number(iso.slice(5, 7));
const dayOf = (iso: string) => Number(iso.slice(8));
/** 0 = Monday. */
const weekday = (iso: string) =>
	(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;

/** The dates a view shows, first and last included. */
function rangeOf(view: View, cursor: string): [string, string] {
	if (view === "week") {
		const monday = addDays(cursor, -weekday(cursor));
		return [monday, addDays(monday, 6)];
	}
	// Twelve months ahead rather than a calendar year: what is over needs no plan.
	const first = firstOfMonth(cursor);
	return [first, addDays(addMonths(first, view === "month" ? 1 : 12), -1)];
}

function Chip({ due, today }: { due: Occurrence; today: string }) {
	const days = daysBetween(today, due.date);
	return (
		<span
			title={`${due.item.name} · ${formatMoney(due.item.amount, due.item.currency)}`}
			className={cn(
				"flex min-w-0 items-center gap-1 rounded-lg p-0.5 text-[11px] sm:bg-muted sm:pr-1.5",
				days < 0 && "sm:bg-red-500/12 sm:text-red-700 dark:sm:text-red-300",
				days >= 0 &&
					days <= SOON &&
					"sm:bg-amber-500/15 sm:text-amber-800 dark:sm:text-amber-300",
			)}
		>
			<ItemIcon item={due.item} small className="size-5 rounded-md" />
			<span className="hidden truncate sm:inline">{due.item.name}</span>
		</span>
	);
}

export function CalendarPanel({
	servers,
	...panel
}: ToolPanelProps & { servers: NezhaServer[] }) {
	const { items, today } = usePayItems(servers);
	const { toCNY, format } = useDisplayCurrency();
	const [view, setView] = useState<View>("month");
	const [cursor, setCursor] = useState(today);
	const [direction, setDirection] = useState(0);
	const [picked, setPicked] = useState<string>();

	const [from, to] = rangeOf(view, cursor);
	const due = useMemo(() => occurrences(items, from, to), [items, from, to]);
	const listed = picked ? due.filter(({ date }) => date === picked) : due;
	const total = (list: Occurrence[]) =>
		list.reduce((sum, { item }) => sum + toCNY(item), 0);

	const show = (next: string, nextView = view) => {
		setDirection(Math.sign(daysBetween(cursor, next)));
		setCursor(next);
		setView(nextView);
		setPicked(undefined);
	};
	const move = (step: number) =>
		show(
			view === "week"
				? addDays(cursor, step * 7)
				: addMonths(cursor, step * (view === "month" ? 1 : 12)),
		);

	const heading =
		view === "year"
			? `${from.slice(0, 4)}.${monthOf(from)} – ${to.slice(0, 4)}.${monthOf(to)}`
			: view === "month"
				? `${monthOf(from)} 月`
				: `${monthOf(from)}.${dayOf(from)} – ${monthOf(to)}.${dayOf(to)}`;
	const span = { week: "这一周", month: "这个月", year: "这 12 个月" }[view];

	// Whole weeks around the range, so every column is one weekday.
	const start = addDays(from, -weekday(from));
	const cells =
		view === "year"
			? []
			: Array.from(
					{ length: Math.ceil((daysBetween(start, to) + 1) / 7) * 7 },
					(_, index) => addDays(start, index),
				);

	return (
		<ToolPanel
			{...panel}
			wide
			title="续费日历"
			actions={
				<Segmented
					label="视图"
					options={VIEWS}
					value={view}
					onChange={(next) => show(cursor, next)}
					className="w-36 text-xs"
				/>
			}
		>
			<div className="grid gap-x-7 gap-y-5 pt-2 md:grid-cols-[minmax(0,1fr)_248px]">
				<div className="min-w-0">
					<div className="mb-4 flex items-center gap-1.5">
						<h3 className="mr-auto text-3xl font-semibold tracking-tight tabular-nums">
							{heading}
							{view === "month" && (
								<span className="ml-2 text-base font-normal text-muted-foreground">
									{from.slice(0, 4)}
								</span>
							)}
						</h3>
						{(today < from || today > to) && (
							<button
								type="button"
								onClick={() => show(today)}
								className="h-8 rounded-full bg-muted px-3 text-xs"
							>
								回到今天
							</button>
						)}
						{(
							[
								[-1, "往前", ChevronLeft],
								[1, "往后", ChevronRight],
							] as const
						).map(([step, label, Icon]) => (
							<button
								key={step}
								type="button"
								aria-label={label}
								onClick={() => move(step)}
								className="flex size-8 items-center justify-center rounded-full bg-muted"
							>
								<Icon className="size-4" />
							</button>
						))}
					</div>

					<div
						key={`${view}-${from}`}
						className="nz-slide"
						style={{ "--from": `${direction * 28}px` } as CSSProperties}
					>
						{view === "year" ? (
							<div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
								{Array.from({ length: 12 }, (_, index) => {
									const first = addMonths(from, index);
									const list = due.filter(
										({ date }) => date.slice(0, 7) === first.slice(0, 7),
									);
									const current = first.slice(0, 7) === today.slice(0, 7);
									return (
										<button
											key={first}
											type="button"
											onClick={() => show(first, "month")}
											style={{ "--i": index } as CSSProperties}
											className={cn(
												"nz-cascade flex min-h-28 flex-col rounded-2xl bg-muted/60 p-3 text-left hover:bg-muted",
												current && "ring-2 ring-foreground",
											)}
										>
											<span className="text-sm font-medium">
												{monthOf(first)} 月
												{(index === 0 || monthOf(first) === 1) && (
													<span className="ml-1.5 text-xs font-normal text-muted-foreground">
														{first.slice(0, 4)}
													</span>
												)}
											</span>
											<span className="mt-0.5 text-xs tabular-nums text-muted-foreground">
												{list.length > 0 ? format(total(list)) : "无"}
											</span>
											<span className="mt-auto flex -space-x-1.5 pt-3">
												{list.slice(0, 5).map(({ item, date }) => (
													<ItemIcon
														key={item.key + date}
														item={item}
														small
														className="size-6 rounded-full"
													/>
												))}
												{list.length > 5 && (
													<span className="flex size-6 items-center justify-center rounded-full bg-card text-[10px] tabular-nums ring-1 ring-border">
														+{list.length - 5}
													</span>
												)}
											</span>
										</button>
									);
								})}
							</div>
						) : (
							<div className="grid grid-cols-7 gap-1">
								{WEEKDAYS.map((name) => (
									<span
										key={name}
										className="pb-1 text-center text-xs text-muted-foreground"
									>
										{name}
									</span>
								))}
								{cells.map((date) => {
									const outside = date < from || date > to;
									const list = due.filter((item) => item.date === date);
									const limit = view === "week" ? 8 : 2;
									return (
										<button
											key={date}
											type="button"
											disabled={outside || list.length === 0}
											aria-label={`${monthOf(date)} 月 ${dayOf(date)} 日，${list.length} 笔`}
											aria-pressed={picked === date}
											onClick={() =>
												setPicked(picked === date ? undefined : date)
											}
											className={cn(
												"flex min-w-0 flex-col gap-1 rounded-xl p-1 text-left disabled:cursor-default sm:p-1.5",
												view === "week"
													? "min-h-56"
													: "min-h-14 sm:min-h-[74px]",
												outside ? "opacity-0" : "bg-muted/45",
												list.length > 0 &&
													"bg-card shadow-sm ring-1 ring-border hover:ring-foreground/30",
												picked === date && "ring-2 ring-foreground",
											)}
										>
											<span
												className={cn(
													"flex size-6 items-center justify-center self-center rounded-full text-xs tabular-nums sm:self-start",
													date === today
														? "bg-foreground font-semibold text-background"
														: list.length > 0
															? "font-semibold"
															: "text-muted-foreground",
												)}
											>
												{dayOf(date)}
											</span>
											<span className="flex min-w-0 flex-wrap justify-center gap-0.5 sm:flex-col sm:flex-nowrap sm:justify-start sm:gap-1">
												{list.slice(0, limit).map((item) => (
													<Chip key={item.item.key} due={item} today={today} />
												))}
												{list.length > limit && (
													<span className="px-1 text-[11px] text-muted-foreground">
														还有 {list.length - limit} 笔
													</span>
												)}
											</span>
										</button>
									);
								})}
							</div>
						)}
					</div>
				</div>

				<aside className="min-w-0 md:border-l md:border-border md:pl-6">
					<p className="text-[13px] text-muted-foreground">
						{picked ? `${monthOf(picked)} 月 ${dayOf(picked)} 日` : span}要付
					</p>
					<NumericText
						value={format(total(listed))}
						className="text-[28px] font-semibold tracking-tight"
					/>
					<p className="text-[13px] text-muted-foreground">
						{listed.length} 笔
						{picked && (
							<button
								type="button"
								onClick={() => setPicked(undefined)}
								className="ml-2 underline underline-offset-4"
							>
								看{span}
							</button>
						)}
					</p>
					<ul
						key={`${from}-${picked}`}
						className="nz-thin-scroll -m-px mt-4 space-y-3 p-px md:max-h-[404px] md:overflow-y-auto"
					>
						{listed.map(({ item, date }, index) => {
							const days = daysBetween(today, date);
							return (
								<li
									key={item.key + date}
									style={{ "--i": Math.min(index, 12) } as CSSProperties}
									className="nz-cascade flex items-center gap-3"
								>
									<ItemIcon item={item} className="size-9" />
									<div className="min-w-0 flex-1">
										<p className="truncate text-sm font-medium">{item.name}</p>
										<p
											className={cn(
												"text-xs text-muted-foreground",
												days < 0 && "text-red-600 dark:text-red-400",
												days >= 0 &&
													days <= SOON &&
													"text-amber-700 dark:text-amber-400",
											)}
										>
											{monthOf(date)}.{dayOf(date)} · {relativeDay(days)}
										</p>
									</div>
									<span className="text-sm font-medium tabular-nums">
										{formatMoney(item.amount, item.currency)}
									</span>
								</li>
							);
						})}
					</ul>
				</aside>
			</div>
		</ToolPanel>
	);
}
