import { describe, expect, it, vi } from "vitest";
import { BookingService } from "../src/logic/bookingService";
import type { AppConfig } from "../src/config";
import type { BusyBlock, CalendarClient, MapsClient } from "../src/types";

const baseConfig: AppConfig = {
  port: 8080,
  webhookSharedSecret: "test-secret",
  timezone: "Asia/Tokyo",
  baseOfficeAddress: "東京都千代田区丸の内1-1-1",
  googleMapsApiKey: "dummy",
  travelMode: "driving",
  travelBufferMinutes: 10,
  googleServiceAccountKeyJson: "{}",
  googleCalendarId: "test-calendar",
  workingHours: { start: "09:00", end: "18:00", days: [1, 2, 3, 4, 5] },
  slotDurationMinutes: 60,
  alternativeSearchDays: 7,
  maxAlternatives: 3,
};

function makeMaps(travelMinutes: number): MapsClient {
  return { getTravelMinutes: vi.fn().mockResolvedValue(travelMinutes) };
}

function makeCalendar(busyBlocks: BusyBlock[]): CalendarClient {
  return {
    getBusyBlocks: vi.fn().mockResolvedValue(busyBlocks),
    insertEvent: vi.fn().mockResolvedValue({ id: "evt-123", htmlLink: "https://calendar.example/evt-123" }),
  };
}

// 2026-08-28(金) を「今」として固定する。09:00 JST = 2026-08-28T00:00:00Z
const NOW = () => new Date("2026-08-27T23:00:00.000Z"); // 08:00 JST 金曜(始業前)

describe("BookingService.evaluate", () => {
  it("空きがあれば確定し、カレンダーに登録される", async () => {
    const maps = makeMaps(20);
    const calendar = makeCalendar([]);
    const service = new BookingService({ maps, calendar, config: baseConfig, now: NOW });

    const result = await service.evaluate({
      date: "2026-08-28",
      startTime: "14:00",
      endTime: "15:00",
      address: "神奈川県横浜市西区みなとみらい1-1-1",
      customerName: "山田",
    });

    expect(result.status).toBe("confirmed");
    if (result.status === "confirmed") {
      expect(result.travelMinutes).toBe(20);
      expect(result.event.id).toBe("evt-123");
    }
    expect(calendar.insertEvent).toHaveBeenCalledTimes(1);
  });

  it("移動時間を含めて既存予定と重なる場合は不成立となり、代替候補が提示される", async () => {
    const maps = makeMaps(20);
    // 13:00-16:00(JST) = 04:00-07:00Z に既存予定があり、
    // 14:00-15:00の訪問(移動30分込みで13:30-15:30)と重なる
    const busy: BusyBlock[] = [
      { start: new Date("2026-08-28T04:00:00.000Z"), end: new Date("2026-08-28T07:00:00.000Z") },
    ];
    const calendar = makeCalendar(busy);
    const service = new BookingService({ maps, calendar, config: baseConfig, now: NOW });

    const result = await service.evaluate({
      date: "2026-08-28",
      startTime: "14:00",
      endTime: "15:00",
      address: "神奈川県横浜市西区みなとみらい1-1-1",
    });

    expect(result.status).toBe("unavailable");
    if (result.status === "unavailable") {
      expect(result.reason).toBe("conflict");
      expect(result.alternatives.length).toBeGreaterThan(0);
      // 代替候補は既存予定(13:00-16:00 JST)と重ならないはず
      for (const alt of result.alternatives) {
        expect(alt.date === "2026-08-28" && alt.startTime < "16:00" && alt.startTime >= "13:00").toBe(false);
      }
    }
    expect(calendar.insertEvent).not.toHaveBeenCalled();
  });

  it("勤務時間外のリクエストは不成立となり、勤務時間内の代替候補が提示される", async () => {
    const maps = makeMaps(10);
    const calendar = makeCalendar([]);
    const service = new BookingService({ maps, calendar, config: baseConfig, now: NOW });

    const result = await service.evaluate({
      date: "2026-08-28",
      startTime: "17:30",
      endTime: "18:30",
      address: "神奈川県横浜市西区みなとみらい1-1-1",
    });

    expect(result.status).toBe("unavailable");
    if (result.status === "unavailable") {
      expect(result.reason).toBe("outside_working_hours");
      expect(result.alternatives.length).toBeGreaterThan(0);
      for (const alt of result.alternatives) {
        expect(alt.startTime >= "09:00" && alt.endTime <= "18:00").toBe(true);
      }
    }
  });
});
