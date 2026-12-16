/**
 * The hero's corridor cycle: which journey animates across the globe, and the
 * illustrative receipt each arrival produces.
 *
 * Nothing here implies production volume. Amounts are visibly illustrative
 * demo values on the devnet instrument, and the footer status block carries
 * the devnet framing for the whole page.
 */

export interface City {
  id: string;
  name: string;
  flag: string;
  /** [latitude, longitude] */
  location: [number, number];
}

export const CITIES: City[] = [
  { id: 'nyc', name: 'New York', flag: 'us', location: [40.7128, -74.006] },
  { id: 'sao', name: 'Sao Paulo', flag: 'br', location: [-23.5505, -46.6333] },
  { id: 'lon', name: 'London', flag: 'gb', location: [51.5074, -0.1278] },
  { id: 'ist', name: 'Istanbul', flag: 'tr', location: [41.0082, 28.9784] },
  { id: 'dxb', name: 'Dubai', flag: 'ae', location: [25.2048, 55.2708] },
  { id: 'sin', name: 'Singapore', flag: 'sg', location: [1.3521, 103.8198] },
  { id: 'tyo', name: 'Tokyo', flag: 'jp', location: [35.6762, 139.6503] },
];

export const CITY_BY_ID = new Map(CITIES.map((c) => [c.id, c]));

/**
 * Corridor cycle, in order.
 *
 * A corridor only plays while BOTH endpoints are on the facing hemisphere, so
 * a pair's mutual-visibility window decides whether it renders at all. Windows
 * below, as a fraction of one revolution, computed from `isVisible` with the
 * globe's own theta of 0.22. Windows are a share of ONE revolution, so they do
 * not change with rotation speed; the wall-clock waits below are quoted at the
 * current 75s revolution and scale with it. `launch slot` is how much of the
 * window is usable once the guard in globe.ts refuses a journey that cannot
 * finish before an endpoint rotates out of view:
 *
 *   Istanbul  -> Dubai      42.7%   window 32.0s, launch slot 29.6s
 *   Dubai     -> Singapore  34.2%   window 25.6s, launch slot 23.2s
 *   Tokyo     -> New York   10.0%   window  7.5s, launch slot  5.1s  <-- MARGINAL
 *   Sao Paulo -> London     34.7%   window 26.0s, launch slot 23.6s
 *   New York  -> London     31.3%   window 23.5s, launch slot 21.1s
 *   London    -> Istanbul   43.8%   window 32.8s, launch slot 30.4s
 *
 * ORDER MATTERS TWICE. The cycle starts at index 0, so index 0 has to be a
 * corridor that is visible near the start phi of 4.1 — Tokyo to New York used
 * to sit there and made the first journey wait 170 seconds. And read
 * cyclically, indices 4, 5, 0, 1 are New York -> London -> Istanbul -> Dubai
 * -> Singapore: the New York to Singapore story as a relay, because that pair
 * DIRECTLY has a 0.0 percent window. New York and Singapore are 177.8 degrees
 * apart in longitude — near antipodal — so they are never both in view and a
 * direct corridor between them would never render once.
 */
export const CORRIDORS: [string, string][] = [
  ['ist', 'dxb'],
  ['dxb', 'sin'],
  ['tyo', 'nyc'],
  ['sao', 'lon'],
  ['nyc', 'lon'],
  ['lon', 'ist'],
];

/** Illustrative amounts: modest, whole-ish, obviously demo values. */
export const AMOUNTS = ['125.00', '48.50', '310.00', '92.75', '1,240.00', '76.00'];

/**
 * Great-circle interpolation between two [lat, lng] points, in degrees.
 * Used to grow the journey arc toward its destination: cobe then draws and
 * projects it, so the travelling head cannot drift out of alignment with the
 * sphere the way an independently projected overlay could.
 */
export function slerp(from: [number, number], to: [number, number], t: number): [number, number] {
  const rad = Math.PI / 180;
  const [lat1, lon1] = [from[0] * rad, from[1] * rad];
  const [lat2, lon2] = [to[0] * rad, to[1] * rad];

  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((lat2 - lat1) / 2) ** 2 +
          Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2,
      ),
    );
  if (d === 0) return [from[0], from[1]];

  const a = Math.sin((1 - t) * d) / Math.sin(d);
  const b = Math.sin(t * d) / Math.sin(d);
  const x = a * Math.cos(lat1) * Math.cos(lon1) + b * Math.cos(lat2) * Math.cos(lon2);
  const y = a * Math.cos(lat1) * Math.sin(lon1) + b * Math.cos(lat2) * Math.sin(lon2);
  const z = a * Math.sin(lat1) + b * Math.sin(lat2);

  return [Math.atan2(z, Math.sqrt(x * x + y * y)) / rad, Math.atan2(y, x) / rad];
}

/**
 * Is a location on the hemisphere currently facing the viewer?
 * Mirrors cobe's own orientation: phi rotates the sphere about its axis.
 */
export function isVisible(location: [number, number], phi: number, theta: number): boolean {
  const rad = Math.PI / 180;
  const lat = location[0] * rad;
  const lon = location[1] * rad;
  // Point on the unit sphere, rotated by the globe's current phi. Only the
  // depth axis matters for a facing test, so x is not needed.
  const y = Math.sin(lat);
  const z = Math.cos(lat) * Math.cos(lon + phi);
  // Tilt, then keep points whose rotated z faces the camera.
  const zt = y * Math.sin(theta) + z * Math.cos(theta);
  return zt > 0.12;
}
