import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Header, { RefreshToast } from "@/components/Header";
import { ThemeProvider } from "@/components/ThemeProvider";
import { CommandProvider } from "@/context/command-provider";
import { ApiError } from "@/lib/http";
import { createSettingResponse } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/utils";

const headerMocks = vi.hoisted(() => ({
	backgroundImage: undefined as string | undefined,
	connected: true,
	fetchLoginUser: vi.fn(),
	fetchSetting: vi.fn(),
	lastData: null as { now: number; online?: number; servers: [] } | null,
	needReconnect: false,
	setNeedReconnect: vi.fn(),
	updateBackground: vi.fn(),
}));

vi.mock("@/hooks/use-background", () => ({
	useBackground: () => ({
		backgroundImage: headerMocks.backgroundImage,
		updateBackground: headerMocks.updateBackground,
	}),
}));

vi.mock("@/hooks/use-websocket-context", () => ({
	useWebSocketContext: () => ({
		connected: headerMocks.connected,
		lastData: headerMocks.lastData,
		needReconnect: headerMocks.needReconnect,
		setNeedReconnect: headerMocks.setNeedReconnect,
	}),
}));

vi.mock("@/lib/nezha-api", () => ({
	fetchLoginUser: headerMocks.fetchLoginUser,
	fetchSetting: headerMocks.fetchSetting,
	getCsrfToken: () => "",
}));

function settingResponse(siteName = "Nezha") {
	return {
		...createSettingResponse(),
		data: {
			...createSettingResponse().data,
			config: {
				...createSettingResponse().data.config,
				site_name: siteName,
			},
		},
	};
}

function loginResponse() {
	return {
		success: true,
		data: {
			id: 1,
			username: "admin",
			password: "",
			created_at: "2025-01-01T00:00:00.000Z",
			updated_at: "2025-01-01T00:00:00.000Z",
		},
	};
}

function LocationProbe() {
	const location = useLocation();
	return <p>{location.pathname}</p>;
}

function renderHeader(route = "/server/1", client = createTestQueryClient()) {
	return render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[route]}>
				<ThemeProvider storageKey="header-theme-test">
					<CommandProvider>
						<Header />
						<LocationProbe />
					</CommandProvider>
				</ThemeProvider>
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

function renderInRouter(ui: ReactElement) {
	return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("Header", () => {
	beforeEach(() => {
		headerMocks.backgroundImage = undefined;
		headerMocks.connected = true;
		headerMocks.fetchLoginUser.mockReset();
		headerMocks.fetchSetting.mockReset();
		headerMocks.lastData = {
			now: Date.parse("2025-01-01T00:00:20.000Z"),
			online: 4,
			servers: [],
		};
		headerMocks.needReconnect = false;
		headerMocks.setNeedReconnect.mockReset();
		headerMocks.updateBackground.mockReset();
		Object.assign(window, {
			CustomBackgroundImage: "",
			CustomDesc: "",
			CustomLinks: "",
			CustomLogo: "",
			CustomMobileBackgroundImage: "",
		});
		headerMocks.fetchSetting.mockResolvedValue(settingResponse());
		headerMocks.fetchLoginUser.mockRejectedValue(new Error("anonymous"));
	});

	it("uses branding skeletons until settings arrive", async () => {
		let resolveSettings!: (value: ReturnType<typeof settingResponse>) => void;
		headerMocks.fetchSetting.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveSettings = resolve;
				}),
		);
		const { container } = renderHeader();
		expect(screen.queryByAltText("apple-touch-icon")).not.toBeInTheDocument();
		expect(screen.queryByText("NEZHA")).not.toBeInTheDocument();
		expect(
			container.querySelector("[aria-busy='true'] .header-logo img"),
		).toBeNull();
		expect(
			container.querySelector("[aria-busy='true'] .header-logo > div"),
		).toBeInTheDocument();
		await act(async () => resolveSettings(settingResponse("Status Hub")));
		expect(await screen.findByText("Status Hub")).toBeInTheDocument();
		expect(screen.getByAltText("apple-touch-icon")).toBeInTheDocument();
		expect(container.querySelector("[aria-busy='true']")).toBeNull();
	});

	it("renders configured site identity, custom links, online count, and dashboard state", async () => {
		const user = userEvent.setup();
		Object.assign(window, {
			CustomDesc: "edge status",
			CustomLinks: JSON.stringify([
				{ link: "https://example.test", name: "Docs" },
			]),
			CustomLogo: "/logo.png",
		});
		Object.defineProperty(document, "cookie", {
			configurable: true,
			value: "session=1",
		});
		sessionStorage.setItem("selectedGroup", "Edge");
		headerMocks.fetchSetting.mockResolvedValue(settingResponse("Status Hub"));
		headerMocks.fetchLoginUser.mockResolvedValue(loginResponse());

		renderHeader();

		const siteName = await screen.findByText("Status Hub");
		expect(screen.getByText("edge status")).toBeInTheDocument();
		expect(screen.getByAltText("apple-touch-icon")).toHaveAttribute(
			"src",
			"/logo.png",
		);
		expect(screen.getAllByRole("link", { name: "Docs" })).toHaveLength(2);
		expect(await screen.findAllByText("dashboard")).toHaveLength(2);
		expect(screen.getByText("online").closest("button")).toHaveTextContent("4");
		expect(screen.getByText("online")).toBeInTheDocument();

		await waitFor(() => {
			expect(document.title).toBe("Status Hub");
		});
		expect(document.querySelector("link[rel='shortcut icon']")).toHaveAttribute(
			"href",
			"/logo.png",
		);

		await user.click(siteName);

		expect(sessionStorage.getItem("selectedGroup")).toBeNull();
		expect(screen.getByText("/")).toBeInTheDocument();
	});

	it("does not refresh on transient profile failures but refreshes on explicit sign-out", async () => {
		const client = createTestQueryClient();
		headerMocks.fetchLoginUser.mockResolvedValue(loginResponse());
		renderHeader("/", client);
		await waitFor(() =>
			expect(screen.getAllByText("dashboard")).toHaveLength(2),
		);
		for (const error of [
			new TypeError("offline"),
			new ApiError("unavailable", 503, null),
		]) {
			headerMocks.fetchLoginUser.mockRejectedValue(error);
			await act(async () => {
				await client.refetchQueries({ queryKey: ["login-user"] });
			});
			await waitFor(() =>
				expect(client.getQueryState(["login-user"])?.status).toBe("error"),
			);
			expect(screen.getAllByText("dashboard")).toHaveLength(2);
			expect(headerMocks.setNeedReconnect).not.toHaveBeenCalled();
		}
		headerMocks.fetchLoginUser.mockRejectedValue(
			new ApiError("unauthorized", 401, null),
		);
		await act(async () => {
			await client.refetchQueries({ queryKey: ["login-user"] });
		});
		await waitFor(() =>
			expect(headerMocks.setNeedReconnect).toHaveBeenCalledWith(true),
		);
	});

	it("uses the offline display and login links when websocket and auth are unavailable", async () => {
		headerMocks.connected = false;

		const { container } = renderHeader();

		expect(await screen.findAllByText("login")).toHaveLength(2);
		expect(screen.getByText("offline")).toBeInTheDocument();
		expect(
			container.querySelector("[data-visible='true']"),
		).toBeInTheDocument();
	});

	it("ignores invalid custom links instead of crashing", async () => {
		Object.assign(window, {
			CustomLinks: "{bad-json",
		});

		renderHeader();

		expect(await screen.findByText("Nezha")).toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: "Docs" }),
		).not.toBeInTheDocument();
	});

	it("updates custom identity and links after configuration changes", async () => {
		renderHeader();
		await screen.findByText("Nezha");
		act(() => {
			window.CustomLogo = "/late-logo.svg";
			window.CustomDesc = "Updated fleet";
			window.CustomLinks = JSON.stringify([
				{ name: "Status help", link: "/help" },
			]);
		});
		expect(screen.getByAltText("apple-touch-icon")).toHaveAttribute(
			"src",
			"/late-logo.svg",
		);
		expect(screen.getByText("Updated fleet")).toBeInTheDocument();
		expect(screen.getAllByRole("link", { name: "Status help" })).toHaveLength(
			2,
		);
		expect(document.querySelector("link[rel='shortcut icon']")).toHaveAttribute(
			"href",
			"/late-logo.svg",
		);
	});

	it("lets only an admin change the wallpaper, for each kind of screen", async () => {
		const user = userEvent.setup();
		const visitor = renderHeader("/");
		await screen.findAllByText("login");
		expect(
			screen.queryByRole("button", { name: "换壁纸" }),
		).not.toBeInTheDocument();
		visitor.unmount();

		const fetchMock = vi.fn(
			async (_url: string, _init: RequestInit) =>
				new Response(JSON.stringify({ success: true })),
		);
		vi.stubGlobal("fetch", fetchMock);
		headerMocks.fetchLoginUser.mockResolvedValue(loginResponse());
		renderHeader("/");
		await user.click(await screen.findByRole("button", { name: "换壁纸" }));
		await user.click(screen.getByRole("button", { name: "手机" }));
		await user.click(screen.getByRole("button", { name: "极光" }));
		expect(await screen.findByText(/已保存/)).toBeInTheDocument();
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe("/api/v1/setting/wallpaper");
		expect(JSON.parse(String(init.body))).toEqual({
			slot: "mobile",
			url: "/wallpapers/aurora.svg",
		});
		vi.unstubAllGlobals();
	});
	it("shows the overview on the home page only", async () => {
		const home = renderHeader("/");
		expect(await screen.findByText(/overview/)).toBeInTheDocument();
		home.unmount();
		renderHeader("/latency");
		await screen.findByText("Nezha");
		expect(screen.queryByText(/overview/)).not.toBeInTheDocument();
	});
});

describe("RefreshToast", () => {
	beforeEach(() => {
		headerMocks.needReconnect = false;
	});

	it("owns one refresh timer and cancels it on dismissal or unmount", () => {
		vi.useFakeTimers();
		headerMocks.needReconnect = true;
		const view = renderInRouter(<RefreshToast />);
		expect(vi.getTimerCount()).toBe(1);
		view.rerender(
			<MemoryRouter>
				<RefreshToast />
			</MemoryRouter>,
		);
		expect(vi.getTimerCount()).toBe(1);
		headerMocks.needReconnect = false;
		view.rerender(
			<MemoryRouter>
				<RefreshToast />
			</MemoryRouter>,
		);
		expect(vi.getTimerCount()).toBe(0);
		headerMocks.needReconnect = true;
		view.rerender(
			<MemoryRouter>
				<RefreshToast />
			</MemoryRouter>,
		);
		view.unmount();
		expect(vi.getTimerCount()).toBe(0);
	});

	it("renders only while reconnect refresh is needed", () => {
		vi.useFakeTimers();
		sessionStorage.setItem("needRefresh", "true");

		const { container, rerender } = renderInRouter(<RefreshToast />);

		expect(container).toBeEmptyDOMElement();

		headerMocks.needReconnect = true;
		rerender(
			<MemoryRouter>
				<RefreshToast />
			</MemoryRouter>,
		);

		expect(screen.getByText("refreshing...")).toBeInTheDocument();
		expect(sessionStorage.getItem("needRefresh")).toBeNull();
	});
});
