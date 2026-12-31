import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MonthlyRecord, Trip, EXTRA_FIELDS, tripTotal } from './core/models/trip.model';
import { RecordsService } from './core/services/records.service';

@Component({ selector: 'app-root', standalone: true, imports: [CommonModule, FormsModule], templateUrl: './app.component.html', styleUrl: './app.component.scss' })
export class AppComponent {
  view = 'records'; activeId = ''; query = ''; filterDriver = ''; editingId = ''; toast = '';
  showForm = false; loginUsername = ''; loginPassword = ''; loginError = ''; actionError = ''; savedMessage = ''; signingIn = false;
  form: Partial<Trip> = {};
  months = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  readonly extraFields = EXTRA_FIELDS;
  constructor(public store: RecordsService) {
    this.resetForm();
    if (store.authenticated) void this.loadData();
  }
  get clients(): string[] { return this.store.catalogs.clients.map(item => item.name); }
  get drivers(): string[] { return this.store.catalogs.drivers.map(item => item.name); }
  get contractors(): string[] { return this.store.catalogs.contractors.map(item => item.name); }
  get destinations(): string[] { return this.store.catalogs.destinations.map(item => item.name); }
  get vehicles(): Array<{ id: string; type: string; plate: string }> { return this.store.catalogs.vehicles; }
  get active(): MonthlyRecord | undefined { return this.store.records.find(r => r.id === this.activeId) ?? this.store.records[0]; }
  get total(): number { return this.active?.trips.reduce((sum, trip) => sum + tripTotal(trip), 0) ?? 0; }
  get formTotal(): number { return Number(this.form.base || 0) + EXTRA_FIELDS.reduce((sum, [key]) => sum + Number(this.form[key] || 0), 0); }
  get visibleTrips(): Trip[] {
    if (!this.active) return [];
    const q = this.query.trim().toLocaleLowerCase();
    return [...this.active.trips].filter(t => (!this.filterDriver || t.driver === this.filterDriver) && (!q || [t.number,t.date,t.destination,t.driver,t.plate,t.contractor].join(' ').toLocaleLowerCase().includes(q))).sort((a,b) => a.number-b.number);
  }
  async loadData(): Promise<void> {
    try { await this.store.load(); if (!this.activeId) this.activeId = this.store.records[0]?.id ?? ''; }
    catch (error) { this.actionError = this.store.errorMessage(error); if (!this.store.authenticated) this.store.logout(); }
  }
  async login(): Promise<void> {
    this.signingIn = true; this.loginError = '';
    try { await this.store.login(this.loginUsername, this.loginPassword); this.activeId = this.store.records[0]?.id ?? ''; this.actionError = ''; }
    catch (error) { this.loginError = this.store.errorMessage(error); }
    finally { this.signingIn = false; }
  }
  logout(): void { this.store.logout(); this.activeId = ''; this.showForm = false; }
  clientCount(client: string): number { return this.store.records.filter(r => r.client === client).length; }
  money(n: number): string { return new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(n); }
  normalizeAmount(field: keyof Trip): void {
    const values = this.form as Record<string, unknown>;
    const value = String(values[field as string] ?? '').trim();
    const english = value.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0)).replace(/٫/g, '.').replace(/٬/g, ',').replace(/,/g, '');
    const amount = Number(english);
    if (english === '') values[field as string] = 0;
    else if (Number.isFinite(amount)) values[field as string] = amount;
  }
  async addClient(): Promise<void> { const name = prompt('اسم العميل الجديد')?.trim(); if (name) await this.addCatalog('clients', name); }
  async addDriver(): Promise<void> { const name = prompt('اسم السائق الجديد')?.trim(); if (name) await this.addCatalog('drivers', name); }
  async addContractor(): Promise<void> { const name = prompt('اسم المقاول الجديد')?.trim(); if (name) await this.addCatalog('contractors', name); }
  async addCatalog(kind: 'clients'|'drivers'|'contractors'|'destinations', name: string): Promise<void> {
    try { await this.store.addCatalog(kind, name); this.actionError = ''; } catch (error) { this.actionError = this.store.errorMessage(error); }
  }
  async addVehicle(): Promise<void> {
    const type = prompt('نوع السيارة: جامبو أو دبابة'); if (type !== 'جامبو' && type !== 'دبابة') return;
    const plate = prompt('رقم السيارة (يمكن تركه فارغاً إذا لم يتوفر)') ?? '';
    try { await this.store.addVehicle(type, plate.trim()); this.actionError = ''; } catch (error) { this.actionError = this.store.errorMessage(error); }
  }
  defaultVehicleId(driverName: string): string { return this.store.catalogs.drivers.find(driver => driver.name === driverName)?.default_vehicle_id || ''; }
  async setDefaultVehicle(driverName: string, vehicleId: string): Promise<void> {
    const driver = this.store.catalogs.drivers.find(item => item.name === driverName); if (!driver) return;
    try { await this.store.setDefaultVehicle(driver.id, vehicleId || null); this.actionError = ''; }
    catch (error) { this.actionError = this.store.errorMessage(error); }
  }
  openForm(trip?: Trip): void {
    if (!this.active) {
      this.actionError = 'أنشئ سجلاً شهرياً أولاً، ثم أضف النقلة إليه.';
      return;
    }
    this.actionError = '';
    this.savedMessage = '';
    this.editingId = trip?.id ?? '';
    this.form = trip ? { ...trip } : { ...this.blank(), driver: this.form.driver || this.drivers[0] || '', contractor: this.form.contractor || this.contractors[0] || '', vehicleType: this.form.vehicleType || 'جامبو', plate: this.form.plate || '' };
    this.showForm = true;
  }
  driverChanged(name: string): void {
    this.form.driver = name;
    const driver = this.store.catalogs.drivers.find(item => item.name === name);
    const vehicle = this.store.catalogs.vehicles.find(item => item.id === driver?.default_vehicle_id);
    if (vehicle) { this.form.vehicleType = vehicle.type; this.form.plate = vehicle.plate; }
  }
  resetForm(): void { this.form = this.blank(); }
  private blank(): Partial<Trip> { return { date: new Date().toISOString().slice(0,10), destination:'', vehicleType:'جامبو', contractor:'', driver:'', plate:'', base:0, overnight:0, returnCost:0, drop:0, fines:0, aging:0, holiday:0, transfers:0, notes:'' }; }
  async saveTrip(): Promise<void> {
    if (!this.active) { this.actionError = 'أنشئ سجلاً شهرياً أولاً، ثم أضف النقلة إليه.'; return; }
    if (!this.form.date || !this.form.destination?.trim() || !this.form.contractor || !this.form.driver || !this.form.plate?.trim() || Number(this.form.base) <= 0) {
      this.actionError = 'أكمل كل الحقول المطلوبة، واجعل النولون أكبر من صفر.';
      return;
    }
    const record = this.active;
    const previous = this.editingId ? record.trips.find(t => t.id === this.editingId) : undefined;
    const trip = { ...this.blank(), ...this.form, id: previous?.id ?? '', number: previous?.number ?? 0 } as Trip;
    trip.destination = trip.destination.trim(); trip.plate = trip.plate.trim();
    try {
      const saved = await this.store.saveTrip(record, trip, !!previous);
      const repeated = { driver: saved.driver, contractor: saved.contractor, vehicleType: saved.vehicleType, plate: saved.plate };
      this.editingId = ''; this.form = { ...this.blank(), ...repeated }; this.actionError = '';
      this.savedMessage = `تم حفظ النقلة رقم ${saved.number} بنجاح. يمكنك تسجيل النقلة التالية.`;
      this.toast = `تم حفظ النقلة رقم ${saved.number}`; setTimeout(() => this.toast = '', 3500);
    } catch (error) { this.actionError = this.store.errorMessage(error); }
  }
  async deleteTrip(trip: Trip): Promise<void> {
    if (!this.active || !confirm(`حذف النقلة رقم ${trip.number}؟`)) return;
    try { await this.store.deleteTrip(this.active, trip.id); this.actionError = ''; } catch (error) { this.actionError = this.store.errorMessage(error); }
  }
  async createRecord(): Promise<void> {
    const client = prompt('اسم العميل', this.clients[0] ?? '')?.trim(); if (!client) return;
    const month = prompt('الشهر', this.months[new Date().getMonth()])?.trim(); if (!month) return;
    const year = Number(prompt('السنة', String(new Date().getFullYear()))); if (!year) return;
    try {
      const record = await this.store.addRecord({ client, month, year, name: `${client} - ${month} ${year}` });
      this.activeId = record.id; this.actionError = '';
    } catch (error) { this.actionError = this.store.errorMessage(error); }
  }
  async exportExcel(): Promise<void> {
    if (!this.active) return;
    try {
      const blob = await this.store.exportRecord(this.active.id);
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `كشف-${this.active.name}.xlsx`; anchor.click(); URL.revokeObjectURL(url); this.actionError = '';
    } catch (error) { this.actionError = this.store.errorMessage(error); }
  }
  tripTotal = tripTotal;
}
