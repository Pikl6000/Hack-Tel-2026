/**
 * OpenStreetMap services (Nominatim, tile.openstreetmap.org) ask every app to identify itself with
 * its own User-Agent. Set OSM_USER_AGENT to the app name and a contact for production.
 */
export function osmUserAgent(): string {
  return process.env.OSM_USER_AGENT?.trim() || "BeyondTheAgenda/0.1 (event app prototype)";
}
