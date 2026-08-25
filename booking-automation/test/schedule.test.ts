import { describe, expect, it } from "vitest";
import {
  computeRequiredWindow,
  generateCandidateSlots,
  isWindowFree,
  isWithinWorkingHours,
  parseVisitWindow,
} from "../src/logic/schedule";

const TZ = "Asia/Tokyo";
const WORKING_HOURS = { start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5] };

describe("parseVisitWindow", () => {
  it("指定タイムゾーンでの開始・終了Dateを返す", () => {
    const window = parseVisitWindow("2026-08-28", "14:00", "15:00", TZ);
    expect(window.start.toISOString()).toBe("2026-08-28T05:00:00.000Z");
    expect(window.end.toISOString()).toBe("2026-08-28T06:00:00.000Z");
  });

  it("終了時刻が開始時刻以前だとエラーになる", () => {
    expect(() => parseVisitWindow("2026-08-28", "15:00", "14:00", TZ)).toThrow();
  });
});

describe("computeRequiredWindow", () => {
  it("移動時間とバッファ分だけ前後に広げる", () => {
    const visit = parseVisitWindow("2026-08-28", "14:00", "15:00", TZ);
    const required = computeRequiredWindow(visit, 30, 10);
    // 40分 = 移動30分+バッファ10分
    expect(required.start.toISOString()).toBe("2026-08-28T04:20:00.000Z");
    expect(required.end.toISOString()).toBe("2026-08-28T06:40:00.000Z");
  });
});

describe("isWindowFree", () => {
  const window = { start: new Date("2026-08-28T05:00:00.000Z"), end: new Date("2026-08-28T06:00:00.000Z") };

  it("重なるbusyBlockがなければtrue", () => {
    const busy = [
      { start: new Date("2026-08-28T02:00:00.000Z"), end: new Date("2026-08-28T03:00:00.000Z") },
    ];
    expect(isWindowFree(window, busy)).toBe(true);
  });

  it("一部でも重なるbusyBlockがあればfalse", () => {
    const busy = [
      { start: new Date("2026-08-28T05:30:00.000Z"), end: new Date("2026-08-28T07:00:00.000Z") },
    ];
    expect(isWindowFree(window, busy)).toBe(false);
  });

  it("busyBlockが完全に内包していてもfalse", () => {
    const busy = [
      { start: new Date("2026-08-28T04:00:00.000Z"), end: new Date("2026-08-28T08:00:00.000Z") },
    ];
    expect(isWindowFree(window, busy)).toBe(false);
  });
});

describe("isWithinWorkingHours", () => {
  it("勤務日・勤務時間内ならtrue", () => {
    const window = parseVisitWindow("2026-08-28", "10:00", "11:00", TZ); // 2026-08-28は金曜
    expect(isWithinWorkingHours(window, WORKING_HOURS, TZ)).toBe(true);
  });

  it("勤務時間より前にはみ出すとfalse", () => {
    const window = parseVisitWindow("2026-08-28", "08:00", "09:30", TZ);
    expect(isWithinWorkingHours(window, WORKING_HOURS, TZ)).toBe(false);
  });

  it("勤務時間より後にはみ出すとfalse", () => {
    const window = parseVisitWindow("2026-08-28", "17:30", "18:30", TZ);
    expect(isWithinWorkingHours(window, WORKING_HOURS, TZ)).toBe(false);
  });

  it("休日（土曜）はfalse", () => {
    const window = parseVisitWindow("2026-08-29", "10:00", "11:00", TZ); // 土曜
    expect(isWithinWorkingHours(window, WORKING_HOURS, TZ)).toBe(false);
  });
});

describe("generateCandidateSlots", () => {
  it("勤務日のみ、勤務時間内で指定分刻みのスロットを生成する", () => {
    const from = new Date("2026-08-28T00:00:00.000Z"); // 金曜(JST)
    const slots = [...generateCandidateSlots(from, 3, 60, WORKING_HOURS, TZ)];

    // 金(9枠) + 土日スキップ + ... 最初の3日 = 金のみ勤務日 => 9枠
    expect(slots.length).toBe(9);
    expect(slots[0].start.toISOString()).toBe("2026-08-28T00:00:00.000Z"); // 09:00 JST
    expect(slots[0].end.toISOString()).toBe("2026-08-28T01:00:00.000Z"); // 10:00 JST
    expect(slots[8].end.toISOString()).toBe("2026-08-28T09:00:00.000Z"); // 18:00 JST
  });

  it("土日を除外する", () => {
    const from = new Date("2026-08-29T00:00:00.000Z"); // 土曜(JST)
    const slots = [...generateCandidateSlots(from, 3, 60, WORKING_HOURS, TZ)];
    // 土(29)日(30)はスキップ、月(31)のみ => 9枠
    expect(slots.length).toBe(9);
    expect(slots[0].start.toISOString()).toBe("2026-08-31T00:00:00.000Z");
  });
});
