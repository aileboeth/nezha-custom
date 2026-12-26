import { BarChart3, Calculator, Calendar, Globe2, Wallet } from "lucide-react";
import { lazy, memo, Suspense, useCallback, useMemo, useState } from "react";
import { useSubscriptions } from "@/features/subscriptions/api";
import { subscriptionsAsServers } from "@/features/subscriptions/items";
import { useLoginUser } from "@/hooks/use-login-user";
import { useWebSocketContext } from "@/hooks/use-websocket-context";
import type { NezhaServer } from "@/types/nezha-api";
import { areAlertsMuted, ExpiryAlertToasts } from "./ExpiryAlertToasts";
import { useThemeConfig } from "./theme-config";
import { WelcomeBubble } from "./WelcomeBubble";

const LazyFinancePanel = lazy(() =>
	import("@/features/panels/FinancePanel").then((m) => ({
		default: m.FinancePanel,
	})),
);
const LazyTradeCalculatorModal = lazy(() =>
	import("./TradeCalculatorModal").then((m) => ({
		default: m.TradeCalculatorModal,
	})),
);
const LazyEarthGlobeModal = lazy(() =>
	import("./EarthGlobeModal").then((m) => ({ default: m.EarthGlobeModal })),
);
const LazyTrafficPanel = lazy(() =>
	import("@/features/panels/TrafficPanel").then((m) => ({
		default: m.TrafficPanel,
	})),
);
const LazyCalendarPanel = lazy(() =>
	import("@/features/panels/CalendarPanel").then((m) => ({
		default: m.CalendarPanel,
	})),
);

type ActiveTool = null | "finance" | "trade" | "earth" | "traffic" | "calendar";

const MemoWelcomeBubble = memo(WelcomeBubble);

/** Servers plus subscriptions, for the alerts about due dates. */
function useBillingServers(servers: NezhaServer[]) {
	const { data } = useSubscriptions();
	const extra = useMemo(
		() => subscriptionsAsServers(data?.subscriptions ?? []),
		[data],
	);
	return useMemo(() => [...servers, ...extra], [servers, extra]);
}

/**
 * Isolated WebSocket subscriber for expiry alerts.
 * Unsubscribes completely once dismissed or auto-hidden so live WS ticks do 0 work.
 */
function ExpiryAlertRunner() {
	const { renewal_calendar } = useThemeConfig();
	const [done, setDone] = useState(areAlertsMuted);

	if (!renewal_calendar.enable_expiry_alerts || done) {
		return null;
	}
	return <ExpiryAlertSubscriber onDone={() => setDone(true)} />;
}

function ExpiryAlertSubscriber({ onDone }: { onDone: () => void }) {
	const { lastData } = useWebSocketContext();
	const billing = useBillingServers(lastData?.servers ?? []);
	return <ExpiryAlertToasts servers={billing} onAllDismissed={onDone} />;
}

/**
 * Only subscribes to live WebSocket servers while a tool panel/modal is open.
 * When idle (activeTool === null), zero tool code or billing computation runs.
 */
function ActiveToolRenderer({
	activeTool,
	origin,
	onClose,
}: {
	activeTool: Exclude<ActiveTool, null>;
	origin?: DOMRect;
	onClose: () => void;
}) {
	const { lastData } = useWebSocketContext();
	const servers = lastData?.servers ?? [];
	const panel = { open: true, onClose, origin };

	return (
		<Suspense fallback={null}>
			{activeTool === "finance" && (
				<LazyFinancePanel {...panel} servers={servers} />
			)}
			{activeTool === "trade" && (
				<LazyTradeCalculatorModal open onClose={onClose} servers={servers} />
			)}
			{activeTool === "earth" && (
				<LazyEarthGlobeModal open onClose={onClose} servers={servers} />
			)}
			{activeTool === "traffic" && (
				<LazyTrafficPanel {...panel} servers={servers} />
			)}
			{activeTool === "calendar" && (
				<LazyCalendarPanel {...panel} servers={servers} />
			)}
		</Suspense>
	);
}

export function ThemeCustomOverlay() {
	const themeConfig = useThemeConfig();
	// What the owner spends is their business: visitors only get the public tools.
	const { isAuthenticated } = useLoginUser();
	const [activeTool, setActiveTool] = useState<ActiveTool>(null);

	const [origin, setOrigin] = useState<DOMRect>();
	const toggleTool = useCallback(
		(tool: Exclude<ActiveTool, null>, button: HTMLElement) => {
			setOrigin(button.getBoundingClientRect());
			setActiveTool((prev) => (prev === tool ? null : tool));
		},
		[],
	);

	const closeTool = useCallback(() => {
		setActiveTool(null);
	}, []);

	const dockTools = useMemo(
		() =>
			[
				isAuthenticated &&
					themeConfig.finance_widget.enabled && {
						key: "finance" as const,
						title: "资产与账单",
						icon: <Wallet className="h-[19px] w-[19px]" />,
					},
				isAuthenticated &&
					themeConfig.trade_calc.enabled && {
						key: "trade" as const,
						title: "VPS 交易工作站",
						icon: <Calculator className="h-[19px] w-[19px]" />,
					},
				themeConfig.earth_globe.enabled && {
					key: "earth" as const,
					title: "3D 节点拓扑图",
					icon: <Globe2 className="h-[19px] w-[19px]" />,
				},
				themeConfig.traffic_stats.enabled && {
					key: "traffic" as const,
					title: "流量",
					icon: <BarChart3 className="h-[19px] w-[19px]" />,
				},
				isAuthenticated &&
					themeConfig.renewal_calendar.enabled && {
						key: "calendar" as const,
						title: "续费日历",
						icon: <Calendar className="h-[19px] w-[19px]" />,
					},
			].filter(Boolean) as Array<{
				key: Exclude<ActiveTool, null>;
				title: string;
				icon: React.ReactNode;
			}>,
		[
			isAuthenticated,
			themeConfig.finance_widget.enabled,
			themeConfig.trade_calc.enabled,
			themeConfig.earth_globe.enabled,
			themeConfig.traffic_stats.enabled,
			themeConfig.renewal_calendar.enabled,
		],
	);

	const showDock = themeConfig.dock.enabled && dockTools.length > 0;
	const dockPosClass =
		themeConfig.dock.position === "left" ? "pos-left" : "pos-right";

	return (
		<>
			{/* Visitor Welcome Bubble (isolated from WS ticks) */}
			<MemoWelcomeBubble />

			{/* Expiry Alert Toasts (unsubscribes automatically after dismissal/timeout) */}
			{isAuthenticated && <ExpiryAlertRunner />}

			{/* Mac-style Capsule Floating Dock (isolated from WS ticks) */}
			{showDock && (
				<nav aria-label="快捷工具栏" className={`nz-mac-dock ${dockPosClass}`}>
					{dockTools.map((tool) => (
						<button
							key={tool.key}
							type="button"
							title={tool.title}
							aria-label={tool.title}
							aria-pressed={activeTool === tool.key}
							onClick={(event) => toggleTool(tool.key, event.currentTarget)}
							className={`nz-dock-btn ${activeTool === tool.key ? "is-active" : ""}`}
						>
							{tool.icon}
						</button>
					))}
				</nav>
			)}

			{/* Lazy-loaded & conditionally mounted active tool */}
			{activeTool && (
				<ActiveToolRenderer
					activeTool={activeTool}
					origin={origin}
					onClose={closeTool}
				/>
			)}
		</>
	);
}
