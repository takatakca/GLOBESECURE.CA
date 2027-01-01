import { positionInput } from "./shifts.mjs";

// A malformed or incomplete reading must never be rendered as 0,0 or
// carry a timestamp without its coordinates. Times are from the server.
export function visibleReading(shift, checkedAt) {
  if (typeof shift?.recorded_at !== "string" || typeof shift.started_at !== "string" ||
      typeof checkedAt !== "string") return null;
  const time = Date.parse(shift.recorded_at);
  if (!(time >= Date.parse(shift.started_at) && time <= Date.parse(checkedAt))) return null;
  const point = positionInput({
    latitude: shift.latitude, longitude: shift.longitude, accuracy: shift.accuracy_m
  });
  if (!point) return null;
  return {
    coordinates: point.latitude.toFixed(4) + ", " + point.longitude.toFixed(4),
    time: shift.recorded_at
  };
}
