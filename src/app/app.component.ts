import { Component, HostListener, NgZone, QueryList, ViewChildren } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EXTRA_FIELDS, MonthlyRecord, Trip, tripTotal } from './core/models/trip.model';
import { RecordsService } from './core/services/records.service';
import { countTrips, dayLabel, digits, fold, money, newestFirst, recordTotal, weekdayLabel } from './core/utils/format';
import { LedgerRowComponent } from './ui/ledger-row.component';
import { ModalDirective } from './ui/modal.directive';
import { PlateComponent } from './ui/plate.component';
import { TripFormComponent } from './ui/trip-form.component';
import { TripStepsComponent } from './ui/trip-steps.component';
import { YearPageComponent } from './ui/year-page.component';

type View = 'ledger' | 'people';
type NameKind = 'drivers' | 'contractors';
const PHONE = '(max-width: 759px)';

@Component({
  selector: 'app-root', standalone: true,
  imports: [NgTemplateOutlet, FormsModule, LedgerRowComponent, ModalDirective, PlateComponent, TripFormComponent, TripStepsComponent, YearPageComponent],
  templateUrl: './app.component.html', styleUrl: './app.component.scss'
})
export class AppComponent {
  readonly views: Array<[View, string]> = [['ledger', 'الدفتر'], ['people', 'السائقون والسيارات']];
  readonly types = ['جامبو', 'دبابة'];
  view: View = 'ledger'; activeId = ''; query = '';
  light = localStorage.getItem('rahma-theme') === 'light';
  phone = matchMedia(PHONE).matches; editing = ''; stepping = false;
  /** What to do once the person agrees to drop a line they have not recorded. */
  leaving: (() => void) | null = null;
  @ViewChildren(LedgerRowComponent) private rows?: QueryList<LedgerRowComponent>;
  loginUsername = ''; loginPassword = ''; loginError = ''; signingIn = false; missing: 'username' | 'password' | '' = '';
  actionError = ''; toast = ''; highlightId = ''; exporting = false; loadFailed = false;
  openingAnother = false;
  deleting: Trip | null = null; deletePending = false; deleteError = '';
  adding: NameKind | 'vehicles' | '' = ''; newName = ''; newType = 'جامبو'; addPending = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly money = money; readonly digits = digits; readonly dayLabel = dayLabel; readonly weekdayLabel = weekdayLabel;
  readonly countTrips = countTrips; readonly recordTotal = recordTotal; readonly tripTotal = tripTotal;

  constructor(public store: RecordsService, zone: NgZone) {
    this.setTheme(this.light);
    matchMedia(PHONE).addEventListener('change', event => zone.run(() => this.phone = event.matches));
    if (store.authenticated) void this.loadData();
  }
  @HostListener('window:beforeunload', ['$event']) onUnload(event: Event): void { if (this.unsaved) event.preventDefault(); }

  get records(): MonthlyRecord[] { return newestFirst(this.store.records); }
  get active(): MonthlyRecord | undefined { return this.store.records.find(r => r.id === this.activeId) ?? this.records[0]; }
  setTheme(light: boolean): void {
    this.light = light; localStorage.setItem('rahma-theme', light ? 'light' : 'dark');
    document.documentElement.dataset['theme'] = light ? 'light' : 'dark';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#f3f1ec' : '#0d0d0d');
  }
  /** The open month, as a list so that changing the month starts a clean line. */
  get open(): MonthlyRecord[] { return this.active ? [this.active] : []; }
  get siblings(): MonthlyRecord[] { const a = this.active; return a ? this.store.records.filter(r => r.client === a.client && r.month === a.month && r.year === a.year) : []; }
  get editedTrip(): Trip | undefined { return this.active?.trips.find(t => t.id === this.editing); }
  get unsaved(): boolean { return !!this.rows?.some(row => row.dirty); }
  get drivers() { return this.store.catalogs.drivers; }
  get contractors() { return this.store.catalogs.contractors; }
  get vehicles() { return this.store.catalogs.vehicles; }
  get visibleTrips(): Trip[] {
    const query = fold(this.query);
    return [...(this.active?.trips ?? [])]
      .filter(t => (t.id === this.editing || !query || fold([t.number, t.date, dayLabel(t.date), t.destination, t.driver, t.plate, t.contractor, t.notes].join(' ')).includes(query)))
      .sort((a, b) => a.number - b.number);
  }
  get visibleTotal(): number { return this.visibleTrips.reduce((sum, trip) => sum + tripTotal(trip), 0); }
  nextNumber(record: MonthlyRecord): number { return Math.max(0, ...record.trips.map(t => t.number)) + 1; }
  /** With a single addition the amount above it is already its own, so only its name is needed. */
  extrasUnder(trip: Trip): string { const used = EXTRA_FIELDS.filter(([key]) => trip[key]); return used.length === 1 ? used[0][1] : this.extrasOf(trip); }
  extrasOf(trip: Trip): string { return EXTRA_FIELDS.filter(([key]) => trip[key]).map(([key, label]) => `${label} ${money(trip[key])}`).join('، '); }

  async loadData(): Promise<void> {
    this.loadFailed = false;
    try { await this.store.load(); this.pin(); this.actionError = ''; }
    catch (error) { if (this.store.authenticated) { this.loadFailed = true; this.actionError = this.store.errorMessage(error); } else this.loginError = 'انتهت الجلسة. سجّل الدخول مرة أخرى.'; }
  }
  /** Keeps the newest month open by its id, so adding another month never swaps it from under a half-written line. */
  private pin(): void { this.activeId = this.active?.id ?? ''; }
  async login(): Promise<void> {
    if (this.signingIn) return;
    this.missing = !this.loginUsername.trim() ? 'username' : !this.loginPassword ? 'password' : '';
    if (this.missing) { document.getElementById(this.missing)?.focus(); return; }
    this.signingIn = true; this.loginError = '';
    try { await this.store.login(this.loginUsername, this.loginPassword); this.pin(); this.loginPassword = ''; this.actionError = ''; this.loadFailed = false; }
    catch (error) { if (this.store.authenticated) { this.loadFailed = true; this.actionError = this.store.errorMessage(error); } else this.loginError = this.store.errorMessage(error); }
    finally { this.signingIn = false; }
  }
  logout(): void { this.leave(() => { this.store.logout(); this.activeId = ''; this.view = 'ledger'; this.editing = ''; this.stepping = false; this.query = ''; }); }

  /** Runs the action now, or after asking when it would drop a line that is still being written. */
  leave(action: () => void, rows = this.rows?.toArray() ?? []): void { if (rows.some(row => row.dirty)) this.leaving = action; else action(); }
  dropLine(): void { const action = this.leaving; this.leaving = null; action?.(); }
  go(view: View): void { if (view !== this.view) this.leave(() => { this.view = view; this.editing = ''; }); }
  openRecord(record: MonthlyRecord): void {
    if (record.id === this.active?.id) { this.activeId = record.id; return; }
    this.leave(() => { this.activeId = record.id; this.query = ''; this.editing = ''; this.actionError = ''; scrollTo({ top: 0 }); });
  }
  async openAnother(record: MonthlyRecord): Promise<void> {
    if (this.openingAnother) return;
    this.openingAnother = true;
    const { client, month, year } = record;
    try { this.openRecord(await this.store.addRecord({ client, month, year, name: `${client} - ${month} ${year} (${this.siblings.length + 1})` })); this.actionError = ''; }
    catch (error) { this.actionError = this.store.errorMessage(error); }
    finally { this.openingAnother = false; }
  }
  edit(trip: Trip): void { if (trip.id !== this.editing) this.leave(() => this.editing = trip.id, this.rows?.filter(row => !!row.trip)); }
  tripSaved(trip: Trip): void {
    this.query = ''; this.notify(`سُجّلت النقلة رقم ${digits(trip.number)}`);
    this.highlightId = trip.id;
    setTimeout(() => document.getElementById(`trip-${trip.id}`)?.scrollIntoView({ block: 'nearest' }));
    setTimeout(() => { if (this.highlightId === trip.id) this.highlightId = ''; }, 3000);
  }
  askDelete(trip: Trip): void { this.deleteError = ''; this.deleting = trip; }
  async confirmDelete(): Promise<void> {
    if (!this.active || !this.deleting || this.deletePending) return;
    this.deletePending = true; this.deleteError = '';
    try { await this.store.deleteTrip(this.active, this.deleting.id); this.notify(`حُذفت النقلة رقم ${digits(this.deleting.number)}`); this.deleting = null; this.editing = ''; }
    catch (error) { this.deleteError = this.store.errorMessage(error); }
    finally { this.deletePending = false; }
  }

  startAdding(kind: NameKind | 'vehicles'): void {
    this.adding = this.adding === kind ? '' : kind; this.newName = ''; this.newType = 'جامبو';
    if (this.adding) setTimeout(() => document.getElementById('new-name')?.focus());
  }
  async add(): Promise<void> {
    const kind = this.adding, name = this.newName.trim();
    if (!kind || (!name && kind !== 'vehicles') || this.addPending) return;
    this.addPending = true;
    try {
      if (kind === 'vehicles') await this.store.addVehicle(this.newType, name); else await this.store.addCatalog(kind, name);
      this.adding = ''; this.actionError = ''; this.notify(`تمت إضافة ${name || this.newType}`);
    } catch (error) { this.actionError = this.store.errorMessage(error); }
    finally { this.addPending = false; }
  }
  async setDefaultVehicle(driverId: string, vehicleId: string): Promise<void> {
    try { await this.store.setDefaultVehicle(driverId, vehicleId || null); this.actionError = ''; this.notify('حُفظت سيارة السائق'); }
    catch (error) { this.actionError = this.store.errorMessage(error); }
  }
  async exportExcel(): Promise<void> {
    const record = this.active;
    if (!record || this.exporting) return;
    this.exporting = true;
    try {
      const url = URL.createObjectURL(await this.store.exportRecord(record.id)); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `كشف-${record.name}.xlsx`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); this.actionError = '';
    } catch (error) { this.actionError = this.store.errorMessage(error); }
    finally { this.exporting = false; }
  }
  private notify(text: string): void { this.toast = text; clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => this.toast = '', 3500); }
}
