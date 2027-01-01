import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { MonthlyRecord, Trip } from './core/models/trip.model';
import { RecordsService } from './core/services/records.service';
import { byUse, countTrips, fold, parseAmount, readDay, startingDate, writeDay } from './core/utils/format';
import { LedgerRowComponent } from './ui/ledger-row.component';
import { TripFormComponent } from './ui/trip-form.component';
import { TripStepsComponent } from './ui/trip-steps.component';
import { YearPageComponent } from './ui/year-page.component';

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

describe('day cell', () => {
  const december = { month: 'ديسمبر', year: 2026 };
  it('reads a day of the record month or another month', () => {
    expect(readDay('٢٦', december)).toBe('2026-12-26');
    expect(readDay('3/1', december)).toBe('2027-01-03');
    expect(readDay('32', december)).toBe(''); expect(readDay('31/11', december)).toBe(''); expect(readDay('غداً', december)).toBe('');
  });
  it('writes a date it can read back', () => { for (const day of ['2026-12-05', '2027-01-03', '2026-11-30']) expect(readDay(writeDay(day, december), december)).toBe(day); });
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

  it('opens an existing month from the year page and asks before adding a new one', () => {
    const fixture = TestBed.createComponent(YearPageComponent); fixture.componentInstance.activeId = 'r1'; fixture.detectChanges();
    const page = fixture.componentInstance; let opened: MonthlyRecord | undefined;
    page.opened.subscribe(value => opened = value);
    page.press('النيل', 'ديسمبر'); expect(opened?.id).toBe('r1');
    page.press('النيل', 'يناير'); expect(page.picked).toEqual({ client: 'النيل', month: 'يناير' });
    http.expectNone(() => true);
  });
  it('asks for the vehicle in the ledger line only when the driver is new', () => {
    const fixture = TestBed.createComponent(LedgerRowComponent);
    fixture.componentInstance.record = store.records[0]; fixture.detectChanges();
    const row = fixture.componentInstance;
    row.enter('driver'); row.take('جمال'); expect([row.more, row.cell]).toEqual([false, 'destination']);
    row.enter('driver'); row.plate = ''; row.contractor = ''; row.typeDriver('سيد'); row.key(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(row.more).toBeTrue();
  });
  it('skips the phone questions that the driver already answers', () => {
    const fixture = TestBed.createComponent(TripStepsComponent);
    fixture.componentInstance.record = store.records[0]; fixture.detectChanges();
    const steps = fixture.componentInstance;
    steps.pickDay('2026-12-12'); expect(steps.step).toBe('driver');
    steps.pick('جمال'); expect(steps.step).toBe('destination');
    steps.pick('أسيوط'); steps.takePrice(4000); expect(steps.step).toBe('review');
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
