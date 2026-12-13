import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	createSlugId,
	formatDayDividerLabel,
	formatFileSize,
	formatShortDate,
	formatTime,
	generateJoinCode,
	getLocalDayKey,
} from "../lib/formatters.ts";

describe("formatters", () => {
	it("formats file sizes across bytes, KB, and MB", () => {
		assert.equal(formatFileSize(0), "0 B");
		assert.equal(formatFileSize(512), "512 B");
		assert.equal(formatFileSize(65536), "64.0 KB");
		assert.equal(formatFileSize(2.5 * 1024 * 1024), "2.5 MB");
	});

	it("formats timestamps as HH:mm", () => {
		const formatted = formatTime(Date.UTC(2026, 11, 7, 12, 30));
		assert.match(formatted, /^\d{2}:\d{2}$/);
	});

	it("generates a 6-digit numeric join code", () => {
		const code = generateJoinCode();
		assert.match(code, /^\d{6}$/);
	});

	it("creates URL-safe slug ids from Turkish room names", () => {
		const slug = createSlugId("Kripto Laboratuvarı Şubesi");
		assert.match(slug, /^kripto-laboratuvari-subesi-[a-z0-9]{4}$/);
	});

	it("formats local day keys and Turkish day divider labels", () => {
		const now = new Date(2026, 11, 8, 14, 30).getTime();
		const todayMorning = new Date(2026, 11, 8, 9, 0).getTime();
		const yesterdayEvening = new Date(2026, 11, 7, 22, 15).getTime();
		const sameYearEarlier = new Date(2026, 10, 12, 10, 0).getTime();
		const previousYear = new Date(2025, 11, 8, 10, 0).getTime();

		assert.equal(getLocalDayKey(todayMorning), "2026-12-08");
		assert.equal(getLocalDayKey(yesterdayEvening), "2026-12-07");
		assert.equal(formatDayDividerLabel(todayMorning, now), "Bugün");
		assert.equal(formatDayDividerLabel(yesterdayEvening, now), "Dün");
		assert.equal(formatDayDividerLabel(sameYearEarlier, now), "12 Kasım");
		assert.equal(formatDayDividerLabel(previousYear, now), "8 Aralık 2025");
		assert.equal(formatDayDividerLabel(Number.NaN, now), "");
	});

	it("formats short numeric dates as DD/MM/YYYY", () => {
		const sample = new Date(2026, 3, 5, 14, 30).getTime();
		assert.equal(formatShortDate(sample), "05/04/2026");
		assert.equal(formatShortDate(Number.NaN), "");
	});
});
