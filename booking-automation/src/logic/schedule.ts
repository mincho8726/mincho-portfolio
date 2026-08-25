import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type { WorkingHoursConfig } from "../config";
import type { BusyBlock, TimeWindow } from "../types";

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * 予約日時文字列(date + time)を、指定タイムゾーンのDateに変換する。
 */
export function parseVisitWindow(
  date: string,
  startTime: string,
  endTime: string,
  tz: string
): TimeWindow {
  const start = dayjs.tz(`${date} ${startTime}`, "YYYY-MM-DD HH:mm", tz);
  const end = dayjs.tz(`${date} ${endTime}`, "YYYY-MM-DD HH:mm", tz);
  if (!start.isValid() || !end.isValid()) {
    throw new Error("日時の形式が不正です");
  }
  if (!end.isAfter(start)) {
    throw new Error("終了時刻は開始時刻より後にしてください");
  }
  return { start: start.toDate(), end: end.toDate() };
}

/**
 * 訪問枠(visit)に、往復の移動時間+バッファを加えた「実際に予定が拘束される時間帯」を求める。
 * 初期版では基準オフィスからの移動のみを考慮するため、往路・復路とも同じ移動時間を使う。
 */
export function computeRequiredWindow(
  visit: TimeWindow,
  travelMinutesOneWay: number,
  bufferMinutes: number
): TimeWindow {
  const margin = travelMinutesOneWay + bufferMinutes;
  return {
    start: dayjs(visit.start).subtract(margin, "minute").toDate(),
    end: dayjs(visit.end).add(margin, "minute").toDate(),
  };
}

/**
 * windowが既存のbusyBlocksのいずれとも重ならないか判定する。
 */
export function isWindowFree(window: TimeWindow, busyBlocks: BusyBlock[]): boolean {
  return busyBlocks.every(
    (busy) => !(busy.start < window.end && busy.end > window.start)
  );
}

/**
 * windowが勤務ルール（曜日・時間帯）の範囲内かどうかを判定する。
 * 開始・終了とも同じ日付内で、勤務時間内に収まっている必要がある。
 */
export function isWithinWorkingHours(
  window: TimeWindow,
  working: WorkingHoursConfig,
  tz: string
): boolean {
  const start = dayjs(window.start).tz(tz);
  const end = dayjs(window.end).tz(tz);

  if (!start.isSame(end, "day")) {
    return false;
  }
  if (!working.days.includes(start.day())) {
    return false;
  }

  const dayStart = dayjs.tz(`${start.format("YYYY-MM-DD")} ${working.start}`, "YYYY-MM-DD HH:mm", tz);
  const dayEnd = dayjs.tz(`${start.format("YYYY-MM-DD")} ${working.end}`, "YYYY-MM-DD HH:mm", tz);

  return !start.isBefore(dayStart) && !end.isAfter(dayEnd);
}

/**
 * 指定日から指定日数分、勤務ルールに沿った候補枠(visit window)を順番に生成する。
 * 代替候補探索はこのジェネレータが返す順に評価し、条件を満たしたものから採用する。
 */
export function* generateCandidateSlots(
  fromDate: Date,
  days: number,
  slotDurationMinutes: number,
  working: WorkingHoursConfig,
  tz: string
): Generator<TimeWindow> {
  let cursor = dayjs(fromDate).tz(tz).startOf("day");

  for (let dayOffset = 0; dayOffset < days; dayOffset += 1) {
    const day = cursor.add(dayOffset, "day");
    if (!working.days.includes(day.day())) {
      continue;
    }

    let slotStart = dayjs.tz(`${day.format("YYYY-MM-DD")} ${working.start}`, "YYYY-MM-DD HH:mm", tz);
    const dayEnd = dayjs.tz(`${day.format("YYYY-MM-DD")} ${working.end}`, "YYYY-MM-DD HH:mm", tz);

    while (slotStart.add(slotDurationMinutes, "minute").isBefore(dayEnd) ||
      slotStart.add(slotDurationMinutes, "minute").isSame(dayEnd)) {
      const slotEnd = slotStart.add(slotDurationMinutes, "minute");
      yield { start: slotStart.toDate(), end: slotEnd.toDate() };
      slotStart = slotEnd;
    }
  }
}
