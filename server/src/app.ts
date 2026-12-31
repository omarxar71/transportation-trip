import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from './db.js';
import { AuthRequest, requireAuth, signToken } from './auth.js';
import { parsed, recordInput, tripInput } from './validation.js';
import { buildWorkbook } from './workbook.js';
import { PostgresRateLimitStore } from './rate-limit-store.js';

const app = express();
const origin = process.env.FRONTEND_ORIGIN?.split(',').map(value => value.trim()).filter(Boolean) ?? ['http://localhost:4200'];
app.disable('x-powered-by');
// Vercel overwrites X-Forwarded-For with the real client address, so one hop can be trusted there.
if (process.env.VERCEL) app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin, credentials: false, methods: ['GET','POST','PUT','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization','Idempotency-Key'] }));
app.use(express.json({ limit: '100kb' }));

// Serverless instances do not share memory, so the real count lives in Postgres. The in-memory
// limit still applies per instance if the login_attempts table is missing.
const loginWindow = { windowMs: 15 * 60_000, limit: 10, legacyHeaders: false };
const instanceLoginLimit = rateLimit({ ...loginWindow, standardHeaders: false });
const sharedLoginLimit = rateLimit({ ...loginWindow, standardHeaders: true, store: new PostgresRateLimitStore(), passOnStoreError: true });

app.get('/api/health', async (_req, res) => {
  try { await pool.query('select 1'); res.json({ ok: true }); }
  catch { res.status(503).json({ ok: false }); }
});

app.post('/api/auth/login', instanceLoginLimit, sharedLoginLimit, async (req, res, next) => {
  try {
    const input = parsed(z.object({ username: z.string().trim().min(1).max(80), password: z.string().min(1).max(200) }), req.body);
    const result = await pool.query('select id, username, password_hash from app_users where username = $1 and active = true', [input.username.toLocaleLowerCase()]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(input.password, user.password_hash))) { res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' }); return; }
    res.json({ token: signToken(user.id), user: { id: user.id, username: user.username } });
  } catch (error) { next(error); }
});

app.use('/api', requireAuth);

app.get('/api/catalogs', async (_req, res, next) => {
  try {
    const [clients, drivers, vehicles, contractors, destinations] = await Promise.all([
      pool.query('select id, name from clients order by name'),
      pool.query('select d.id, d.name, d.default_vehicle_id, v.vehicle_type, v.plate from drivers d left join vehicles v on v.id=d.default_vehicle_id order by d.name'),
      pool.query('select id, vehicle_type as type, plate from vehicles where active = true order by vehicle_type, plate'),
      pool.query('select id, name from contractors order by name'),
      pool.query('select id, name from destinations order by name')
    ]);
    res.json({ clients: clients.rows, drivers: drivers.rows, vehicles: vehicles.rows, contractors: contractors.rows, destinations: destinations.rows });
  } catch (error) { next(error); }
});

app.post('/api/catalogs/:kind', async (req, res, next) => {
  try {
    const kind = z.enum(['clients','drivers','contractors','destinations','vehicles']).parse(req.params.kind);
    if (kind === 'vehicles') {
      const input = parsed(z.object({ type: z.enum(['جامبو','دبابة']), plate: z.string().trim().max(80).default('') }), req.body);
      const result = await pool.query('insert into vehicles(vehicle_type, plate) values($1,$2) returning id, vehicle_type as type, plate', [input.type, input.plate]);
      res.status(201).json(result.rows[0]); return;
    }
    const input = parsed(z.object({ name: z.string().trim().min(1).max(160) }), req.body);
    const table = { clients: 'clients', drivers: 'drivers', contractors: 'contractors', destinations: 'destinations' }[kind];
    const result = await pool.query(`insert into ${table}(name) values($1) on conflict(name) do update set name=excluded.name returning id, name`, [input.name]);
    res.status(201).json(result.rows[0]);
  } catch (error) { next(error); }
});

app.put('/api/drivers/:id/default-vehicle', async (req, res, next) => {
  try {
    const input = parsed(z.object({ vehicleId: z.string().uuid().nullable() }), req.body);
    const result = await pool.query('update drivers set default_vehicle_id=$1 where id=$2 returning id, name, default_vehicle_id', [input.vehicleId, req.params.id]);
    if (!result.rowCount) { res.status(404).json({ error: 'السائق غير موجود.' }); return; }
    res.json(result.rows[0]);
  } catch (error) { next(error); }
});

app.get('/api/records', async (_req, res, next) => {
  try {
    const result = await pool.query(`select r.id, r.client_id, c.name as client, r.month, r.year, r.name,
      count(t.id)::int as trip_count, coalesce(sum(t.base+t.overnight+t.return_cost+t.drop_cost+t.fines+t.aging+t.holiday+t.transfers),0)::numeric as total
      from monthly_records r join clients c on c.id=r.client_id left join trips t on t.record_id=r.id
      group by r.id,c.name order by r.year desc,r.created_at desc`);
    res.json(result.rows);
  } catch (error) { next(error); }
});

app.post('/api/records', async (req, res, next) => {
  try {
    const input = parsed(recordInput, req.body);
    const clientResult = await pool.query('insert into clients(name) values($1) on conflict(name) do update set name=excluded.name returning id', [input.client]);
    const name = input.name || `${input.client} - ${input.month} ${input.year}`;
    const result = await pool.query('insert into monthly_records(client_id,month,year,name) values($1,$2,$3,$4) returning *', [clientResult.rows[0].id,input.month,input.year,name]);
    res.status(201).json({ ...result.rows[0], client: input.client, trips: [] });
  } catch (error) { next(error); }
});

app.get('/api/records/:id', async (req, res, next) => {
  try {
    const record = await pool.query('select r.id,r.client_id,c.name as client,r.month,r.year,r.name from monthly_records r join clients c on c.id=r.client_id where r.id=$1', [req.params.id]);
    if (!record.rowCount) { res.status(404).json({ error: 'السجل غير موجود.' }); return; }
    const trips = await pool.query('select * from trips where record_id=$1 order by number', [req.params.id]);
    res.json({ ...record.rows[0], trips: trips.rows.map(mapTrip) });
  } catch (error) { next(error); }
});

app.post('/api/records/:id/trips', async (req: AuthRequest, res, next) => {
  const client = await pool.connect();
  try {
    const input = parsed(tripInput, req.body);
    const key = req.header('Idempotency-Key');
    if (key && (key.length < 8 || key.length > 160)) { res.status(400).json({ error: 'مفتاح الطلب غير صالح.' }); return; }
    await client.query('begin');
    if (key) {
      const reserved = await client.query('insert into idempotency_requests(user_id,request_key) values($1,$2) on conflict do nothing returning request_key', [req.userId,key]);
      if (!reserved.rowCount) {
        const prior = await client.query('select response_body from idempotency_requests where user_id=$1 and request_key=$2', [req.userId,key]);
        await client.query('rollback'); res.status(200).json(prior.rows[0]?.response_body); return;
      }
    }
    const numberResult = await client.query('update monthly_records set next_trip_number=next_trip_number+1 where id=$1 returning next_trip_number-1 as number', [req.params.id]);
    if (!numberResult.rowCount) { await client.query('rollback'); res.status(404).json({ error: 'السجل غير موجود.' }); return; }
    const inserted = await insertTrip(client, req.params.id, Number(numberResult.rows[0].number), input);
    const body = mapTrip(inserted.rows[0]);
    if (key) await client.query('update idempotency_requests set response_body=$3 where user_id=$1 and request_key=$2', [req.userId,key,JSON.stringify(body)]);
    await client.query('commit'); res.status(201).json(body);
  } catch (error) { await client.query('rollback').catch(() => undefined); next(error); }
  finally { client.release(); }
});

app.put('/api/records/:recordId/trips/:tripId', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const input = parsed(tripInput, req.body); await client.query('begin');
    const updated = await updateTrip(client, req.params.recordId, req.params.tripId, input);
    if (!updated.rowCount) { await client.query('rollback'); res.status(404).json({ error: 'النقلة غير موجودة.' }); return; }
    await client.query('commit'); res.json(mapTrip(updated.rows[0]));
  } catch (error) { await client.query('rollback').catch(() => undefined); next(error); }
  finally { client.release(); }
});

app.delete('/api/records/:recordId/trips/:tripId', async (req, res, next) => {
  try {
    const result = await pool.query('delete from trips where record_id=$1 and id=$2 returning id', [req.params.recordId,req.params.tripId]);
    if (!result.rowCount) { res.status(404).json({ error: 'النقلة غير موجودة.' }); return; }
    res.status(204).end();
  } catch (error) { next(error); }
});

app.get('/api/records/:id/export.xlsx', async (req, res, next) => {
  try {
    const [record, trips] = await Promise.all([
      pool.query('select r.name,r.month,r.year,c.name as client_name from monthly_records r join clients c on c.id=r.client_id where r.id=$1', [req.params.id]),
      pool.query('select * from trips where record_id=$1 order by number', [req.params.id])
    ]);
    if (!record.rowCount) { res.status(404).json({ error: 'السجل غير موجود.' }); return; }
    const file = await buildWorkbook(record.rows[0], trips.rows);
    const filename = `كشف-${record.rows[0].client_name}-${record.rows[0].month}-${record.rows[0].year}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="rahma-trips.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.send(file);
  } catch (error) { next(error); }
});

function mapTrip(row: Record<string, unknown>): Record<string, unknown> {
  return { id: row.id, number: Number(row.number), date: String(row.trip_date).slice(0,10), destination: row.destination_name, vehicleType: row.vehicle_type, contractor: row.contractor_name, driver: row.driver_name, plate: row.plate_snapshot, base: Number(row.base), overnight: Number(row.overnight), returnCost: Number(row.return_cost), drop: Number(row.drop_cost), fines: Number(row.fines), aging: Number(row.aging), holiday: Number(row.holiday), transfers: Number(row.transfers), notes: row.notes };
}

type TripData = z.infer<typeof tripInput>;
async function getDirectoryIds(client: import('pg').PoolClient, input: TripData) {
  const destination = await client.query('insert into destinations(name) values($1) on conflict(name) do update set name=excluded.name returning id', [input.destination]);
  const contractor = await client.query('insert into contractors(name) values($1) on conflict(name) do update set name=excluded.name returning id', [input.contractor]);
  const driver = await client.query('insert into drivers(name) values($1) on conflict(name) do update set name=excluded.name returning id', [input.driver]);
  const vehicle = await client.query('select id from vehicles where vehicle_type=$1 and plate=$2 and active=true limit 1', [input.vehicleType,input.plate]);
  const vehicleId = vehicle.rows[0]?.id ?? (await client.query('insert into vehicles(vehicle_type,plate) values($1,$2) returning id', [input.vehicleType,input.plate])).rows[0].id;
  return { destinationId: destination.rows[0].id, contractorId: contractor.rows[0].id, driverId: driver.rows[0].id, vehicleId };
}
async function insertTrip(client: import('pg').PoolClient, recordId: string, number: number, input: TripData) {
  const refs = await getDirectoryIds(client,input);
  return client.query(`insert into trips(record_id,number,trip_date,destination_id,destination_name,vehicle_id,vehicle_type,contractor_id,contractor_name,driver_id,driver_name,plate_snapshot,base,overnight,return_cost,drop_cost,fines,aging,holiday,transfers,notes)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) returning *`,
    [recordId,number,input.date,refs.destinationId,input.destination,refs.vehicleId,input.vehicleType,refs.contractorId,input.contractor,refs.driverId,input.driver,input.plate,input.base,input.overnight,input.returnCost,input.drop,input.fines,input.aging,input.holiday,input.transfers,input.notes]);
}
async function updateTrip(client: import('pg').PoolClient, recordId: string, tripId: string, input: TripData) {
  const refs = await getDirectoryIds(client,input);
  return client.query(`update trips set trip_date=$3,destination_id=$4,destination_name=$5,vehicle_id=$6,vehicle_type=$7,contractor_id=$8,contractor_name=$9,driver_id=$10,driver_name=$11,plate_snapshot=$12,base=$13,overnight=$14,return_cost=$15,drop_cost=$16,fines=$17,aging=$18,holiday=$19,transfers=$20,notes=$21 where record_id=$1 and id=$2 returning *`,
    [recordId,tripId,input.date,refs.destinationId,input.destination,refs.vehicleId,input.vehicleType,refs.contractorId,input.contractor,refs.driverId,input.driver,input.plate,input.base,input.overnight,input.returnCost,input.drop,input.fines,input.aging,input.holiday,input.transfers,input.notes]);
}

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const err = error as Error & { status?: number; details?: unknown; code?: string };
  if (err instanceof z.ZodError) { res.status(400).json({ error: 'الطلب غير صالح.', details: err.flatten() }); return; }
  if (err.code === '23503') { res.status(409).json({ error: 'لا يمكن حذف عنصر مرتبط بسجلات موجودة.' }); return; }
  if (err.code === '23505') { res.status(409).json({ error: 'هذا الاسم أو الرقم مستخدم بالفعل.' }); return; }
  const status = err.status || 500;
  if (status >= 500) console.error('API error:', err.message);
  res.status(status).json({ error: status >= 500 ? 'حدث خطأ في الخادم.' : err.message, ...(err.details ? { details: err.details } : {}) });
});

export default app;
