import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { MonthlyRecord, Trip } from './core/models/trip.model';
import { RecordsService } from './core/services/records.service';
import { byUse, countTrips, fold, parseAmount, startingDate } from './core/utils/format';
import { RecordDialogComponent } from './ui/record-dialog.component';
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
  it('agrees the noun with the count', () => expect([1, 2, 5, 11].map(countTrips)).toEqual(['نقلة واحدة', 'نقلتان', '٥ نقلات', '١١ نقلة']));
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

  it('suggests the next month when this month already has a record', () => {
    const fixture = TestBed.createComponent(RecordDialogComponent); fixture.detectChanges();
    fixture.componentInstance.suggestMonth(new Date(2026, 11, 20));
    expect([fixture.componentInstance.month, fixture.componentInstance.year]).toEqual(['يناير', 2027]);
  });
  it('opens an existing month instead of creating a duplicate', () => {
    const fixture = TestBed.createComponent(RecordDialogComponent); fixture.detectChanges();
    const dialog = fixture.componentInstance; let opened: MonthlyRecord | undefined;
    dialog.opened.subscribe(value => opened = value);
    dialog.month = 'ديسمبر'; dialog.year = 2026; dialog.submit();
    expect(opened?.id).toBe('r1'); http.expectNone(() => true);
  });
  it('fills the vehicle, contractor and last price from earlier trips', () => {
    const form = openTripForm(); form.setDriver('جمال'); form.destination = 'أسيوط';
    expect([form.vehicleType, form.plate, form.contractor, form.lastPrice]).toEqual(['دبابة', 'أ ب ١', 'محمود', 4000]);
  });
  it('sends one request on a double click and reuses its key on retry', async () => {
    const form = openTripForm(); form.setDriver('جمال'); form.destination = 'أسيوط'; form.base = '٥٠٠';
    const first = form.save(false); void form.save(false);
    const failed = http.expectOne(r => r.method === 'POST'); const key = failed.request.headers.get('Idempotency-Key');
    failed.error(new ProgressEvent('error')); await first;
    expect(form.error).toBeTruthy();
    void form.save(false);
    expect(http.expectOne(r => r.method === 'POST').request.headers.get('Idempotency-Key')).toBe(key);
  });
});
