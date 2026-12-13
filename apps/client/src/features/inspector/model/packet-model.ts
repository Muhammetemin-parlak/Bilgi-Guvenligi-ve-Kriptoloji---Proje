/**
 * Public barrel for the inspector packet model.
 *
 * Keep this file free of UI framework imports, icon packages and path
 * aliases so the Node test runner can load it directly with
 * `--experimental-strip-types`.
 * Everything it re-exports lives in `./` and only depends on relative
 * `.ts` modules plus type-only protocol imports.
 */
export {
	AES_ENGINE_LABELS,
	KEY_EXCHANGE_SPECS,
} from "../../../lib/crypto-labels.ts";
export {
	bytesToBase64,
	bytesToHex,
	computePkcs7Padding,
	deriveDeterministicBytes,
	deriveMockSessionKeyHex,
	formatHexGroups,
	simulateCiphertextTamper,
} from "./crypto-sim.ts";
export {
	buildHandshakePackets,
	buildMessagePacket,
	buildRoomPacketStream,
	buildTransferPacket,
} from "./packet-builders.ts";
export {
	computeStreamStats,
	filterPackets,
	getWiresharkFilterFromWsUrl,
} from "./stream-utils.ts";
export type {
	CbcBlockInfo,
	InspectorPacket,
	InspectorTab,
	KeyExchangeSpec,
	PacketDirection,
	PacketKind,
	StreamFilter,
	StreamStats,
	TamperSimulationResult,
} from "./types.ts";
export {
	type WireFrameMapperOptions,
	wireFrameToInspectorPacket,
} from "./wire-frame-mapper.ts";
