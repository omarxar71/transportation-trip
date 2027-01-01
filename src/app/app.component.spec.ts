import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { MonthlyRecord, Trip } from './core/models/trip.model';
import { RecordsService } from './core/services/records.service';
import { byUse, countTrips, fold, parseAmount, startingDate } from './core/utils/format';
import { TripFormComponent } from './ui/trip-form.component';

const trip = (over: Partial<Trip> = {}): Trip => ({ id: 't1', number: 1, date: '2026-12-10', destination: 'أسيوط', vehicleType: 'دبابة', contractor: 'محمود', driver: 'جمال', plate: 'أ ب ١', base: 4000, overnight: 0, returnCost: 0, drop: 0, fines: 0, aging: 0, holiday: 0, transfers: 0, notes: '', ...over });
const record = (over: Partial<MonthlyRecord> = {}): MonthlyRecord => ({ id: 'r1', client: 'النيل', month: 'ديسمبر', year: 2026, name: 'النيل - ديسمبر 2026', trips: [trip()], ...over });

describe('format helpers', () => {
  it('reads Arabic and Western amounts and rejects text', () => {
    expect(parseAmount('٣٬٥٠٠٫٥')).toBe(3500.5);
    expect(parseAmount('3,500')).toBe(3500);
    expect(parseAmount('')).toBe(0);
    expect(parseAmount('٣٠٠ج')).toBeNaN();
  });
  it('matches Arabic spelling variants', () => expect(fold('أحمد ١٢')).toBe(fold('احمد 12')));
  it('puts the most used names first', () => expect(byUse(['أ', 'ب'], ['ب'])).toEqual(['ب', 'أ']));
  it('agrees the noun with the count', () => expect([1, 2, 5, 11].map(countTrips)).toEqual(['نقلة واحدة', 'نقلتان', '5 نقلات', '11 نقلة']));
  it('starts a new trip inside the record month', () => {
    expect(startingDate(record(), new Date(2026, 11, 20))).toBe('2026-12-20');
    expect(startingDate(record(), new Date(2027, 0, 1))).toBe('2026-12-10');
    expect(startingDate(record({ trips: [] }), new Date(2027, 0, 1))).toBe('2026-12-01');
  });
});

describe('entry forms', () => {
  let store: RecordsService; let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(RecordsService); http = TestBed.inject(HttpTestingController);
    store.records = [record()];
    store.catalogs = { clients: [{ id: 'c', name: 'النيل' }], drivers: [{ id: 'd', name: 'جمال' }], vehicles: [{ id: 'v', type: 'دبابة', plate: 'أ ب ١' }], contractors: [{ id: 'k', name: 'محمود' }], destinations: [{ id: 'x', name: 'أسيوط' }] };
  });
  const openTripForm = (): TripFormComponent => {
    const fixture = TestBed.createComponent(TripFormComponent);
    fixture.componentInstance.record = store.records[0]; fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('fills the vehicle, contractor and last price, and keeps a typed price', () => {
    const form = openTripForm(); form.setDriver('جمال'); form.setDestination('أسيوط');
    expect([form.vehicleType, form.plate, form.contractor, form.base, form.carOpen]).toEqual(['دبابة', 'أ ب ١', 'محمود', '4,000', false]);
    form.base = '4500'; form.setDestination('قنا'); expect(form.base).toBe('4500');
  });
  it('asks for the car only when the driver is new, and drops the previous driver\'s car', () => {
    const form = openTripForm(); form.setDriver('جمال'); form.setDriver('سيد');
    expect([form.carOpen, form.plate, form.contractor]).toEqual([true, '', '']);
  });
  it('starts the month with its first trip, once, even when the trip has to be sent again', async () => {
    const form = openTripForm(); form.record = { ...record({ trips: [] }), id: '' };
    form.setDriver('جمال'); form.setDestination('أسيوط');
    const first = form.save(); const tick = () => new Promise(resolve => setTimeout(resolve));
    http.expectOne(r => r.url.endsWith('/records')).flush({ ...record({ trips: [] }), id: 'r2' }); await tick();
    http.expectOne(r => r.url.endsWith('/catalogs')).flush(store.catalogs); await tick();
    http.expectOne(r => r.url.endsWith('/records/r2/trips')).error(new ProgressEvent('error')); await first;
    void form.save();
    http.expectNone(r => r.url.endsWith('/records')); http.expectOne(r => r.url.endsWith('/records/r2/trips'));
  });
  it('sends one request on a double click and reuses its key on retry', async () => {
    const form = openTripForm(); form.setDriver('جمال'); form.destination = 'أسيوط'; form.base = '٥٠٠';
    const first = form.save(); void form.save();
    const failed = http.expectOne(r => r.method === 'POST'); const key = failed.request.headers.get('Idempotency-Key');
    failed.error(new ProgressEvent('error')); await first;
    expect(form.error).toBeTruthy();
    void form.save();
    expect(http.expectOne(r => r.method === 'POST').request.headers.get('Idempotency-Key')).toBe(key);
  });
});
