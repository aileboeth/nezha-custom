import { ChevronDown, X } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CustomModalDialog } from "@/features/theme-custom/CustomModalDialog";
import {
	CURRENCY_CODES,
	CURRENCY_SYMBOLS,
	type CurrencyCode,
	currencyLabel,
} from "@/features/theme-custom/currencies";
import { cn } from "@/lib/utils";
import {
	type Subscription,
	type SubscriptionCycle,
	type SubscriptionInput,
	useSubscriptionActions,
} from "./api";
import { BRANDS, BrandIcon, detectBrand } from "./brands";
import { addMonths, CYCLE_LABELS } from "./items";

const CATEGORIES = ["AI", "域名", "工具", "网盘", "影音", "其他"];

export function emptySubscription(
	today: string,
	brandKey?: string,
): SubscriptionInput {
	const brand = BRANDS.find((b) => b.key === brandKey);
	return {
		name: brand?.name ?? "",
		icon: brand?.key ?? "",
		category: brand?.category ?? "",
		amount: 0,
		currency: "USD",
		cycle: "month",
		next_date: addMonths(today, 1),
		auto_renewal: true,
		paused: false,
		url: "",
		note: "",
	};
}

function Field({
	label,
	hint,
	children,
	className,
}: {
	label: string;
	hint?: string;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as children
		<label className={cn("block space-y-1.5", className)}>
			<span className="flex justify-between text-xs font-medium text-muted-foreground">
				{label}
				{hint && <span className="font-normal">{hint}</span>}
			</span>
			{children}
		</label>
	);
}

/** Mount with a fresh `key` for every opening: the form state starts from `initial`. */
export function SubscriptionDialog({
	editing,
	initial,
	onClose,
}: {
	editing?: Subscription;
	initial: SubscriptionInput;
	onClose: () => void;
}) {
	const titleId = useId();
	const { save, remove } = useSubscriptionActions();
	const [form, setForm] = useState(initial);
	const [amount, setAmount] = useState(
		initial.amount ? String(initial.amount) : "",
	);
	const [pickedIcon, setPickedIcon] = useState(Boolean(editing));
	const [showIcons, setShowIcons] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const busy = save.isPending || remove.isPending;
	const error = save.error ?? remove.error;

	const set = (patch: Partial<SubscriptionInput>) =>
		setForm((prev) => ({ ...prev, ...patch }));

	const rename = (name: string) => {
		const brand = pickedIcon ? undefined : detectBrand(name);
		set({
			name,
			...(pickedIcon ? {} : { icon: brand?.key ?? "" }),
			...(brand && !form.category ? { category: brand.category } : {}),
		});
	};

	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (busy) return;
		save.mutate(
			{ id: editing?.id, input: { ...form, amount: Number(amount) || 0 } },
			{ onSuccess: onClose },
		);
	};

	return (
		<CustomModalDialog
			open
			onClose={onClose}
			labelledBy={titleId}
			className="w-[94vw] !max-w-[480px] !bg-card !backdrop-blur-none"
		>
			<form onSubmit={submit} className="flex min-h-0 flex-col">
				<header className="flex items-center justify-between px-6 pt-5 pb-3">
					<h2 id={titleId} className="text-base font-semibold">
						{editing ? "编辑订阅" : "添加订阅"}
					</h2>
					<button
						type="button"
						aria-label="关闭"
						onClick={onClose}
						className="-mr-2 rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
					>
						<X className="size-4" />
					</button>
				</header>

				<div className="nz-thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5">
					<div className="flex items-end gap-3">
						<button
							type="button"
							aria-expanded={showIcons}
							aria-label="选择图标"
							title="选择图标"
							onClick={() => setShowIcons((v) => !v)}
							className={cn(
								"flex size-10 shrink-0 items-center justify-center rounded-md border border-input transition-colors hover:bg-muted",
								showIcons && "border-foreground/40 bg-muted",
							)}
						>
							<BrandIcon icon={form.icon} />
						</button>
						<Field label="名称" className="flex-1">
							<Input
								required
								autoFocus={!editing}
								maxLength={60}
								value={form.name}
								placeholder="Claude Max"
								onChange={(e) => rename(e.target.value)}
							/>
						</Field>
					</div>

					{showIcons && (
						<div className="grid grid-cols-8 gap-1 rounded-md bg-muted/60 p-2">
							{["", ...BRANDS.map((b) => b.key)].map((key) => {
								const name =
									BRANDS.find((b) => b.key === key)?.name ?? "通用图标";
								return (
									<button
										key={key || "generic"}
										type="button"
										title={name}
										aria-label={name}
										aria-pressed={form.icon === key}
										onClick={() => {
											set({ icon: key });
											setPickedIcon(true);
											setShowIcons(false);
										}}
										className={cn(
											"flex aspect-square items-center justify-center rounded-md transition-colors hover:bg-card",
											form.icon === key && "bg-card shadow-xs",
										)}
									>
										<BrandIcon icon={key} />
									</button>
								);
							})}
						</div>
					)}

					<div className="grid grid-cols-2 gap-3">
						<Field label="价格">
							<div className="flex rounded-md border border-input bg-background focus-within:border-foreground/40">
								{/* Closed: just the symbol. Open: symbol and name of every currency. */}
								<span className="relative flex shrink-0 items-center gap-1 rounded-l-md border-r border-input pr-2 pl-3 text-sm has-focus-visible:outline-2">
									{CURRENCY_SYMBOLS[form.currency]}
									<ChevronDown
										aria-hidden="true"
										className="size-3.5 text-muted-foreground"
									/>
									<select
										aria-label="币种"
										value={form.currency}
										onChange={(e) =>
											set({ currency: e.target.value as CurrencyCode })
										}
										className="absolute inset-0 w-full cursor-pointer opacity-0"
									>
										{CURRENCY_CODES.map((code) => (
											<option key={code} value={code}>
												{currencyLabel(code)}
											</option>
										))}
									</select>
								</span>
								<input
									required
									aria-label="金额"
									type="number"
									inputMode="decimal"
									min={0}
									step="0.01"
									value={amount}
									placeholder="20"
									onChange={(e) => setAmount(e.target.value)}
									className="h-[38px] w-full min-w-0 bg-transparent px-2 text-right text-sm tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
								/>
							</div>
						</Field>
						<Field label="下次续费">
							<Input
								required
								type="date"
								value={form.next_date}
								onChange={(e) => set({ next_date: e.target.value })}
							/>
						</Field>
					</div>

					<fieldset className="space-y-1.5">
						<legend className="mb-1.5 text-xs font-medium text-muted-foreground">
							付费周期
						</legend>
						<div className="grid grid-cols-4 rounded-md bg-muted p-1">
							{(Object.keys(CYCLE_LABELS) as SubscriptionCycle[]).map(
								(cycle) => (
									<button
										key={cycle}
										type="button"
										aria-pressed={form.cycle === cycle}
										onClick={() => set({ cycle })}
										className={cn(
											"rounded-[10px] py-1.5 text-sm transition-colors",
											form.cycle === cycle
												? "bg-card font-medium shadow-xs"
												: "text-muted-foreground hover:text-foreground",
										)}
									>
										{CYCLE_LABELS[cycle]}付
									</button>
								),
							)}
						</div>
					</fieldset>

					<fieldset>
						<legend className="mb-1.5 text-xs font-medium text-muted-foreground">
							分类
						</legend>
						<div className="flex flex-wrap gap-1.5">
							{CATEGORIES.map((category) => (
								<button
									key={category}
									type="button"
									aria-pressed={form.category === category}
									onClick={() =>
										set({
											category: form.category === category ? "" : category,
										})
									}
									className={cn(
										"rounded-md border px-3 py-1 text-sm transition-colors",
										form.category === category
											? "border-foreground bg-foreground text-background"
											: "border-input text-muted-foreground hover:text-foreground",
									)}
								>
									{category}
								</button>
							))}
						</div>
					</fieldset>

					<Field label="备注" hint="选填">
						<Input
							maxLength={300}
							value={form.note}
							placeholder="哪个账号、哪张卡"
							onChange={(e) => set({ note: e.target.value })}
						/>
					</Field>
					<Field label="管理页面" hint="选填">
						<Input
							type="url"
							maxLength={500}
							value={form.url}
							placeholder="https://"
							onChange={(e) => set({ url: e.target.value })}
						/>
					</Field>

					<div className="flex items-center justify-between gap-4">
						<div>
							<div className="text-sm font-medium">自动续费</div>
							<p className="text-xs text-muted-foreground">
								{form.auto_renewal
									? "到期后日期自动进入下个周期"
									: "到期后需要你点“已续费”"}
							</p>
						</div>
						<Switch
							aria-label="自动续费"
							checked={form.auto_renewal}
							onCheckedChange={(auto_renewal) => set({ auto_renewal })}
						/>
					</div>
					{editing && (
						<div className="flex items-center justify-between gap-4">
							<div>
								<div className="text-sm font-medium">暂停</div>
								<p className="text-xs text-muted-foreground">
									保留记录，但不计入花费，也不提醒
								</p>
							</div>
							<Switch
								aria-label="暂停"
								checked={form.paused}
								onCheckedChange={(paused) => set({ paused })}
							/>
						</div>
					)}
					{error && (
						<p role="alert" className="text-sm text-red-600 dark:text-red-400">
							{error.message}
						</p>
					)}
				</div>

				<footer className="flex items-center gap-2 border-t border-border px-6 py-4">
					{editing && (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={busy}
							onClick={() =>
								confirming
									? remove.mutate(editing.id, { onSuccess: onClose })
									: setConfirming(true)
							}
							onBlur={() => setConfirming(false)}
							className={cn(
								"-ml-3 text-muted-foreground",
								confirming && "text-red-600 dark:text-red-400",
							)}
						>
							{confirming ? "再点一次删除" : "删除"}
						</Button>
					)}
					<div className="flex-1" />
					<Button type="button" variant="ghost" size="sm" onClick={onClose}>
						取消
					</Button>
					<Button type="submit" size="sm" disabled={busy} className="px-5">
						{save.isPending ? "保存中" : "保存"}
					</Button>
				</footer>
			</form>
		</CustomModalDialog>
	);
}
