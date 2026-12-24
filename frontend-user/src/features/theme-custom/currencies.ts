/**
 * Every currency the money tools know. Keep in step with dashboard/model/currency.go.
 * `rate` (units per CNY, December 2026) is only used while live rates cannot be loaded.
 */
const TABLE = {
	CNY: { symbol: "¥", name: "人民币", rate: 1 },
	USD: { symbol: "$", name: "美元", rate: 0.149 },
	EUR: { symbol: "€", name: "欧元", rate: 0.14 },
	GBP: { symbol: "£", name: "英镑", rate: 0.117 },
	HKD: { symbol: "HK$", name: "港币", rate: 1.17 },
	TRY: { symbol: "₺", name: "土耳其里拉", rate: 7.68 },
	INR: { symbol: "₹", name: "印度卢比", rate: 13.8 },
	JPY: { symbol: "JP¥", name: "日元", rate: 24.1 },
	KRW: { symbol: "₩", name: "韩元", rate: 199 },
	TWD: { symbol: "NT$", name: "新台币", rate: 4.93 },
	SGD: { symbol: "S$", name: "新加坡元", rate: 0.194 },
	MYR: { symbol: "RM", name: "马来西亚林吉特", rate: 0.623 },
	THB: { symbol: "฿", name: "泰铢", rate: 5.07 },
	PHP: { symbol: "₱", name: "菲律宾比索", rate: 9.57 },
	IDR: { symbol: "Rp", name: "印尼盾", rate: 2747 },
	VND: { symbol: "₫", name: "越南盾", rate: 3891 },
	PKR: { symbol: "₨", name: "巴基斯坦卢比", rate: 41.2 },
	EGP: { symbol: "E£", name: "埃及镑", rate: 8.03 },
	NGN: { symbol: "₦", name: "尼日利亚奈拉", rate: 208 },
	ARS: { symbol: "AR$", name: "阿根廷比索", rate: 243 },
	BRL: { symbol: "R$", name: "巴西雷亚尔", rate: 0.843 },
	RUB: { symbol: "₽", name: "俄罗斯卢布", rate: 12.3 },
	UAH: { symbol: "₴", name: "乌克兰格里夫纳", rate: 6.72 },
	AUD: { symbol: "A$", name: "澳元", rate: 0.229 },
	CAD: { symbol: "C$", name: "加元", rate: 0.214 },
	CHF: { symbol: "CHF", name: "瑞士法郎", rate: 0.129 },
} as const;

export type CurrencyCode = keyof typeof TABLE;

export const CURRENCY_CODES = Object.keys(TABLE) as CurrencyCode[];

const pick = <K extends "symbol" | "rate">(key: K) =>
	Object.fromEntries(
		CURRENCY_CODES.map((code) => [code, TABLE[code][key]]),
	) as Record<CurrencyCode, (typeof TABLE)[CurrencyCode][K]>;

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = pick("symbol");
export const DEFAULT_EXCHANGE_RATES: Record<CurrencyCode, number> =
	pick("rate");

/** "₺ 土耳其里拉": readable without knowing the ISO code. */
export const currencyLabel = (code: CurrencyCode) =>
	`${TABLE[code].symbol} ${TABLE[code].name}`;

const CODE_PATTERN = new RegExp(
	`(?:^|[^A-Z])(${CURRENCY_CODES.join("|")}|RMB)(?![A-Z])`,
	"i",
);

// Longest first: "HK$" and "US$" must win over "$", "JP¥" over "¥".
const SYMBOLS: Array<[string, CurrencyCode]> = [
	...CURRENCY_CODES.map(
		(code) => [CURRENCY_SYMBOLS[code], code] as [string, CurrencyCode],
	),
	["US$", "USD"],
	["CN¥", "CNY"],
	["￥", "CNY"],
];
SYMBOLS.sort((a, b) => b[0].length - a[0].length);

/** Finds the currency in free text such as "₺499.99", "30 HKD" or "US$5". */
export function detectCurrency(text: string): CurrencyCode | undefined {
	const code = text.match(CODE_PATTERN)?.[1].toUpperCase();
	if (code) return code === "RMB" ? "CNY" : (code as CurrencyCode);
	return SYMBOLS.find(([symbol]) => text.includes(symbol))?.[1];
}
