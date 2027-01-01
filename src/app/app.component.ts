import { Component } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EXTRA_FIELDS, MonthlyRecord, Trip, tripTotal } from './core/models/trip.model';
import { RecordsService } from './core/services/records.service';
import { byUse, countRecords, countTrips, dayLabel, digits, fold, money, newestFirst, recordBase, recordTotal, weekdayLabel } from './core/utils/format';
import { ModalDirective } from './ui/modal.directive';
import { PlateComponent } from './ui/plate.component';
import { RecordDialogComponent } from './ui/record-dialog.component';
import { TripFormComponent } from './ui/trip-form.component';

type View = 'records' | 'clients' | 'people';
type NameKind = 'clients' | 'drivers' | 'contractors';

@Component({
  selector: 'app-root', standalone: true,
  imports: [NgTemplateOutlet, FormsModule, ModalDirective, PlateComponent, RecordDialogComponent, TripFormComponent],
  templateUrl: './app.component.html', styleUrl: './app.component.scss'
})
export class AppComponent {
  readonly views: Array<[View, string]> = [['records', 'السجلات'], ['clients', 'العملاء'], ['people', 'السائقون والسيارات']];
  readonly types = ['جامبو', 'دبابة'];
  view: View = 'records'; activeId = ''; query = ''; filterDriver = '';
  loginUsername = ''; loginPassword = ''; loginError = ''; signingIn = false;
  actionError = ''; toast = ''; highlightId = ''; exporting = false; loadFailed = false;
  newRecordFor: string | null = null; tripForm: { trip?: Trip } | null = null; choosingRecord = false;
  deleting: Trip | null = null; deletePending = false; deleteError = '';
  adding: NameKind | 'vehicles' | '' = ''; newName = ''; newType = 'جامبو'; addPending = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly money = money; readonly digits = digits; readonly dayLabel = dayLabel; readonly weekdayLabel = weekdayLabel;
  readonly countTrips = countTrips; readonly countRecords = countRecords; readonly recordTotal = recordTotal; readonly recordBase = recordBase; readonly tripTotal = tripTotal;

  constructor(public store: RecordsService) { if (store.authenticated) void this.loadData(); }

  get records(): MonthlyRecord[] { return newestFirst(this.store.records); }
  get active(): MonthlyRecord | undefined { return this.store.records.find(r => r.id === this.activeId) ?? this.records[0]; }
  get clients(): string[] { return byUse(this.store.catalogs.clients.map(item => item.name), this.store.records.map(r => r.client)); }
  get drivers() { return this.store.catalogs.drivers; }
  get contractors() { return this.store.catalogs.contractors; }
  get vehicles() { return this.store.catalogs.vehicles; }
  get recordDrivers(): string[] { return [...new Set(this.active?.trips.map(t => t.driver) ?? [])]; }
  get filtering(): boolean { return !!this.query.trim() || !!this.filterDriver; }
  get visibleTrips(): Trip[] {
    const query = fold(this.query);
    return [...(this.active?.trips ?? [])]
      .filter(t => (!this.filterDriver || t.driver === this.filterDriver) && (!query || fold([t.number, t.date, dayLabel(t.date), t.destination, t.driver, t.plate, t.contractor, t.notes].join(' ')).includes(query)))
      .sort((a, b) => a.number - b.number);
  }
  get visibleTotal(): number { return this.visibleTrips.reduce((sum, trip) => sum + tripTotal(trip), 0); }
  recordsOf(client: string): MonthlyRecord[] { return this.records.filter(r => r.client === client); }
  clientTotal(client: string): number { return this.recordsOf(client).reduce((sum, r) => sum + recordTotal(r), 0); }
  /** A second record for the same client and month is told apart by the end of its name. */
  suffix(record: MonthlyRecord): string { return /\(\d+\)$/.exec(record.name)?.[0].replace(/\d+/, n => digits(Number(n))) ?? ''; }
  extrasOf(trip: Trip): string { return EXTRA_FIELDS.filter(([key]) => trip[key]).map(([key, label]) => `${label} ${money(trip[key])}`).join('، '); }

  async loadData(): Promise<void> {
    this.loadFailed = false;
    try { await this.store.load(); this.actionError = ''; }
    catch (error) { if (this.store.authenticated) { this.loadFailed = true; this.actionError = this.store.errorMessage(error); } else this.loginError = 'انتهت الجلسة. سجّل الدخول مرة أخرى.'; }
  }
  async login(): Promise<void> {
    if (this.signingIn) return;
    this.signingIn = true; this.loginError = '';
    try { await this.store.login(this.loginUsername, this.loginPassword); this.loginPassword = ''; this.actionError = ''; this.loadFailed = false; }
    catch (error) { if (this.store.authenticated) { this.loadFailed = true; this.actionError = this.store.errorMessage(error); } else this.loginError = this.store.errorMessage(error); }
    finally { this.signingIn = false; }
  }
  logout(): void { this.store.logout(); this.activeId = ''; this.view = 'records'; this.tripForm = null; this.newRecordFor = null; }

  openRecord(record: MonthlyRecord): void {
    this.activeId = record.id; this.view = 'records'; this.query = ''; this.filterDriver = ''; this.choosingRecord = false; this.newRecordFor = null; this.actionError = '';
  }
  startRecord(client = ''): void { this.choosingRecord = false; this.newRecordFor = client; }
  tripSaved(trip: Trip): void {
    this.query = ''; this.filterDriver = ''; this.notify(`حُفظت النقلة رقم ${digits(trip.number)}`);
    this.highlightId = trip.id;
    setTimeout(() => document.getElementById(`trip-${trip.id}`)?.scrollIntoView({ block: 'center' }));
    setTimeout(() => { if (this.highlightId === trip.id) this.highlightId = ''; }, 3000);
  }
  askDelete(trip: Trip): void { this.deleteError = ''; this.deleting = trip; }
  async confirmDelete(): Promise<void> {
    if (!this.active || !this.deleting || this.deletePending) return;
    this.deletePending = true; this.deleteError = '';
    try { await this.store.deleteTrip(this.active, this.deleting.id); this.notify(`حُذفت النقلة رقم ${digits(this.deleting.number)}`); this.deleting = null; this.tripForm = null; }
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
      anchor.href = url; anchor.download = `كشف-${record.name}.xlsx`; anchor.click(); URL.revokeObjectURL(url); this.actionError = '';
    } catch (error) { this.actionError = this.store.errorMessage(error); }
    finally { this.exporting = false; }
  }
  private notify(text: string): void { this.toast = text; clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => this.toast = '', 3500); }
}
