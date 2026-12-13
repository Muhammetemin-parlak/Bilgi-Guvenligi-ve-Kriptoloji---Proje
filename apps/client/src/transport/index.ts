import {
	type RelayClientAdapter,
	setRelayAdapterFactory,
} from "./relay-adapter.ts";
import {
	WsRelayAdapter,
	type WsRelayAdapterOptions,
} from "./ws-relay-adapter.ts";

export * from "./crypto-bridge.ts";
export * from "./file-transfer-service.ts";
export * from "./parsers.ts";
export * from "./relay-adapter.ts";
export * from "./rpc-socket.ts";
export * from "./wire-frame-store.ts";
export * from "./ws-relay-adapter.ts";

export function createRelayAdapter(
	options: WsRelayAdapterOptions = {},
): RelayClientAdapter {
	return new WsRelayAdapter(options);
}

setRelayAdapterFactory(() => createRelayAdapter());
