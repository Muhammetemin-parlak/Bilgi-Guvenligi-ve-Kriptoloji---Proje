import { PROTOCOL_VERSION } from "@kripto/protocol";
import { createRelayServer } from "./server.ts";

const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 3001);

const server = createRelayServer({ host, port });

server.wss.on("listening", () => {
	console.log(
		`[server] Aktarım sunucusu dinliyor: ws://${host}:${port} (protocol v${PROTOCOL_VERSION})`,
	);
});
