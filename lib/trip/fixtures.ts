import { scheduleItinerary } from "./schedule";
import type { ItineraryDraft } from "./schema";

export const draftDaLat2Days: ItineraryDraft = {
  title: "Đà Lạt 2 ngày",
  startDate: "2027-03-10", // thứ Tư, ngoài Tết
  travelers: 2,
  budgetVnd: 3_000_000,
  days: [
    {
      destId: "da-lat",
      poiIds: ["da-lat:crazy-house", "da-lat:dinh-bao-dai", "da-lat:thac-datanla"],
    },
    {
      destId: "da-lat",
      poiIds: ["da-lat:ho-xuan-huong", "da-lat:bao-tang-lam-dong", "da-lat:cho-dem-da-lat"],
    },
  ],
};

export const validItinerary = () => scheduleItinerary(draftDaLat2Days).itinerary;
