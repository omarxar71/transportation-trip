import { Component } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EXTRA_FIELDS, MonthlyRecord, Trip, tripTotal } from './core/models/trip.model';
import { RecordsService } from './core/services/records.service';
import { MONTHS, byUse, countTrips, dayLabel, digits, fold, money, newestFirst, recordTotal, weekdayLabel } from './core/utils/format';
import { ModalDirective } from './ui/modal.directive';
import { MonthsDialogComponent } from './ui/months-dialog.component';
import { PlateComponent } from './ui/plate.component';
import { TripFormComponent } from './ui/trip-form.component';

type NameKind = 'drivers' | 'contractors';

@Component({
  selector: 'app-root', standalone: true,
  imports: [NgTemplateOutlet, FormsModule, ModalDirective, MonthsDialogComponent, PlateComponent, TripFormComponent],
  templateUrl: './app.component.html', styleUrl: './app.component.scss'
})
export class AppComponent {
  readonly types = ['جامبو', 'دبابة'];
  people = false; query = ''; light = localStorage.getItem('rahma-theme') === 'light';
  /** The screen always shows one client and one month, starting with this month. */
  client = ''; month = new Date().getMonth(); year = new Date().getFullYear();
  /** Set only to show one particular record: a month named by hand, or one of two records for the same month. */
  recordId = '';
  choosingMonth = false; addingClient = false; clientName = ''; clientPending = false;
  form: { record: MonthlyRecord; trip?: Trip } | null = null;
  loginUsername = ''; loginPassword = ''; loginError = ''; signingIn = false; missing: 'username' | 'password' | '' = '';
  actionError = ''; toast = ''; highlightId = ''; exporting = false; loadFailed = false;
  deleting: Trip | null = null; deletePending = false; deleteError = '';
  adding: NameKind | 'vehicles' | '' = ''; newName = ''; newType = 'جامبو'; addPending = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly money = money; readonly digits = digits; readonly dayLabel = dayLabel; readonly weekdayLabel = weekdayLabel;
  readonly countTrips = countTrips; readonly recordTotal = recordTotal; readonly tripTotal = tripTotal;

  constructor(public store: RecordsService) {
    this.setTheme(this.light);
    if (store.authenticated) void this.loadData();
  }
  setTheme(light: boolean): void {
    this.light = light; localStorage.setItem('rahma-theme', light ? 'light' : 'dark');
    document.documentElement.dataset['theme'] = light ? 'light' : 'dark';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#f3f1ec' : '#0d0d0d');
  }

  get clients(): string[] { return byUse(this.store.catalogs.clients.map(c => c.name), this.store.records.map(r => r.client)); }
  get matching(): MonthlyRecord[] { return this.store.records.filter(r => r.client === this.client && r.month === MONTHS[this.month] && r.year === this.year); }
  /** Two records for one month are rare. When both hold trips, each can be chosen. */
  get twins(): MonthlyRecord[] { const filled = this.matching.filter(r => r.trips.length); return filled.length > 1 ? filled : []; }
  get active(): MonthlyRecord | undefined { return this.store.records.find(r => r.id === this.recordId) ?? this.matching.find(r => r.trips.length) ?? this.matching[0]; }
  get title(): string { const record = this.active; return record ? `${record.month} ${digits(record.year)}` : `${MONTHS[this.month]} ${digits(this.year)}`; }
  neighbour(by: number): string { return MONTHS[(this.month + by + 12) % 12]; }
  get drivers() { return this.store.catalogs.drivers; }
  get contractors() { return this.store.catalogs.contractors; }
  get vehicles() { return this.store.catalogs.vehicles; }
  get visibleTrips(): Trip[] {
    const query = fold(this.query);
    return [...(this.active?.trips ?? [])]
      .filter(t => (!query || fold([t.number, t.date, dayLabel(t.date), t.destination, t.driver, t.plate, t.contractor, t.notes].join(' ')).includes(query)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
  }
  get visibleTotal(): number { return this.visibleTrips.reduce((sum, trip) => sum + tripTotal(trip), 0); }
  extrasOf(trip: Trip): string { return EXTRA_FIELDS.filter(([key]) => trip[key]).map(([key, label]) => `${label} ${money(trip[key])}`).join('، '); }

  async loadData(): Promise<void> {
    this.loadFailed = false;
    try { await this.store.load(); this.start(); this.actionError = ''; }
    catch (error) { if (this.store.authenticated) { this.loadFailed = true; this.actionError = this.store.errorMessage(error); } else this.loginError = 'انتهت الجلسة. سجّل الدخول مرة أخرى.'; }
  }
  /** Opens on the client used last on this device, otherwise the one with the newest month. */
  private start(): void {
    const last = localStorage.getItem('rahma-client') ?? '';
    this.client = this.clients.includes(last) ? last : newestFirst(this.store.records)[0]?.client ?? this.clients[0] ?? '';
  }
  async login(): Promise<void> {
    if (this.signingIn) return;
    this.missing = !this.loginUsername.trim() ? 'username' : !this.loginPassword ? 'password' : '';
    if (this.missing) { document.getElementById(this.missing)?.focus(); return; }
    this.signingIn = true; this.loginError = '';
    try { await this.store.login(this.loginUsername, this.loginPassword); this.start(); this.loginPassword = ''; this.actionError = ''; this.loadFailed = false; }
    catch (error) { if (this.store.authenticated) { this.loadFailed = true; this.actionError = this.store.errorMessage(error); } else this.loginError = this.store.errorMessage(error); }
    finally { this.signingIn = false; }
  }
  logout(): void { this.store.logout(); this.people = false; this.form = null; this.recordId = ''; this.query = ''; }

  show(people: boolean): void { this.people = people; this.adding = ''; scrollTo({ top: 0 }); }
  chooseClient(name: string): void { this.client = name; this.recordId = ''; this.query = ''; localStorage.setItem('rahma-client', name); }
  turn(by: number): void { const date = new Date(this.year, this.month + by, 1); this.goTo(date.getMonth(), date.getFullYear()); }
  goTo(month: number, year: number): void { this.month = month; this.year = year; this.recordId = ''; this.query = ''; this.choosingMonth = false; }
  showRecord(record: MonthlyRecord): void { this.recordId = record.id; this.query = ''; this.choosingMonth = false; }
  startClient(): void { this.addingClient = true; this.clientName = ''; setTimeout(() => document.getElementById('new-client')?.focus()); }
  async addClient(): Promise<void> {
    const name = this.clientName.trim();
    if (!name || this.clientPending) return;
    this.clientPending = true;
    try { await this.store.addCatalog('clients', name); this.addingClient = false; this.actionError = ''; this.chooseClient(name); }
    catch (error) { this.actionError = this.store.errorMessage(error); }
    finally { this.clientPending = false; }
  }

  /** A month without trips has no record yet. The form creates it together with the first trip. */
  openForm(trip?: Trip): void {
    const month = MONTHS[this.month], { client, year } = this;
    this.form = { trip, record: this.active ?? { id: '', client, month, year, name: `${client} - ${month} ${year}`, trips: [] } };
  }
  tripSaved(trip: Trip): void {
    this.query = ''; this.notify('تم حفظ النقلة'); this.highlightId = trip.id;
    setTimeout(() => document.getElementById(`trip-${trip.id}`)?.scrollIntoView({ block: 'nearest' }));
    setTimeout(() => { if (this.highlightId === trip.id) this.highlightId = ''; }, 3000);
  }
  askDelete(trip: Trip): void { this.deleteError = ''; this.deleting = trip; }
  async confirmDelete(): Promise<void> {
    if (!this.active || !this.deleting || this.deletePending) return;
    this.deletePending = true; this.deleteError = '';
    try { await this.store.deleteTrip(this.active, this.deleting.id); this.notify('تم حذف النقلة'); this.deleting = null; this.form = null; }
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
