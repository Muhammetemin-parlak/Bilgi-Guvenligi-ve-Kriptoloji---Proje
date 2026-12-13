import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	createEmptySearchFilters,
	hasActiveSearchFilters,
	matchesSearchFilters,
	parseInlineTokens,
	type SearchTimelineEntry,
	scoreSearchRelevance,
} from "../features/chat/search/search-filters.ts";

function localTimestamp(
	year: number,
	month: number,
	day: number,
	hour = 12,
	minute = 0,
): number {
	return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

function makeMessage(
	id: string,
	fromName: string,
	text: string,
	timestamp: number,
	mode: "SECURE" | "INSECURE" = "SECURE",
): SearchTimelineEntry {
	return {
		kind: "message",
		id,
		timestamp,
		item: {
			id,
			roomId: "room-1",
			from: `client-${fromName.toLowerCase()}`,
			fromName,
			mode,
			text,
			timestamp,
			status: "sent",
		},
	};
}

function makeTransfer(
	transferId: string,
	fromName: string,
	fileName: string,
	mimeType: string,
	timestamp: number,
	mode: "SECURE" | "INSECURE" = "SECURE",
): SearchTimelineEntry {
	return {
		kind: "transfer",
		id: transferId,
		timestamp,
		item: {
			transferId,
			roomId: "room-1",
			from: `client-${fromName.toLowerCase()}`,
			fromName,
			fileName,
			mimeType,
			sizeBytes: 4096,
			sha256: "abc123",
			mode,
			direction: "upload",
			status: "completed",
			progress: 100,
			timestamp,
		},
	};
}

describe("search-filters", () => {
	it("creates independent empty filter objects and tracks active state", () => {
		const a = createEmptySearchFilters();
		const b = createEmptySearchFilters();

		a.from.push("Ayşe");
		a.has.push("image");

		assert.equal(b.from.length, 0);
		assert.equal(b.has.length, 0);
		assert.equal(hasActiveSearchFilters(a), true);
		assert.equal(hasActiveSearchFilters(b), false);
	});

	it("matches any selected sender in multi-user from filters", () => {
		const ts = localTimestamp(2026, 4, 15);
		const ayseMsg = makeMessage("m1", "Ayşe", "Merhaba ekip", ts);
		const mehmetMsg = makeMessage("m2", "Mehmet", "Sunum hazır", ts);
		const keremMsg = makeMessage("m3", "Kerem", "Yoldayım", ts);

		const filters = createEmptySearchFilters();
		filters.from = ["Ayşe", "Mehmet"];

		assert.equal(matchesSearchFilters(ayseMsg, "", filters, "all"), true);
		assert.equal(matchesSearchFilters(mehmetMsg, "", filters, "all"), true);
		assert.equal(matchesSearchFilters(keremMsg, "", filters, "all"), false);
	});

	it("matches multi-type has filters including image, video, sound, file, and link", () => {
		const ts = localTimestamp(2026, 4, 15);
		const imgFile = makeTransfer("t1", "Ayşe", "ekran.png", "image/png", ts);
		const vidFile = makeTransfer("t2", "Ayşe", "demo.mp4", "video/mp4", ts);
		const audioFile = makeTransfer("t3", "Ayşe", "kayit.mp3", "audio/mpeg", ts);
		const docFile = makeTransfer(
			"t4",
			"Ayşe",
			"rapor.pdf",
			"application/pdf",
			ts,
		);
		const linkMsg = makeMessage(
			"m4",
			"Ayşe",
			"Dokümantasyon: https://example.com/spec",
			ts,
		);
		const plainMsg = makeMessage("m5", "Ayşe", "Bağlantı içermeyen metin", ts);

		const imgOrLink = createEmptySearchFilters();
		imgOrLink.has = ["image", "link"];

		assert.equal(matchesSearchFilters(imgFile, "", imgOrLink, "all"), true);
		assert.equal(matchesSearchFilters(linkMsg, "", imgOrLink, "all"), true);
		assert.equal(matchesSearchFilters(vidFile, "", imgOrLink, "all"), false);
		assert.equal(matchesSearchFilters(plainMsg, "", imgOrLink, "all"), false);

		const soundFilter = createEmptySearchFilters();
		soundFilter.has = ["sound"];
		assert.equal(matchesSearchFilters(audioFile, "", soundFilter, "all"), true);
		assert.equal(matchesSearchFilters(docFile, "", soundFilter, "all"), false);

		const fileFilter = createEmptySearchFilters();
		fileFilter.has = ["file"];
		assert.equal(matchesSearchFilters(docFile, "", fileFilter, "all"), true);
		assert.equal(matchesSearchFilters(linkMsg, "", fileFilter, "all"), false);

		const videoFilter = createEmptySearchFilters();
		videoFilter.has = ["video"];
		assert.equal(matchesSearchFilters(vidFile, "", videoFilter, "all"), true);
	});

	it("evaluates before, during, and after date boundaries and rejects invalid dates", () => {
		const day14Late = localTimestamp(2026, 4, 14, 23, 55);
		const day15Morning = localTimestamp(2026, 4, 15, 8, 30);
		const day15Evening = localTimestamp(2026, 4, 15, 22, 15);
		const day16Early = localTimestamp(2026, 4, 16, 0, 5);

		const m14 = makeMessage("m14", "Ayşe", "dün", day14Late);
		const m15a = makeMessage("m15a", "Ayşe", "bugün sabah", day15Morning);
		const m15b = makeMessage("m15b", "Ayşe", "bugün akşam", day15Evening);
		const m16 = makeMessage("m16", "Ayşe", "yarın", day16Early);

		const duringFilters = createEmptySearchFilters();
		duringFilters.during = "2026-04-15";
		assert.equal(matchesSearchFilters(m14, "", duringFilters, "all"), false);
		assert.equal(matchesSearchFilters(m15a, "", duringFilters, "all"), true);
		assert.equal(matchesSearchFilters(m15b, "", duringFilters, "all"), true);
		assert.equal(matchesSearchFilters(m16, "", duringFilters, "all"), false);

		const rangeFilters = createEmptySearchFilters();
		rangeFilters.after = "2026-04-14";
		rangeFilters.before = "2026-04-16";
		assert.equal(matchesSearchFilters(m14, "", rangeFilters, "all"), false);
		assert.equal(matchesSearchFilters(m15a, "", rangeFilters, "all"), true);
		assert.equal(matchesSearchFilters(m16, "", rangeFilters, "all"), false);

		const invalidFilters = createEmptySearchFilters();
		invalidFilters.during = "2026-02-31";
		assert.equal(matchesSearchFilters(m15a, "", invalidFilters, "all"), false);
	});

	it("parses mixed Turkish and English inline tokens without mutating base filters", () => {
		const base = createEmptySearchFilters();
		base.from = ["Yiğit"];

		const parsed = parseInlineTokens(
			'gönderen:"Ahmet Yılmaz" içerir:resim has:link önce:2026-04-20 kyber anahtar',
			base,
		);

		assert.deepEqual(base.from, ["Yiğit"]);
		assert.deepEqual(parsed.effective.from, ["Yiğit", "Ahmet Yılmaz"]);
		assert.deepEqual(parsed.effective.has, ["image", "link"]);
		assert.equal(parsed.effective.before, "2026-04-20");
		assert.equal(parsed.textQuery, "kyber anahtar");
	});

	it("applies security filter and ranks exact relevance matches higher", () => {
		const ts1 = localTimestamp(2026, 4, 15, 10, 0);
		const ts2 = localTimestamp(2026, 4, 15, 11, 0);
		const exactMsg = makeMessage("m1", "Ayşe", "kyber", ts1, "SECURE");
		const looseMsg = makeMessage(
			"m2",
			"Mehmet",
			"bu mesajda kyber768 test edildi",
			ts2,
			"INSECURE",
		);
		const filters = createEmptySearchFilters();

		assert.equal(
			matchesSearchFilters(exactMsg, "kyber", filters, "secure"),
			true,
		);
		assert.equal(
			matchesSearchFilters(looseMsg, "kyber", filters, "secure"),
			false,
		);

		const exactScore = scoreSearchRelevance(exactMsg, "kyber", filters);
		const looseScore = scoreSearchRelevance(looseMsg, "kyber", filters);
		assert.ok(exactScore > looseScore);
	});
});
