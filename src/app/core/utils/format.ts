import { MonthlyRecord, Trip, tripTotal } from '../models/trip.model';

export const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

const moneyFormat = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });
const plainFormat = new Intl.NumberFormat('ar-EG', { useGrouping: false });
export const money = (value: number): string => moneyFormat.format(value);
/** Arabic digits without a thousands separator, for years and trip numbers. */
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
const dayFormat = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' });
const weekdayFormat = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });
export const dayLabel = (value: string): string => value ? dayFormat.format(parseIso(value)) : '';
export const weekdayLabel = (value: string): string => value ? weekdayFormat.format(parseIso(value)) : '';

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
