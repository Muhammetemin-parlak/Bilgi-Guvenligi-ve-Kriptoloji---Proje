import { PROTOCOL_VERSION } from "@kripto/protocol";
import { WebSocketServer } from "ws";

export interface RelayServerOptions {
	host?: string;
	port?: number;
}

export function createRelayServer(options: RelayServerOptions = {}) {
	const host = options.host ?? "0.0.0.0";
	const port = options.port ?? 3001;

	const wss = new WebSocketServer({ host, port });

	wss.on("connection", (socket, request) => {
		const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
		const clientId = url.searchParams.get("clientId") ?? "anonymous";

		console.log(`[server] istemci bağlandı: clientId=${clientId} (v${PROTOCOL_VERSION})`);

		socket.on("close", () => {
			console.log(`[server] istemci ayrıldı: clientId=${clientId}`);
		});
	});

	return {
		wss,
		close: () =>
			new Promise<void>((resolve, reject) => {
				wss.close((err) => (err ? reject(err) : resolve()));
			}),
	};
}
