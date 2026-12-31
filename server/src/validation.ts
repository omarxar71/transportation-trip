import { z } from 'zod';

export const recordInput = z.object({
  client: z.string().trim().min(1).max(160), month: z.string().trim().min(1).max(30),
  year: z.number().int().min(2000).max(2200), name: z.string().trim().min(1).max(200).optional()
});

const amount = z.coerce.number().finite().nonnegative().max(99_999_999_999.99);
export const tripInput = z.object({
  date: z.string().date(), destination: z.string().trim().min(1).max(300),
  vehicleType: z.enum(['جامبو', 'دبابة']), contractor: z.string().trim().min(1).max(160),
  driver: z.string().trim().min(1).max(160), plate: z.string().trim().min(1).max(80),
  base: z.coerce.number().finite().positive().max(99_999_999_999.99),
  overnight: amount.default(0), returnCost: amount.default(0), drop: amount.default(0),
  fines: amount.default(0), aging: amount.default(0), holiday: amount.default(0), transfers: amount.default(0),
  notes: z.string().max(5000).default('')
});

export function parsed<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw Object.assign(new Error('تحقق من الحقول المدخلة.'), { status: 400, details: result.error.flatten().fieldErrors });
  return result.data;
}
