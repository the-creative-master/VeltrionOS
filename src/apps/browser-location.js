/**
 * Exit locations for Veltriax.
 *
 * Every proxied request leaves the machine from the *wisp relay's* address, so
 * the relay is what a site sees on the network — pick another relay, appear
 * somewhere else. A page can also ask the browser directly (`navigator.
 * geolocation`, `Date`, `Intl`), and those answers would otherwise keep saying
 * where the real laptop is. This module makes both sides agree: the hooks below
 * are installed into each proxied frame, which is same-origin, so the page gets
 * the chosen coordinates and timezone instead of the local machine's.
 *
 * Nothing here pretends to know where a relay is hosted — the presets are
 * places you choose to *be*, and the relay you route through is picked next to
 * it in the panel.
 */

export const LOCATIONS = [
  { id: "new-york", city: "New York", country: "United States", tz: "America/New_York", lat: 40.7128, lon: -74.006, code: "US" },
  { id: "los-angeles", city: "Los Angeles", country: "United States", tz: "America/Los_Angeles", lat: 34.0522, lon: -118.2437, code: "US" },
  { id: "london", city: "London", country: "United Kingdom", tz: "Europe/London", lat: 51.5072, lon: -0.1276, code: "GB" },
  { id: "amsterdam", city: "Amsterdam", country: "Netherlands", tz: "Europe/Amsterdam", lat: 52.3676, lon: 4.9041, code: "NL" },
  { id: "frankfurt", city: "Frankfurt", country: "Germany", tz: "Europe/Berlin", lat: 50.1109, lon: 8.6821, code: "DE" },
  { id: "mumbai", city: "Mumbai", country: "India", tz: "Asia/Kolkata", lat: 19.076, lon: 72.8777, code: "IN" },
  { id: "singapore", city: "Singapore", country: "Singapore", tz: "Asia/Singapore", lat: 1.3521, lon: 103.8198, code: "SG" },
  { id: "tokyo", city: "Tokyo", country: "Japan", tz: "Asia/Tokyo", lat: 35.6762, lon: 139.6503, code: "JP" },
  { id: "sydney", city: "Sydney", country: "Australia", tz: "Australia/Sydney", lat: -33.8688, lon: 151.2093, code: "AU" },
  { id: "sao-paulo", city: "São Paulo", country: "Brazil", tz: "America/Sao_Paulo", lat: -23.5505, lon: -46.6333, code: "BR" },
];

export function locationById(id) {
  return LOCATIONS.find((item) => item.id === id) || null;
}

/** Minutes east of UTC for a zone at a given instant (e.g. +120 for Berlin in summer). */
export function zoneOffsetMinutes(timeZone, at = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(at);
    const field = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const asUtc = Date.UTC(
      Number(field.year),
      Number(field.month) - 1,
      Number(field.day),
      Number(field.hour) % 24,
      Number(field.minute),
      Number(field.second),
    );
    return Math.round((asUtc - at.getTime()) / 60000);
  } catch {
    return 0;
  }
}

/** "UTC+05:30", the way a settings screen would print it. */
export function zoneLabel(location, at = new Date()) {
  const minutes = zoneOffsetMinutes(location.tz, at);
  const sign = minutes < 0 ? "−" : "+";
  const abs = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

/**
 * Rewrite the location APIs inside a proxied document.
 *
 * The frame is same-origin (the proxy serves it from this origin), so the page's
 * own `window` can be reached. Hooks are idempotent per location so a reload or a
 * second tab does not stack wrappers.
 */
export function installLocationHooks(win, location) {
  if (!win || !location) return false;
  if (win.__veltrionLocation === location.id) return false;

  const position = {
    coords: {
      latitude: location.lat,
      longitude: location.lon,
      accuracy: 20,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp: Date.now(),
  };

  const geolocation = {
    getCurrentPosition(success) {
      if (typeof success === "function") setTimeout(() => success(position), 0);
    },
    watchPosition(success) {
      if (typeof success === "function") setTimeout(() => success(position), 0);
      return 1;
    },
    clearWatch() {},
  };

  try {
    Object.defineProperty(win.navigator, "geolocation", { configurable: true, get: () => geolocation });
  } catch {
    /* some documents freeze navigator; the rest of the hooks still apply */
  }

  const offset = -zoneOffsetMinutes(location.tz);
  try {
    win.Date.prototype.getTimezoneOffset = function getTimezoneOffset() {
      return offset;
    };
  } catch {
    /* ignore */
  }

  try {
    const original = win.Intl.DateTimeFormat.prototype.resolvedOptions;
    win.Intl.DateTimeFormat.prototype.resolvedOptions = function resolvedOptions() {
      const options = original.call(this);
      try {
        options.timeZone = location.tz;
      } catch {
        /* ignore */
      }
      return options;
    };
  } catch {
    /* ignore */
  }

  try {
    Object.defineProperty(win, "__veltrionLocation", { configurable: true, get: () => location.id });
  } catch {
    win.__veltrionLocation = location.id;
  }
  return true;
}
