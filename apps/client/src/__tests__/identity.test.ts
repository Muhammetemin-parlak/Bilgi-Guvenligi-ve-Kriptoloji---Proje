import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	isCurrentUserRoomFounder,
	isMemberRoomFounder,
	isRoomFounder,
	isSelfClientId,
	isSelfMember,
	resolveClientDisplayName,
} from "../features/session/lib/identity.ts";

describe("session identity helpers", () => {
	it("resolves self client IDs against the active session", () => {
		assert.equal(isSelfClientId(undefined, "client-123"), false);
		assert.equal(isSelfClientId("", "client-123"), false);
		assert.equal(isSelfClientId("self", "client-123"), true);
		assert.equal(isSelfClientId("client-123", "client-123"), true);
		assert.equal(isSelfClientId("client-999", "client-123"), false);
	});

	it("identifies self members by clientId or trimmed displayName", () => {
		const session = { clientId: "client-abc", displayName: "  Yiğit  " };
		assert.equal(
			isSelfMember({ clientId: "client-abc", name: "Başka İsim" }, session),
			true,
		);
		assert.equal(
			isSelfMember({ clientId: "self", name: "Başka İsim" }, session),
			true,
		);
		assert.equal(
			isSelfMember({ clientId: "client-other", name: "Yiğit" }, session),
			true,
		);
		assert.equal(
			isSelfMember({ clientId: "client-ayse", name: "Ayşe" }, session),
			false,
		);
		assert.equal(
			isSelfMember(
				{ clientId: "client-ayse", name: "Ayşe" },
				{ clientId: "client-abc", displayName: "   " },
			),
			false,
		);
	});

	it("uses the current profile name for self messages and members", () => {
		assert.equal(
			resolveClientDisplayName(
				"client-abc",
				"Yiğit",
				"client-abc",
				"  Yeni Ad  ",
			),
			"Yeni Ad",
		);
		assert.equal(
			resolveClientDisplayName("client-ayse", "Ayşe", "client-abc", "Yeni Ad"),
			"Ayşe",
		);
	});

	it("checks whether the current active user is the room founder", () => {
		assert.equal(
			isCurrentUserRoomFounder({ ownerId: "client-123" }, "client-123"),
			true,
		);
		assert.equal(
			isCurrentUserRoomFounder({ ownerId: "self" }, "client-123"),
			true,
		);
		assert.equal(
			isCurrentUserRoomFounder({ ownerId: "client-ayse" }, "client-123"),
			false,
		);
	});

	it("checks whether a listed room member is the room founder", () => {
		assert.equal(
			isMemberRoomFounder(
				{ ownerId: "client-ayse" },
				"client-ayse",
				"client-123",
			),
			true,
		);
		assert.equal(
			isMemberRoomFounder({ ownerId: "self" }, "client-123", "client-123"),
			true,
		);
		assert.equal(
			isMemberRoomFounder({ ownerId: "self" }, "client-ayse", "client-123"),
			false,
		);
	});

	it("resolves room founder compatibility helper", () => {
		assert.equal(isRoomFounder({ ownerId: "client-123" }, "client-123"), true);
		assert.equal(isRoomFounder({ ownerId: "self" }, "self"), true);
		assert.equal(isRoomFounder({ ownerId: "self" }, "client-ayse"), false);
		assert.equal(
			isRoomFounder({ ownerId: "self" }, "client-123", "client-123"),
			true,
		);
	});
});
