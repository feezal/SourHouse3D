// Where the sun stands. Good to about half a degree, which is more than a shadow on a lawn needs.
import {DEG} from '../geom/vec.ts';

export interface SunPosition {
    /** degrees above the horizon */
    elevation: number;
    /** degrees clockwise from north */
    azimuth: number;
}

/** `time`: the clock on the wall in hours (with summer time in Europe), `day`: 1…365 */
export function sunPosition(day: number, time: number, latitude: number, longitude: number): SunPosition {
    const europe = latitude > 34 && longitude > -12 && longitude < 40;
    // Central Europe keeps one time from Spain to Poland; elsewhere the zone follows from the longitude
    const zone = europe && longitude < 24 ? 1 : Math.round(longitude / 15);
    const summer = europe && day >= 88 && day < 299 ? 1 : 0;
    const b = ((360 / 365) * (day - 81)) * DEG;
    const equation = (9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)) / 60;
    const solar = time - zone - summer + longitude / 15 + equation;
    const declination = 23.45 * Math.sin(b) * DEG;
    const hour = (solar - 12) * 15 * DEG, lat = latitude * DEG;
    const s = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hour);
    const elevation = Math.asin(Math.min(1, Math.max(-1, s)));
    const azimuth = Math.atan2(-Math.cos(declination) * Math.sin(hour), Math.sin(declination) * Math.cos(lat) - Math.cos(declination) * Math.sin(lat) * Math.cos(hour));
    return {elevation: elevation / DEG, azimuth: (azimuth / DEG + 360) % 360};
}

/** World direction TO the sun; `north` as in Site. */
export function sunDirection(p: SunPosition, north: number): [number, number, number] {
    const a = (north + p.azimuth) * DEG, e = p.elevation * DEG;
    return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}
