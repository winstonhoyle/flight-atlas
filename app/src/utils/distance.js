// Shared by the app and by scripts/pages.js, so it is plain JS.

export const EARTH_RADIUS_MILES = 3958.8;

export const toRadians = (degrees) => (degrees * Math.PI) / 180;

/** Great-circle distance between two [lng, lat] points. */
export const distanceMiles = ([lng1, lat1], [lng2, lat2]) => {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(a));
};
