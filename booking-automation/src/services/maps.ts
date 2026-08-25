import type { MapsClient } from "../types";

export class TravelTimeUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TravelTimeUnavailableError";
  }
}

type DistanceMatrixResponse = {
  status: string;
  rows: Array<{
    elements: Array<{
      status: string;
      duration?: { value: number };
    }>;
  }>;
  error_message?: string;
};

export class GoogleMapsClient implements MapsClient {
  constructor(
    private readonly apiKey: string,
    private readonly travelMode: "driving" | "transit" | "walking" | "bicycling"
  ) {}

  async getTravelMinutes(origin: string, destination: string): Promise<number> {
    const url = new URL("https://maps.googleapis.com/maps/api/distancematrix/json");
    url.searchParams.set("origins", origin);
    url.searchParams.set("destinations", destination);
    url.searchParams.set("mode", this.travelMode);
    url.searchParams.set("key", this.apiKey);

    const response = await fetch(url.toString());
    if (!response.ok) {
      throw new TravelTimeUnavailableError(
        `Google Maps APIへのリクエストに失敗しました (HTTP ${response.status})`
      );
    }

    const data = (await response.json()) as DistanceMatrixResponse;

    if (data.status !== "OK") {
      throw new TravelTimeUnavailableError(
        `Google Maps APIエラー: ${data.status}${data.error_message ? ` - ${data.error_message}` : ""}`
      );
    }

    const element = data.rows[0]?.elements[0];
    if (!element || element.status !== "OK" || !element.duration) {
      throw new TravelTimeUnavailableError(
        `移動時間を計算できませんでした（住所を確認してください）: ${element?.status ?? "UNKNOWN"}`
      );
    }

    return Math.ceil(element.duration.value / 60);
  }
}
