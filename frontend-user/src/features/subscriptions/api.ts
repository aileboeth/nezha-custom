import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLoginUser } from "@/hooks/use-login-user";
import { requestJson } from "@/lib/http";
import { getCsrfToken } from "@/lib/nezha-api";

export type SubscriptionCycle = "month" | "quarter" | "half-year" | "year";
export type SubscriptionCurrency = "CNY" | "USD" | "HKD" | "EUR" | "GBP";

export interface SubscriptionInput {
	name: string;
	icon: string;
	category: string;
	amount: number;
	currency: SubscriptionCurrency;
	cycle: SubscriptionCycle;
	next_date: string; // YYYY-MM-DD
	auto_renewal: boolean;
	paused: boolean;
	url: string;
	note: string;
}

export interface Subscription extends SubscriptionInput {
	id: number;
}

/** All dates are resolved by the server in the dashboard timezone. */
export interface SubscriptionOverview {
	today: string;
	subscriptions: Subscription[];
	server_dates: Record<string, string>;
}

const ENDPOINT = "/api/v1/subscription";
const QUERY_KEY = ["subscriptions"];

/** Subscriptions are private: nothing is requested until a session is confirmed. */
export function useSubscriptions() {
	const { isAuthenticated, authStatus } = useLoginUser();
	const query = useQuery({
		queryKey: QUERY_KEY,
		queryFn: async ({ signal }) =>
			(await requestJson<{ data: SubscriptionOverview }>(ENDPOINT, { signal }))
				.data,
		enabled: isAuthenticated,
		staleTime: 60_000,
		retry: false,
	});
	return { ...query, authStatus, isAuthenticated };
}

const send = (method: string, path = "", body?: unknown) =>
	requestJson<{ data: Subscription }>(ENDPOINT + path, {
		method,
		headers: {
			"Content-Type": "application/json",
			"X-CSRF-Token": getCsrfToken(),
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});

export function useSubscriptionActions() {
	const client = useQueryClient();
	const onSuccess = () => client.invalidateQueries({ queryKey: QUERY_KEY });
	const save = useMutation({
		mutationFn: ({ id, input }: { id?: number; input: SubscriptionInput }) =>
			id ? send("PATCH", `/${id}`, input) : send("POST", "", input),
		onSuccess,
	});
	const renew = useMutation({
		mutationFn: ({
			kind,
			id,
		}: {
			kind: "subscription" | "server";
			id: number;
		}) => send("POST", `${kind === "server" ? "/server" : ""}/${id}/renew`),
		onSuccess,
	});
	const remove = useMutation({
		mutationFn: (id: number) => send("DELETE", `/${id}`),
		onSuccess,
	});
	return { save, renew, remove };
}
