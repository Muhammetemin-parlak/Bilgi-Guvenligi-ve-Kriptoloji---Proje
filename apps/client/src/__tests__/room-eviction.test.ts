import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldFlagMemberEviction } from "../features/rooms/lib/room-eviction.ts";

describe("shouldFlagMemberEviction", () => {
	it("flags eviction when the synced joined user is missing from members", () => {
		assert.equal(
			shouldFlagMemberEviction({
				roomId: "oda-1",
				members: [{ clientId: "owner-1" }],
				clientId: "guest-1",
				relaySyncedRoomId: "oda-1",
				joinedRoomIds: ["oda-1"],
			}),
			true,
		);
	});

	it("matches strictly by clientId even when another member shares the same name", () => {
		assert.equal(
			shouldFlagMemberEviction({
				roomId: "oda-1",
				members: [
					{ clientId: "owner-1", name: "Yiğit" } as { clientId: string },
				],
				clientId: "guest-1",
				relaySyncedRoomId: "oda-1",
				joinedRoomIds: ["oda-1"],
			}),
			true,
		);
	});

	it("returns false when the active user is still present in members", () => {
		assert.equal(
			shouldFlagMemberEviction({
				roomId: "oda-1",
				members: [{ clientId: "owner-1" }, { clientId: "guest-1" }],
				clientId: "guest-1",
				relaySyncedRoomId: "oda-1",
				joinedRoomIds: ["oda-1"],
			}),
			false,
		);
	});

	it("returns false when the room is not synced or already left locally", () => {
		assert.equal(
			shouldFlagMemberEviction({
				roomId: "oda-1",
				members: [{ clientId: "owner-1" }],
				clientId: "guest-1",
				relaySyncedRoomId: null,
				joinedRoomIds: ["oda-1"],
			}),
			false,
		);
		assert.equal(
			shouldFlagMemberEviction({
				roomId: "oda-1",
				members: [{ clientId: "owner-1" }],
				clientId: "guest-1",
				relaySyncedRoomId: "oda-1",
				joinedRoomIds: [],
			}),
			false,
		);
	});

	it("returns false while eviction detection is suppressed for room switching", () => {
		assert.equal(
			shouldFlagMemberEviction({
				roomId: "oda-1",
				members: [{ clientId: "owner-1" }],
				clientId: "guest-1",
				relaySyncedRoomId: "oda-1",
				joinedRoomIds: ["oda-1"],
				isEvictionSuppressed: true,
			}),
			false,
		);
	});

	it("gives ban precedence over kick when clientId is already in bannedClientIds", () => {
		assert.equal(
			shouldFlagMemberEviction({
				roomId: "oda-1",
				members: [{ clientId: "owner-1" }],
				clientId: "guest-1",
				relaySyncedRoomId: "oda-1",
				joinedRoomIds: ["oda-1"],
				bannedClientIds: ["guest-1"],
			}),
			false,
		);
	});
});
