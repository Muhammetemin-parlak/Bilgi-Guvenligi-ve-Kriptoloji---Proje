import { RouterProvider } from "@tanstack/react-router";
import { useEffect } from "react";
import { router } from "@/routes/router";
import { startRelayBridge } from "./relay-bridge";

export function App() {
	useEffect(() => {
		return startRelayBridge();
	}, []);

	return <RouterProvider router={router} />;
}
