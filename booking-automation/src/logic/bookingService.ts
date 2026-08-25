import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type { AppConfig } from "../config";
import {
  computeRequiredWindow,
  generateCandidateSlots,
  isWindowFree,
  isWithinWorkingHours,
  parseVisitWindow,
} from "./schedule";
import type {
  AlternativeSlot,
  BookingRequest,
  BookingResult,
  BusyBlock,
  CalendarClient,
  MapsClient,
} from "../types";

dayjs.extend(utc);
dayjs.extend(timezone);

export type BookingServiceDeps = {
  maps: MapsClient;
  calendar: CalendarClient;
  config: AppConfig;
  /** テスト用に現在時刻を差し替えられるようにする */
  now?: () => Date;
};

export class BookingService {
  private readonly maps: MapsClient;
  private readonly calendar: CalendarClient;
  private readonly config: AppConfig;
  private readonly now: () => Date;

  constructor(deps: BookingServiceDeps) {
    this.maps = deps.maps;
    this.calendar = deps.calendar;
    this.config = deps.config;
    this.now = deps.now ?? (() => new Date());
  }

  async evaluate(request: BookingRequest): Promise<BookingResult> {
    const { config } = this;
    const visit = parseVisitWindow(request.date, request.startTime, request.endTime, config.timezone);

    const travelMinutes = await this.maps.getTravelMinutes(config.baseOfficeAddress, request.address);
    const requiredWindow = computeRequiredWindow(visit, travelMinutes, config.travelBufferMinutes);

    // 代替候補探索でも使い回すため、探索範囲全体のbusyBlocksを一度に取得する
    const searchRangeStart = dayjs(this.now()).tz(config.timezone).startOf("day").toDate();
    const searchRangeEnd = dayjs(searchRangeStart)
      .add(config.alternativeSearchDays, "day")
      .toDate();
    const busyBlocks = await this.calendar.getBusyBlocks(
      config.googleCalendarId,
      searchRangeStart,
      searchRangeEnd
    );

    const withinHours = isWithinWorkingHours(requiredWindow, config.workingHours, config.timezone);
    const free = withinHours && isWindowFree(requiredWindow, busyBlocks);

    if (free) {
      const event = await this.calendar.insertEvent(config.googleCalendarId, {
        summary: `訪問対応${request.customerName ? `（${request.customerName}様）` : ""}`,
        description: [request.notes, `住所: ${request.address}`, `移動時間(片道): 約${travelMinutes}分`]
          .filter(Boolean)
          .join("\n"),
        location: request.address,
        start: visit.start,
        end: visit.end,
      });

      return {
        status: "confirmed",
        visit,
        travelMinutes,
        event,
      };
    }

    const alternatives = this.findAlternatives(visit, travelMinutes, busyBlocks);

    return {
      status: "unavailable",
      reason: withinHours ? "conflict" : "outside_working_hours",
      travelMinutes,
      alternatives,
    };
  }

  private findAlternatives(
    requestedVisit: { start: Date; end: Date },
    travelMinutes: number,
    busyBlocks: BusyBlock[]
  ): AlternativeSlot[] {
    const { config } = this;
    const alternatives: AlternativeSlot[] = [];
    const slotDuration = dayjs(requestedVisit.end).diff(requestedVisit.start, "minute");
    const nowLimit = this.now();

    const candidates = generateCandidateSlots(
      this.now(),
      config.alternativeSearchDays,
      slotDuration || config.slotDurationMinutes,
      config.workingHours,
      config.timezone
    );

    for (const candidate of candidates) {
      if (candidate.start <= nowLimit) {
        continue;
      }
      if (
        candidate.start.getTime() === requestedVisit.start.getTime() &&
        candidate.end.getTime() === requestedVisit.end.getTime()
      ) {
        continue;
      }

      const requiredWindow = computeRequiredWindow(candidate, travelMinutes, config.travelBufferMinutes);
      const withinHours = isWithinWorkingHours(requiredWindow, config.workingHours, config.timezone);
      if (!withinHours) {
        continue;
      }
      if (!isWindowFree(requiredWindow, busyBlocks)) {
        continue;
      }

      const zoned = dayjs(candidate.start).tz(config.timezone);
      alternatives.push({
        date: zoned.format("YYYY-MM-DD"),
        startTime: dayjs(candidate.start).tz(config.timezone).format("HH:mm"),
        endTime: dayjs(candidate.end).tz(config.timezone).format("HH:mm"),
      });

      if (alternatives.length >= config.maxAlternatives) {
        break;
      }
    }

    return alternatives;
  }
}
