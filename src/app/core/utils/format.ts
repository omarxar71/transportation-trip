import { MonthlyRecord, Trip, tripTotal } from '../models/trip.model';

export const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

const moneyFormat = new Intl.NumberFormat('ar-EG-u-nu-latn', { maximumFractionDigits: 2 });
const plainFormat = new Intl.NumberFormat('ar-EG-u-nu-latn', { useGrouping: false });
export const money = (value: number): string => moneyFormat.format(value);
/** Digits without a thousands separator, for years and trip numbers. */
export const digits = (value: number): string => plainFormat.format(value);

export function westernDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0));
}

/** Reads an amount typed with Arabic or Western digits. Empty is 0, unreadable is NaN. */
export function parseAmount(value: unknown): number {
  const text = westernDigits(String(value ?? '')).replace(/٫/g, '.').replace(/[٬،,\s]/g, '');
  return text === '' ? 0 : /^\d*\.?\d*$/.test(text) && text !== '.' ? Number(text) : NaN;
}

/** Folds spelling variants so search finds أحمد when احمد is typed. */
export function fold(value: string): string {
  return westernDigits(value).toLocaleLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ').trim();
}

export function countTrips(n: number): string {
  if (n === 0) return 'بدون نقلات';
  if (n === 1) return 'نقلة واحدة';
  if (n === 2) return 'نقلتان';
  const rest = n % 100;
  return `${digits(n)} ${rest >= 3 && rest <= 10 ? 'نقلات' : 'نقلة'}`;
}

export function countRecords(n: number): string {
  if (n === 0) return 'لا توجد سجلات';
  if (n === 1) return 'سجل واحد';
  if (n === 2) return 'سجلان';
  const rest = n % 100;
  return `${digits(n)} ${rest >= 3 && rest <= 10 ? 'سجلات' : 'سجلاً'}`;
}

/** Local calendar date. toISOString would give yesterday's date just after midnight in Cairo. */
export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function parseIso(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function shiftDay(value: string, days: number): string {
  const date = parseIso(value); date.setDate(date.getDate() + days); return isoDate(date);
}
const dayFormat = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
const weekdayFormat = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long' });
export const dayLabel = (value: string): string => value ? dayFormat.format(parseIso(value)) : '';
export const weekdayLabel = (value: string): string => value ? weekdayFormat.format(parseIso(value)) : '';

/**
 * Reads the day cell: a day number belongs to the record's month, and "3/1" names another month.
 * Returns '' when it is not a real date.
 */
export function readDay(text: string, record: { month: string; year: number }, today = new Date()): string {
  const parts = /^(\d{1,2})(?:\s*[/-]\s*(\d{1,2}))?$/.exec(westernDigits(text).trim());
  if (!parts) return '';
  const known = MONTHS.indexOf(record.month), own = known < 0 ? today.getMonth() : known;
  const day = Number(parts[1]), month = parts[2] ? Number(parts[2]) - 1 : own;
  // January written in a December record means the following January.
  const year = record.year + (month - own > 6 ? -1 : month - own < -6 ? 1 : 0);
  const date = new Date(year, month, day);
  return month >= 0 && month < 12 && date.getMonth() === month && date.getDate() === day ? isoDate(date) : '';
}
/** The shortest text that readDay turns back into the same date. */
export function writeDay(value: string, record: { month: string; year: number }, today = new Date()): string {
  if (!value) return '';
  const date = parseIso(value), known = MONTHS.indexOf(record.month);
  const own = known < 0 ? today.getMonth() : known;
  return date.getMonth() === own ? digits(date.getDate()) : `${digits(date.getDate())}/${digits(date.getMonth() + 1)}`;
}

export const recordTotal = (record: MonthlyRecord): number => record.trips.reduce((sum, trip) => sum + tripTotal(trip), 0);
export const recordBase = (record: MonthlyRecord): number => record.trips.reduce((sum, trip) => sum + trip.base, 0);

export function newestFirst(records: MonthlyRecord[]): MonthlyRecord[] {
  return [...records].sort((a, b) => b.year - a.year || MONTHS.indexOf(b.month) - MONTHS.indexOf(a.month));
}

/** Names ordered by how often they appear in the given values, unused names last. */
export function byUse(names: string[], used: string[]): string[] {
  const counts = new Map<string, number>();
  used.forEach(name => counts.set(name, (counts.get(name) ?? 0) + 1));
  return [...new Set(names)].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
}

/** The date a new trip starts on: today inside the record's month, otherwise its latest trip or first day. */
export function startingDate(record: MonthlyRecord, today = new Date()): string {
  const month = MONTHS.indexOf(record.month);
  if (month < 0 || (today.getFullYear() === record.year && today.getMonth() === month)) return isoDate(today);
  const last = record.trips.map(trip => trip.date).sort().at(-1);
  return last ?? isoDate(new Date(record.year, month, 1));
}

export function latestTrip(trips: Trip[]): Trip | undefined {
  return [...trips].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number)[0];
}
