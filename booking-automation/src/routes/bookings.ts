import { Router } from "express";
import { z } from "zod";
import dayjs from "dayjs";
import "dayjs/locale/ja";
import type { BookingService } from "../logic/bookingService";
import type { AlternativeSlot, BookingResult } from "../types";
import type { AppConfig } from "../config";

dayjs.locale("ja");

const bookingRequestSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateはYYYY-MM-DD形式で指定してください"),
  startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "startTimeはHH:mm形式で指定してください"),
  endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "endTimeはHH:mm形式で指定してください"),
  address: z.string().min(1, "addressを指定してください"),
  customerName: z.string().optional(),
  notes: z.string().optional(),
});

function formatJapaneseDate(date: string, time: string): string {
  return dayjs(`${date} ${time}`).format("M月D日(ddd) HH:mm");
}

function buildReplyText(request: z.infer<typeof bookingRequestSchema>, result: BookingResult): string {
  if (result.status === "confirmed") {
    return [
      "ご予約が確定しました。",
      `日時: ${formatJapaneseDate(request.date, request.startTime)}〜${request.endTime}`,
      `場所: ${request.address}`,
      "担当者のカレンダーにも登録済みです。ご来訪をお待ちしております。",
    ].join("\n");
  }

  if (result.alternatives.length === 0) {
    return [
      "誠に恐れ入りますが、ご希望の日時は移動時間の都合により対応が難しい状況です。",
      "近い日程の候補が見つかりませんでした。恐れ入りますが別の日程をお知らせください。",
    ].join("\n");
  }

  const altLines = result.alternatives
    .map((alt, index) => `${index + 1}. ${formatJapaneseDate(alt.date, alt.startTime)}〜${alt.endTime}`)
    .join("\n");

  return [
    "誠に恐れ入りますが、ご希望の日時は移動時間の都合により対応が難しい状況です。",
    "以下の候補はいかがでしょうか。",
    altLines,
  ].join("\n");
}

function buildAlternativeFields(alternatives: AlternativeSlot[], maxAlternatives: number) {
  const fields: Record<string, string> = {};
  for (let i = 0; i < maxAlternatives; i += 1) {
    const alt = alternatives[i];
    fields[`alt${i + 1}_date`] = alt?.date ?? "";
    fields[`alt${i + 1}_start`] = alt?.startTime ?? "";
    fields[`alt${i + 1}_end`] = alt?.endTime ?? "";
  }
  return fields;
}

export function createBookingsRouter(bookingService: BookingService, config: AppConfig): Router {
  const router = Router();

  router.post("/check", async (req, res) => {
    const parsed = bookingRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        result: "error",
        message: parsed.error.issues.map((issue) => issue.message).join(" / "),
      });
      return;
    }

    const request = parsed.data;

    try {
      const result = await bookingService.evaluate(request);
      const replyText = buildReplyText(request, result);

      if (result.status === "confirmed") {
        res.status(200).json({
          result: "confirmed",
          reply_text: replyText,
          travel_minutes: result.travelMinutes,
          event_id: result.event.id,
          event_link: result.event.htmlLink ?? "",
        });
        return;
      }

      res.status(200).json({
        result: "unavailable",
        reason: result.reason,
        reply_text: replyText,
        travel_minutes: result.travelMinutes,
        ...buildAlternativeFields(result.alternatives, config.maxAlternatives),
      });
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error("[bookings.check] failed", error);
      res.status(200).json({
        result: "error",
        reply_text: "システムエラーにより自動判定できませんでした。担当者が確認のうえご連絡します。",
        message: error instanceof Error ? error.message : "unknown error",
      });
    }
  });

  return router;
}
