import { useQuery } from "@tanstack/react-query";
import type React from "react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	Route,
	BrowserRouter as Router,
	Routes,
	useLocation,
} from "react-router-dom";

import { DashCommand } from "./components/DashCommand";
import ErrorBoundary from "./components/ErrorBoundary";
import Footer from "./components/Footer";
import Header, { RefreshToast } from "./components/Header";
import LocalErrorBoundary from "./components/LocalErrorBoundary";
import PageSkeleton from "./components/loading/PageSkeleton";
import { ServerDetailPageLoading } from "./components/loading/ServerDetailLoading";
import RetryableLazy, { preloadComponent } from "./components/RetryableLazy";
import { pageRendered } from "./features/motion/page-transition";
import { ThemeCustomOverlay } from "./features/theme-custom/ThemeCustomOverlay";
import {
	mergeThemeConfig,
	ThemeCustomProvider,
} from "./features/theme-custom/theme-config";
import { WallpaperLayer } from "./features/wallpaper/WallpaperLayer";
import { restoreOwnWallpaper, toneOf } from "./features/wallpaper/wallpaper";
import { useBackground } from "./hooks/use-background";
import { useMediaQuery } from "./hooks/use-media-query";
import { useTheme } from "./hooks/use-theme";
import { InjectContext } from "./lib/inject";
import { fetchSetting } from "./lib/nezha-api";
import {
	refreshRuntimeConfig,
	setThemeAppearanceFallback,
	useRuntimeConfig,
} from "./lib/runtime-config";
import {
	getPreloadedServerDetail,
	loadServerDetail,
	preloadServerDetail,
} from "./lib/server-detail-preload";
import { safeLocalStorage } from "./lib/storage";
import { cn } from "./lib/utils";
import ErrorPage from "./pages/ErrorPage";
import Server from "./pages/Server";

const loadNotFound = () => import("./pages/NotFound");
const loadLatencyMatrix = () => import("./pages/LatencyMatrix");
const loadSubscriptions = () => import("./pages/Subscriptions");
function ServerDetail({
	configurationLoading,
	resetKey,
}: {
	configurationLoading: boolean;
	resetKey: string;
}) {
	const { t } = useTranslation();
	if (configurationLoading) return <ServerDetailPageLoading />;
	// 已完成预加载时直接渲染，避免 lazy 首次读取已兑现 Promise 仍短暂挂起。
	return (
		<RetryableLazy
			load={loadServerDetail}
			getPreloaded={getPreloadedServerDetail}
			componentProps={{}}
			fallback={<ServerDetailPageLoading />}
			title={t("error.detailPageFailed")}
			resetKey={resetKey}
		/>
	);
}

// Route checker component
const RouteChecker: React.FC = () => {
	return <MainApp />;
};

const toError = (error: unknown) => {
	if (!error) return null;
	return error instanceof Error ? error : new Error(String(error));
};

const MainApp: React.FC = () => {
	const { pathname } = useLocation();
	const {
		data: settingData,
		error,
		isPending: settingsPending,
	} = useQuery({
		queryKey: ["setting"],
		queryFn: () => fetchSetting(),
		refetchOnMount: true,
		refetchOnWindowFocus: true,
		retry: false,
	});
	const { t, i18n } = useTranslation();
	const { setTheme } = useTheme();
	const customCode = settingData?.data?.config?.custom_code ?? "";
	const rawThemeConfig = settingData?.data?.config?.theme_config;
	const [initialization, setInitialization] = useState<{
		code: string;
		status: "loading" | "ready" | "error";
		error?: Error;
	}>({ code: "", status: "loading" });
	const { forceTheme, mobileBackgroundImage: customMobileBackgroundImage } =
		useRuntimeConfig();
	const { backgroundImage: customBackgroundImage } = useBackground();

	useEffect(() => {
		if (rawThemeConfig) {
			setThemeAppearanceFallback(mergeThemeConfig(rawThemeConfig).appearance);
		} else {
			setThemeAppearanceFallback(null);
		}
		return () => setThemeAppearanceFallback(null);
	}, [rawThemeConfig]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once per page
	useEffect(() => {
		pageRendered();
	}, [pathname]);

	useEffect(() => {
		// Preloading is optional; lazy routing retains its normal error boundary.
		preloadServerDetail();
		const timer = setTimeout(() => {
			void preloadComponent(loadLatencyMatrix);
			void preloadComponent(loadSubscriptions);
		}, 1500);
		return () => clearTimeout(timer);
	}, []);

	useEffect(() => {
		if (settingsPending) return;
		const controller = new AbortController();
		let cleanup: (() => void) | undefined;
		setInitialization({ code: customCode, status: "loading" });
		const initialize = async () => {
			try {
				cleanup = await InjectContext(customCode, {
					signal: controller.signal,
				});
				if (controller.signal.aborted) {
					cleanup?.();
					return;
				}
				refreshRuntimeConfig();
				setInitialization({ code: customCode, status: "ready" });
			} catch (error) {
				if (!controller.signal.aborted) {
					refreshRuntimeConfig();
					setInitialization({
						code: customCode,
						status: "error",
						error:
							toError(error) ?? new Error("Custom code initialization failed"),
					});
				}
			}
		};
		void initialize();
		return () => {
			controller.abort();
			cleanup?.();
		};
	}, [customCode, settingsPending]);

	const language = settingData?.data?.config?.language;
	useEffect(() => {
		const savedLanguage = safeLocalStorage.getItem("language");
		if (language && !savedLanguage)
			void Promise.resolve(i18n.changeLanguage(language)).catch(
				() => undefined,
			);
	}, [language, i18n]);

	useEffect(() => {
		if (forceTheme === "dark" || forceTheme === "light") {
			setTheme(forceTheme);
		}
	}, [forceTheme, setTheme]);

	useEffect(() => {
		void restoreOwnWallpaper().then((found) => {
			if (found) refreshRuntimeConfig();
		});
	}, []);

	// Visitors who never picked a theme get the one that suits the wallpaper.
	const wide = useMediaQuery("(min-width: 640px)");
	const tone = toneOf(
		wide
			? customBackgroundImage
			: customMobileBackgroundImage || customBackgroundImage,
	);
	useEffect(() => {
		if (!tone || forceTheme || safeLocalStorage.getItem("vite-ui-theme"))
			return;
		setTheme(tone);
		safeLocalStorage.removeItem("vite-ui-theme");
	}, [tone, forceTheme, setTheme]);

	const initialBackendError = !settingData ? toError(error) : null;

	const configurationLoading =
		settingsPending ||
		initialization.code !== customCode ||
		initialization.status === "loading";

	return (
		<ErrorBoundary>
			<ThemeCustomProvider rawConfig={rawThemeConfig}>
				{initialization.status === "error" && (
					<div role="alert">
						Custom code initialization failed: {initialization.error?.message}
					</div>
				)}
				{/* 固定定位的背景层 */}
				<WallpaperLayer
					image={customBackgroundImage}
					mobileImage={customMobileBackgroundImage}
				/>
				<div
					className={cn("app-shell flex w-full flex-col", {
						"bg-background": !customBackgroundImage,
					})}
				>
					<main className="flex z-20 min-h-0 flex-1 flex-col gap-4 p-3.5 pb-20 sm:p-4 sm:pb-8 md:p-10 md:pt-8">
						<RefreshToast />
						<Header configurationLoading={configurationLoading} />
						<DashCommand />
						<LocalErrorBoundary resetKey={pathname} allowReload>
							<Routes>
								<Route
									path="/"
									element={
										<Server
											backendError={initialBackendError}
											configurationLoading={configurationLoading}
										/>
									}
								/>
								<Route
									path="/server/:id"
									element={
										<ServerDetail
											configurationLoading={configurationLoading}
											resetKey={pathname}
										/>
									}
								/>
								<Route
									path="/latency"
									element={
										<RetryableLazy
											load={loadLatencyMatrix}
											componentProps={{}}
											fallback={<PageSkeleton />}
											title={t("latencyMatrix.title", "全节点延迟与稳定性总览")}
											resetKey={pathname}
										/>
									}
								/>
								<Route
									path="/subscriptions"
									element={
										<RetryableLazy
											load={loadSubscriptions}
											componentProps={{}}
											fallback={<PageSkeleton />}
											title={t("subscriptions.navLabel", "订阅")}
											resetKey={pathname}
										/>
									}
								/>
								<Route path="/error" element={<ErrorPage />} />
								<Route
									path="*"
									element={
										<RetryableLazy
											load={loadNotFound}
											componentProps={{}}
											fallback={null}
											resetKey={pathname}
										/>
									}
								/>
							</Routes>
						</LocalErrorBoundary>
						<Footer />
					</main>
				</div>
				<ThemeCustomOverlay />
			</ThemeCustomProvider>
		</ErrorBoundary>
	);
};

// Main App wrapper with router
const App: React.FC = () => {
	return (
		<Router basename={import.meta.env.BASE_URL}>
			<RouteChecker />
		</Router>
	);
};

export default App;
