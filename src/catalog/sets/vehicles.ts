// Cars. The catalogue knows each by a card: name, measures, what can be chosen. Their shapes (a table for each car and the tool
// that builds them, cars/) are fetched when the first car is asked for; test/cars.test.ts holds the cards to the tables.
import {carEntry, type Card} from '../cars/card.ts';
import type {ItemType} from '../types.ts';

const CARDS: Card[] = [
    {id: 'car-small-hatchback', name: {de: 'Kleinwagen', en: 'Small hatchback'}, keywords: ['kleinwagen', 'fließheck', 'stadtauto', 'fünftürer', 'hatchback', 'supermini', 'small'], length: 4.06, width: 1.76, mirrors: 1.98, height: 1.45, wheelbase: 2.56, door: 1.09, paint: '#3f6f96', wheels: 'twin'},
    {id: 'car-electric-small', name: {de: 'Elektro-Kleinwagen', en: 'Small electric car'}, keywords: ['elektroauto', 'e-auto', 'elektro', 'kleinwagen', 'stromer', 'stadtauto', 'wallbox', 'electric car', 'ev', 'small'], length: 4, width: 1.77, mirrors: 1.98, height: 1.53, wheelbase: 2.54, door: 1.09, paint: '#7fb5a3', wheels: 'aero', marks: ['dark']},
    {id: 'car-compact', name: {de: 'Kompaktwagen', en: 'Compact car'}, keywords: ['kompaktwagen', 'kompaktklasse', 'fließheck', 'fünftürer', 'schrägheck', 'hatchback', 'compact', 'family car'], length: 4.28, width: 1.79, mirrors: 2.03, height: 1.46, wheelbase: 2.63, door: 1.13, paint: '#4d5258', wheels: 'star'},
    {id: 'car-saloon-mid', name: {de: 'Limousine, Mittelklasse', en: 'Mid-size saloon'}, keywords: ['limousine', 'mittelklasse', 'stufenheck', 'viertürer', 'dienstwagen', 'saloon', 'sedan', 'mid-size'], length: 4.76, width: 1.84, mirrors: 2.05, height: 1.43, wheelbase: 2.84, door: 1.13, paint: '#9aa0a4', wheels: 'multi', marks: ['chrome']},
    {id: 'car-saloon-large', name: {de: 'Limousine, obere Mittelklasse', en: 'Large saloon'}, keywords: ['limousine', 'obere mittelklasse', 'oberklasse', 'stufenheck', 'viertürer', 'groß', 'saloon', 'sedan', 'executive'], length: 4.96, width: 1.88, mirrors: 2.09, height: 1.46, wheelbase: 2.96, door: 1.19, paint: '#5a1f28', wheels: 'twin', marks: ['chrome']},
    {id: 'car-estate-compact', name: {de: 'Kombi, Kompaktklasse', en: 'Compact estate'}, keywords: ['kombi', 'kompaktklasse', 'kompaktkombi', 'familienauto', 'estate', 'station wagon', 'wagon', 'compact'], length: 4.64, width: 1.8, mirrors: 2.03, height: 1.47, wheelbase: 2.68, door: 1.13, paint: '#b4b9bc', wheels: 'multi'},
    {id: 'car-estate-mid', name: {de: 'Kombi, Mittelklasse', en: 'Mid-size estate'}, keywords: ['kombi', 'mittelklasse', 'dienstwagen', 'estate', 'station wagon', 'wagon', 'mid-size'], length: 4.76, width: 1.84, mirrors: 2.05, height: 1.44, wheelbase: 2.84, door: 1.13, paint: '#27344f', wheels: 'twin', marks: ['chrome']},
    {id: 'car-estate-large', name: {de: 'Kombi, obere Mittelklasse', en: 'Large estate'}, keywords: ['kombi', 'obere mittelklasse', 'oberklasse', 'groß', 'lang', 'estate', 'station wagon', 'wagon', 'executive'], length: 4.98, width: 1.89, mirrors: 2.1, height: 1.48, wheelbase: 2.97, door: 1.19, paint: '#2f463c', wheels: 'multi', marks: ['chrome']},
    {id: 'car-suv-small', name: {de: 'Kleiner SUV', en: 'Small SUV'}, keywords: ['suv', 'city-suv', 'stadt-suv', 'crossover', 'klein', 'mini-suv', 'small suv'], length: 4.2, width: 1.78, mirrors: 1.99, height: 1.56, wheelbase: 2.58, door: 1.11, paint: '#c9742c', wheels: 'twin', marks: ['dark']},
    {id: 'car-suv-compact', name: {de: 'Kompakt-SUV', en: 'Compact SUV'}, keywords: ['suv', 'kompakt-suv', 'kompaktsuv', 'crossover', 'familienauto', 'compact suv', 'family'], length: 4.51, width: 1.85, mirrors: 2.1, height: 1.66, wheelbase: 2.69, door: 1.16, paint: '#dfe1df', wheels: 'multi', marks: ['chrome']},
    {id: 'car-suv-coupe', name: {de: 'SUV-Coupé', en: 'Coupé SUV'}, keywords: ['suv', 'suv-coupé', 'coupé', 'sport-suv', 'mittelklasse', 'crossover', 'fließheck', 'coupe suv', 'sporty'], length: 4.73, width: 1.92, mirrors: 2.12, height: 1.61, wheelbase: 2.85, door: 1.25, paint: '#3a4a5c', wheels: 'star', marks: ['dark']},
    {id: 'car-large-suv', name: {de: 'Großer SUV', en: 'Large SUV'}, keywords: ['suv', 'geländewagen', 'groß', 'oberklasse', 'siebensitzer', 'allrad', 'large suv', 'full-size', '4x4'], length: 4.94, width: 1.98, mirrors: 2.19, height: 1.78, wheelbase: 2.97, door: 1.25, paint: '#74797d', wheels: 'twin', marks: ['chrome']},
    {id: 'car-off-roader', name: {de: 'Geländewagen', en: 'Off-roader'}, keywords: ['geländewagen', 'offroader', 'allrad', 'kastenform', '4x4', 'off-road', 'suv'], length: 4.84, width: 1.93, mirrors: 2.15, height: 1.95, wheelbase: 2.96, door: 1.22, paint: '#5d644b', wheels: 'star', marks: ['dark']},
    {id: 'car-van', name: {de: 'Familienvan', en: 'Family van'}, keywords: ['van', 'familienvan', 'kompaktvan', 'minivan', 'siebensitzer', 'familienauto', 'großraumlimousine', 'mpv', 'people carrier', 'family'], length: 4.53, width: 1.83, mirrors: 2.09, height: 1.66, wheelbase: 2.79, door: 1.18, paint: '#6d7f8c', wheels: 'multi', marks: ['chrome']},
    {id: 'car-bus', name: {de: 'Kleinbus', en: 'Minibus'}, keywords: ['kleinbus', 'bus', 'transporter', 'van', 'neunsitzer', 'achtsitzer', 'großraum', 'schiebetür', 'minibus', 'people mover'], length: 4.98, width: 1.93, mirrors: 2.26, height: 1.96, wheelbase: 3.05, door: 1.19, paint: '#c4c8ca', wheels: 'star'},
    {id: 'car-camper', name: {de: 'Campingbus', en: 'Camper van'}, keywords: ['campingbus', 'camper', 'wohnmobil', 'campervan', 'reisemobil', 'aufstelldach', 'markise', 'bus', 'camper van', 'motorhome'], length: 4.98, width: 1.93, mirrors: 2.26, height: 1.96, wheelbase: 3.05, door: 1.19, paint: '#e4dfcf', wheels: 'star'},
    {id: 'car-sports-coupe', name: {de: 'Sportwagen', en: 'Sports car'}, keywords: ['sportwagen', 'coupé', 'coupe', 'mittelmotor', 'heckmotor', 'zweitürer', 'zweisitzer', 'sports car', 'supercar'], length: 4.44, width: 1.87, mirrors: 2.03, height: 1.29, wheelbase: 2.46, door: 1.28, paint: '#c8622a', wheels: 'multi', marks: ['dark']},
    {id: 'car-gt-coupe', name: {de: 'Sportcoupé', en: 'Sports coupé'}, keywords: ['sportcoupé', 'coupé', 'coupe', 'sportwagen', 'gt', 'gran turismo', 'frontmotor', 'lange haube', 'zweitürer', 'sports coupe', 'grand tourer'], length: 4.47, width: 1.9, mirrors: 2.05, height: 1.29, wheelbase: 2.56, door: 1.25, paint: '#d2a620', wheels: 'twin', marks: ['dark']},
    {id: 'car-roadster', name: {de: 'Roadster', en: 'Roadster'}, keywords: ['roadster', 'cabrio', 'cabriolet', 'zweisitzer', 'offen', 'sportwagen', 'spider', 'convertible', 'two-seater'], length: 4.02, width: 1.75, mirrors: 1.92, height: 1.24, wheelbase: 2.35, door: 1.16, paint: '#a8232a', wheels: 'star', marks: ['open']},
    {id: 'car-convertible', name: {de: 'Cabrio, Viersitzer', en: 'Four-seat convertible'}, keywords: ['cabrio', 'cabriolet', 'viersitzer', 'offen', 'verdeck', 'stoffdach', 'mittelklasse', 'convertible', 'soft top', 'four-seater'], length: 4.77, width: 1.84, mirrors: 2.05, height: 1.4, wheelbase: 2.85, door: 1.26, paint: '#8ea3b5', wheels: 'twin', marks: ['chrome', 'open']},
];

let fetched: Promise<void> | undefined, put: (x: ItemType) => void = () => undefined;
const told: (() => void)[] = [];
/** Brings the shapes of all cars and puts them into the catalogue; once. */
export function loadCars(): Promise<void> {
    return fetched ??= import('../cars/all.ts').then(m => {
        for (const x of m.carTypes()) put(x);
        for (const tell of told) tell();
    });
}
/** `into`: how a type gets into the catalogue in place of the one that was there. */
export function carsInto(into: (x: ItemType) => void): void {
    put = into;
}
/** Tells when the shapes have arrived: what was built of cars before is a block. */
export function onCars(tell: () => void): void {
    told.push(tell);
}

export const vehicles: ItemType[] = CARDS.map(c => carEntry(c, undefined, loadCars));
