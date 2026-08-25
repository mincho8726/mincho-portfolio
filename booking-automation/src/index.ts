import express from "express";
import { getConfig } from "./config";
import { GoogleMapsClient } from "./services/maps";
import { GoogleCalendarClient } from "./services/calendar";
import { BookingService } from "./logic/bookingService";
import { createBookingsRouter } from "./routes/bookings";
import { verifyWebhookSecret } from "./middleware/auth";

const config = getConfig();

const maps = new GoogleMapsClient(config.googleMapsApiKey, config.travelMode);
const calendar = new GoogleCalendarClient({
  keyFilePath: config.googleServiceAccountKeyPath,
  keyJson: config.googleServiceAccountKeyJson,
});
const bookingService = new BookingService({ maps, calendar, config });

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use(
  "/api/bookings",
  verifyWebhookSecret(config.webhookSharedSecret),
  createBookingsRouter(bookingService, config)
);

app.listen(config.port, () => {
  // eslint-disable-next-line no-console
  console.log(`visit-booking-automation listening on port ${config.port}`);
});
