// In-memory /api/v1/subscription for `pnpm dev:mock`. Prices are made up.
const iso = (days) => {
	const d = new Date();
	d.setDate(d.getDate() + days);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const make = (
	id,
	name,
	icon,
	category,
	amount,
	currency,
	cycle,
	days,
	rest,
) => ({
	id,
	name,
	icon,
	category,
	amount,
	currency,
	cycle,
	next_date: iso(days),
	auto_renewal: true,
	paused: false,
	url: "",
	note: "",
	...rest,
});

const serverDates = {};
let nextId = 20;
let subscriptions = [
	make(1, "Claude Max", "claude", "AI", 100, "USD", "month", 3, {
		url: "https://claude.ai/settings/billing",
		note: "主账号",
	}),
	make(2, "ChatGPT Plus", "openai", "AI", 20, "USD", "month", 9),
	make(3, "Gemini", "gemini", "AI", 19.99, "USD", "month", 9),
	make(4, "example.com 域名", "cloudflare", "域名", 10.44, "USD", "year", 26, {
		auto_renewal: false,
	}),
	make(5, "Dropbox", "dropbox", "网盘", 30, "CNY", "month", -2, {
		auto_renewal: false,
		note: "朋友代付",
	}),
	make(6, "Spotify", "spotify", "影音", 15, "CNY", "month", 14),
	make(7, "Cursor Pro", "cursor", "AI", 192, "USD", "year", 143),
	make(8, "Netflix", "netflix", "影音", 48, "HKD", "month", 20, {
		paused: true,
	}),
];

export function handleSubscriptions(request, response, pathname, isGuest) {
	const reply = (body, status = 200) => {
		response.writeHead(status, { "Content-Type": "application/json" });
		response.end(JSON.stringify(body));
	};
	if (isGuest) return reply({ success: false, error: "unauthorized" }, 401);
	const [, id, action] =
		pathname.match(/^\/api\/v1\/subscription(?:\/(\d+))?(?:\/(renew))?$/) ?? [];
	let raw = "";
	request.on("data", (chunk) => {
		raw += chunk;
	});
	request.on("end", () => {
		const input = raw ? JSON.parse(raw) : {};
		const current = subscriptions.find((s) => s.id === Number(id));
		if (request.method === "GET")
			return reply({
				success: true,
				data: { today: iso(0), subscriptions, server_dates: serverDates },
			});
		if (request.method === "DELETE")
			subscriptions = subscriptions.filter((s) => s !== current);
		else if (action && current) current.next_date = iso(30);
		else if (current) Object.assign(current, input);
		else subscriptions.push({ ...input, id: nextId++ });
		reply({ success: true, data: current ?? subscriptions.at(-1) });
	});
}

/** Billing data for the first few mock servers, in the format the dashboard stores. */
export function createBillingNote(id) {
	const plans = [
		["$5.99", "月", 6, "RackNerd"],
		["$49.99", "年", 211, "DMIT"],
		["¥68", "月", 17, "阿里云"],
		["€4.51", "月", 22, "Hetzner"],
	];
	const plan = plans[id - 1];
	if (!plan) return id % 19 === 0 ? "[[Plan]] bandwidth=1Gbps" : "";
	const [amount, cycle, days, merchant] = plan;
	serverDates[id] = iso(days);
	return JSON.stringify({
		billingDataMod: {
			startDate: iso(days - 30),
			endDate: `${iso(days)}T12:00:00`,
			autoRenewal: "1",
			cycle,
			amount,
		},
		planDataMod: { extra: merchant },
	});
}
