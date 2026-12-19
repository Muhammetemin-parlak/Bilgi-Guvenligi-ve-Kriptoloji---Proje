import {
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	redirect,
	useNavigate,
} from "@tanstack/react-router";
import { AppShell } from "@/app/AppShell";
import { Button, EmptyState } from "@/components/ui";
import { LandingPage } from "@/features/landing";
import { isSetupComplete } from "@/features/session";
import { SetupPage } from "@/features/setup";
import kuytuIconDark from "@/public/kuytu-icon-dark.svg";
import { LobbyRouteView } from "./LobbyRouteView";
import { RoomRouteView } from "./RoomRouteView";

function NotFoundView() {
	const navigate = useNavigate();
	return (
		<div className="flex h-screen w-screen items-center justify-center bg-background p-8">
			<EmptyState
				className="[&>div:first-child]:!rounded-none [&>div:first-child]:!border-0 [&>div:first-child]:!bg-transparent"
				icon={
					<img
						src={kuytuIconDark}
						alt=""
						aria-hidden="true"
						className="block size-12"
					/>
				}
				title="Sayfa bulunamadı"
				description="Aradığınız sayfa mevcut değil veya taşınmış olabilir."
				label="Sayfa bulunamadı"
				action={
					<Button
						type="button"
						variant="primary"
						onClick={() => void navigate({ to: "/" })}
					>
						<span>Ana Sayfaya Dön</span>
					</Button>
				}
			/>
		</div>
	);
}

const rootRoute = createRootRoute({
	component: () => <Outlet />,
	notFoundComponent: NotFoundView,
});

const landingRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/",
	component: LandingPage,
});

interface SetupSearch {
	redirect?: string;
}

const setupRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/setup",
	validateSearch: (search: Record<string, unknown>): SetupSearch => {
		const raw = typeof search.redirect === "string" ? search.redirect : "";
		return raw.startsWith("/") && !raw.startsWith("//")
			? { redirect: raw }
			: {};
	},
	component: SetupPage,
});

const workspaceLayoutRoute = createRoute({
	getParentRoute: () => rootRoute,
	id: "workspace",
	component: AppShell,
});

const roomsIndexRoute = createRoute({
	getParentRoute: () => workspaceLayoutRoute,
	path: "/rooms",
	beforeLoad: () => {
		if (!isSetupComplete()) {
			throw redirect({ to: "/setup", search: { redirect: "/rooms" } });
		}
	},
	component: LobbyRouteView,
});

interface RoomSearch {
	code?: string;
}

const roomRoute = createRoute({
	getParentRoute: () => workspaceLayoutRoute,
	path: "/rooms/$roomId",
	validateSearch: (search: Record<string, unknown>): RoomSearch => {
		// The default search parser turns numeric-looking codes into numbers.
		const raw = search.code;
		const code =
			typeof raw === "number"
				? String(raw)
				: typeof raw === "string"
					? raw
					: "";
		return code.length > 0 ? { code } : {};
	},
	component: RoomRouteView,
});

const routeTree = rootRoute.addChildren([
	landingRoute,
	setupRoute,
	workspaceLayoutRoute.addChildren([roomsIndexRoute, roomRoute]),
]);

export const router = createRouter({
	routeTree,
	defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
