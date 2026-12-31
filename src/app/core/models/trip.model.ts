export interface Trip {
  id: string; number: number; date: string; destination: string; vehicleType: string;
  contractor: string; driver: string; plate: string; base: number; overnight: number;
  returnCost: number; drop: number; fines: number; aging: number; holiday: number;
  transfers: number; notes: string;
}

export interface MonthlyRecord {
  id: string; client: string; month: string; year: number; name: string; trips: Trip[];
}

export const EXTRA_FIELDS = [
  ['overnight', 'المبيت'], ['returnCost', 'المرتجع'], ['drop', 'الدروب'],
  ['fines', 'موازين ومخالفات'], ['aging', 'تعتيق'], ['holiday', 'عطلة'], ['transfers', 'تحويلات']
] as const;

export function tripTotal(trip: Trip): number {
  return trip.base + EXTRA_FIELDS.reduce((sum, [key]) => sum + Number(trip[key] || 0), 0);
}
