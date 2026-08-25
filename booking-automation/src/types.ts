export type BookingRequest = {
  date: string; // "YYYY-MM-DD"
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  address: string;
  customerName?: string;
  notes?: string;
};

export type TimeWindow = {
  start: Date;
  end: Date;
};

export type BusyBlock = {
  start: Date;
  end: Date;
};

export type CalendarEventInput = {
  summary: string;
  description?: string;
  location?: string;
  start: Date;
  end: Date;
};

export type CreatedCalendarEvent = {
  id: string;
  htmlLink?: string | null;
};

export type AlternativeSlot = {
  date: string;
  startTime: string;
  endTime: string;
};

export type BookingResult =
  | {
      status: "confirmed";
      visit: TimeWindow;
      travelMinutes: number;
      event: CreatedCalendarEvent;
    }
  | {
      status: "unavailable";
      reason: "conflict" | "outside_working_hours" | "no_alternatives";
      travelMinutes: number;
      alternatives: AlternativeSlot[];
    };

export interface MapsClient {
  getTravelMinutes(origin: string, destination: string): Promise<number>;
}

export interface CalendarClient {
  getBusyBlocks(calendarId: string, from: Date, to: Date): Promise<BusyBlock[]>;
  insertEvent(calendarId: string, event: CalendarEventInput): Promise<CreatedCalendarEvent>;
}
