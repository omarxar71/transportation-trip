import { Component, ElementRef, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EXTRA_FIELDS, MonthlyRecord, Trip } from '../core/models/trip.model';
import { RecordsService } from '../core/services/records.service';
import { MONTHS, byUse, dayLabel, digits, isoDate, latestTrip, money, parseAmount, parseIso, shiftDay, startingDate, weekdayLabel } from '../core/utils/format';
import { ModalDirective } from './modal.directive';
import { PickerComponent } from './picker.component';

type ExtraKey = typeof EXTRA_FIELDS[number][0];
type Problem = 'date' | 'driver' | 'plate' | 'contractor' | 'destination' | 'base' | ExtraKey;

@Component({
  selector: 'app-trip-form', standalone: true, imports: [FormsModule, ModalDirective, PickerComponent],
  templateUrl: './trip-form.component.html'
})
export class TripFormComponent implements OnInit {
  @Input({ required: true }) record!: MonthlyRecord;
  @Input() trip?: Trip;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<Trip>();
  @Output() remove = new EventEmitter<Trip>();

  readonly extras = EXTRA_FIELDS; readonly types = ['جامبو', 'دبابة'];
  readonly money = money; readonly digits = digits; readonly dayLabel = dayLabel; readonly weekdayLabel = weekdayLabel;
  readonly today = isoDate(new Date()); readonly yesterday = shiftDay(this.today, -1);
  date = ''; driver = ''; vehicleType = ''; plate = ''; contractor = ''; destination = ''; base = ''; notes = '';
  amounts: Partial<Record<ExtraKey, string>> = {};
  showNotes = false; saving = false; error = ''; confirmation = ''; asking = false;
  problems: Partial<Record<Problem, string>> = {};
  drivers: string[] = []; contractors: string[] = []; destinations: string[] = []; plates: string[] = [];
  private allTrips: Trip[] = []; private initial = ''; private attempt = { body: '', key: '' };

  constructor(private store: RecordsService, private host: ElementRef<HTMLElement>) {}

  ngOnInit(): void {
    this.refreshLists();
    const trip = this.trip;
    if (trip) {
      Object.assign(this, { date: trip.date, driver: trip.driver, vehicleType: trip.vehicleType, plate: trip.plate, contractor: trip.contractor, destination: trip.destination, base: money(trip.base), notes: trip.notes });
      for (const [key] of EXTRA_FIELDS) if (trip[key]) this.amounts[key] = money(trip[key]);
      this.showNotes = !!trip.notes;
    } else { this.date = startingDate(this.record); this.vehicleType = 'جامبو'; }
    this.initial = this.snapshot();
  }
  private refreshLists(): void {
    const { catalogs, records } = this.store;
    this.allTrips = records.flatMap(record => record.trips);
    const names = (items: Array<{ name: string }>) => items.map(item => item.name);
    this.drivers = byUse(names(catalogs.drivers), this.allTrips.map(t => t.driver));
    this.contractors = byUse(names(catalogs.contractors), this.allTrips.map(t => t.contractor));
    // Places this client already sends to come first.
    const own = records.filter(r => r.client === this.record.client).flatMap(r => r.trips).map(t => t.destination);
    this.destinations = byUse(byUse(names(catalogs.destinations), this.allTrips.map(t => t.destination)), own);
    this.plates = byUse(catalogs.vehicles.map(v => v.plate).filter(Boolean), this.allTrips.map(t => t.plate));
  }

  get total(): number { return [this.base, ...Object.values(this.amounts)].reduce((sum, value) => sum + (parseAmount(value) || 0), 0); }
  get unusedExtras() { return EXTRA_FIELDS.filter(([key]) => this.amounts[key] === undefined); }
  get usedExtras() { return EXTRA_FIELDS.filter(([key]) => this.amounts[key] !== undefined); }
  get dirty(): boolean { return this.snapshot() !== this.initial; }
  get outsideMonth(): boolean { return !!this.date && !this.inMonth(this.date); }
  get currentMonth(): boolean { return this.inMonth(this.today); }
  private inMonth(value: string): boolean {
    const month = MONTHS.indexOf(this.record.month), date = parseIso(value);
    return month < 0 || (date.getMonth() === month && date.getFullYear() === this.record.year);
  }
  /** What the last trip to this destination with this vehicle type cost. */
  get lastPrice(): number | undefined {
    if (parseAmount(this.base) !== 0) return undefined;
    const destination = this.destination.trim();
    const same = this.allTrips.filter(t => t.destination === destination && t.vehicleType === this.vehicleType && t.id !== this.trip?.id);
    return latestTrip(same)?.base;
  }

  clear(problem: Problem): void { delete this.problems[problem]; }
  step(days: number): void { if (this.date) this.date = shiftDay(this.date, days); }
  setDriver(name: string): void {
    this.driver = name; delete this.problems.driver;
    const entry = this.store.catalogs.drivers.find(item => item.name === name);
    if (!entry) return;
    const vehicle = this.store.catalogs.vehicles.find(item => item.id === entry.default_vehicle_id);
    const last = this.trip ? undefined : latestTrip(this.allTrips.filter(t => t.driver === name));
    if (vehicle || last) { this.vehicleType = vehicle?.type ?? last!.vehicleType; this.plate = vehicle?.plate || last?.plate || this.plate; delete this.problems.plate; }
    if (last) { this.contractor = last.contractor; delete this.problems.contractor; }
  }
  setPlate(plate: string): void {
    this.plate = plate; delete this.problems.plate;
    const types = new Set(this.store.catalogs.vehicles.filter(v => v.plate === plate).map(v => v.type));
    if (plate && types.size === 1) this.vehicleType = [...types][0];
  }
  usePrice(value: number): void { this.base = money(value); delete this.problems.base; }
  addExtra(key: ExtraKey): void { this.amounts[key] = ''; this.focus(`trip-${key}`); }
  removeExtra(key: ExtraKey): void { delete this.amounts[key]; delete this.problems[key]; }
  tidyBase(): void { const n = parseAmount(this.base); if (n) this.base = money(n); }
  tidyExtra(key: ExtraKey): void { const n = parseAmount(this.amounts[key]); if (n) this.amounts[key] = money(n); }
  openNotes(): void { this.showNotes = true; this.focus('trip-notes'); }

  dismiss(): void { if (this.saving) return; if (this.dirty && !this.asking) this.asking = true; else if (this.asking) this.asking = false; else this.closed.emit(); }

  async save(another: boolean): Promise<void> {
    if (this.saving || !this.validate()) return;
    const extra = (key: ExtraKey) => parseAmount(this.amounts[key]);
    const trip: Trip = {
      id: this.trip?.id ?? '', number: this.trip?.number ?? 0, date: this.date, destination: this.destination.trim(), vehicleType: this.vehicleType,
      contractor: this.contractor.trim(), driver: this.driver.trim(), plate: this.plate.trim(), base: parseAmount(this.base), notes: this.notes.trim(),
      overnight: extra('overnight'), returnCost: extra('returnCost'), drop: extra('drop'), fines: extra('fines'), aging: extra('aging'), holiday: extra('holiday'), transfers: extra('transfers')
    };
    // Retrying the same trip after a lost connection reuses its key, so the server stores it once.
    const body = JSON.stringify(trip);
    if (this.attempt.body !== body) this.attempt = { body, key: crypto.randomUUID() };
    this.saving = true; this.error = ''; this.confirmation = '';
    try {
      const saved = await this.store.saveTrip(this.record, trip, !!this.trip, this.attempt.key);
      this.attempt = { body: '', key: '' };
      this.saved.emit(saved);
      if (!another) { this.closed.emit(); return; }
      this.confirmation = `حُفظت النقلة رقم ${digits(saved.number)}. سجّل النقلة التالية.`;
      this.destination = ''; this.base = ''; this.amounts = {}; this.notes = ''; this.showNotes = false; this.problems = {};
      this.refreshLists(); this.initial = this.snapshot();
      this.host.nativeElement.querySelector('.dialog-body')?.scrollTo({ top: 0 });
    } catch (error) { this.error = this.store.errorMessage(error); }
    finally { this.saving = false; }
  }
  private validate(): boolean {
    const found: Partial<Record<Problem, string>> = {};
    if (!this.date) found.date = 'اختر تاريخ النقلة.';
    if (!this.driver.trim()) found.driver = 'اختر السائق أو اكتب اسمه.';
    if (!this.plate.trim()) found.plate = 'اكتب رقم السيارة.';
    if (!this.contractor.trim()) found.contractor = 'اختر المقاول أو اكتب اسمه.';
    if (!this.destination.trim()) found.destination = 'اختر الوجهة أو اكتبها.';
    const base = parseAmount(this.base);
    if (Number.isNaN(base)) found.base = 'اكتب النولون بالأرقام فقط.'; else if (base <= 0) found.base = 'اكتب قيمة النولون.';
    for (const [key] of EXTRA_FIELDS) if (Number.isNaN(parseAmount(this.amounts[key]))) found[key] = 'اكتب المبلغ بالأرقام فقط.';
    this.problems = found; this.asking = false;
    const order: Problem[] = ['date', 'driver', 'plate', 'contractor', 'destination', 'base', ...EXTRA_FIELDS.map(([key]) => key)];
    const first = order.find(key => found[key]);
    if (first) this.focus(`trip-${first}`);
    return !first;
  }
  private focus(id: string): void { setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus()); }
  private snapshot(): string {
    return JSON.stringify([this.date, this.driver, this.vehicleType, this.plate, this.contractor, this.destination, this.base, this.notes, Object.entries(this.amounts).filter(([, v]) => v)]);
  }
}
