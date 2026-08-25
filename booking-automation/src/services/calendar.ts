import { google } from "googleapis";
import type { calendar_v3 } from "googleapis";
import type { CalendarClient, CalendarEventInput, CreatedCalendarEvent, BusyBlock } from "../types";

const SCOPES = ["https://www.googleapis.com/auth/calendar"];

export type ServiceAccountKeySource = {
  keyFilePath?: string;
  keyJson?: string;
};

function createAuth(source: ServiceAccountKeySource) {
  if (source.keyJson) {
    const credentials = JSON.parse(source.keyJson);
    return new google.auth.GoogleAuth({ credentials, scopes: SCOPES });
  }
  if (source.keyFilePath) {
    return new google.auth.GoogleAuth({ keyFile: source.keyFilePath, scopes: SCOPES });
  }
  throw new Error("Googleサービスアカウントの認証情報が設定されていません");
}

export class GoogleCalendarClient implements CalendarClient {
  private readonly calendar: calendar_v3.Calendar;

  constructor(source: ServiceAccountKeySource) {
    const auth = createAuth(source);
    this.calendar = google.calendar({ version: "v3", auth });
  }

  async getBusyBlocks(calendarId: string, from: Date, to: Date): Promise<BusyBlock[]> {
    const response = await this.calendar.freebusy.query({
      requestBody: {
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        items: [{ id: calendarId }],
      },
    });

    const busy = response.data.calendars?.[calendarId]?.busy ?? [];
    return busy
      .filter((block) => block.start && block.end)
      .map((block) => ({
        start: new Date(block.start as string),
        end: new Date(block.end as string),
      }));
  }

  async insertEvent(calendarId: string, event: CalendarEventInput): Promise<CreatedCalendarEvent> {
    const response = await this.calendar.events.insert({
      calendarId,
      requestBody: {
        summary: event.summary,
        description: event.description,
        location: event.location,
        start: { dateTime: event.start.toISOString() },
        end: { dateTime: event.end.toISOString() },
      },
    });

    if (!response.data.id) {
      throw new Error("カレンダーへの登録に失敗しました（イベントIDが返されませんでした）");
    }

    return { id: response.data.id, htmlLink: response.data.htmlLink };
  }
}
