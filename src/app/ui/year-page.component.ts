import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MonthlyRecord } from '../core/models/trip.model';
import { RecordsService } from '../core/services/records.service';
import { MONTHS, byUse, digits, money, recordTotal } from '../core/utils/format';

/** The year at a glance: a line for each month, a column for each client. An empty box opens that month. */
@Component({ selector: 'app-year-page', standalone: true, imports: [FormsModule], templateUrl: './year-page.component.html', styleUrl: './year-page.component.scss' })
export class YearPageComponent implements OnInit {
  @Input() activeId = '';
  @Output() opened = new EventEmitter<MonthlyRecord>();
  readonly months = MONTHS; readonly money = money; readonly digits = digits;
  year = new Date().getFullYear(); picked: { client: string; month: string } | null = null;
  saving = false; error = ''; adding = false; clientName = '';
  constructor(private store: RecordsService) {}

  ngOnInit(): void { this.year = this.store.records.find(r => r.id === this.activeId)?.year ?? this.year; }
  get clients(): string[] { return byUse(this.store.catalogs.clients.map(c => c.name), this.store.records.map(r => r.client)); }
  get inYear(): MonthlyRecord[] { return this.store.records.filter(r => r.year === this.year); }
  /** Records whose month was typed by hand in the old version and is not a month name. */
  get unplaced(): MonthlyRecord[] { return this.inYear.filter(r => !MONTHS.includes(r.month)); }
  at(client: string, month: string): MonthlyRecord[] { return this.inYear.filter(r => r.client === client && r.month === month); }
  sum(records: MonthlyRecord[]): number { return records.reduce((total, record) => total + recordTotal(record), 0); }
  ofClient(client: string): MonthlyRecord[] { return this.inYear.filter(r => r.client === client); }
  isActive(records: MonthlyRecord[]): boolean { return !this.picked && records.some(r => r.id === this.activeId); }
  isPicked(client: string, month: string): boolean { return this.picked?.client === client && this.picked.month === month; }
  turn(by: number): void { this.year += by; this.picked = null; }
  press(client: string, month: string): void {
    const records = this.at(client, month);
    if (records.length) { this.picked = null; this.opened.emit(records.find(r => r.id === this.activeId) ?? records[0]); } else { this.picked = { client, month }; this.error = ''; }
  }
  async open(): Promise<void> {
    if (!this.picked || this.saving) return;
    const { client, month } = this.picked;
    this.saving = true; this.error = '';
    try { const record = await this.store.addRecord({ client, month, year: this.year, name: `${client} - ${month} ${this.year}` }); this.picked = null; this.opened.emit(record); }
    catch (error) { this.error = this.store.errorMessage(error); }
    finally { this.saving = false; }
  }
  startClient(): void { this.adding = true; this.clientName = ''; setTimeout(() => document.getElementById('new-client')?.focus()); }
  async addClient(): Promise<void> {
    const name = this.clientName.trim();
    if (!name || this.saving) return;
    this.saving = true; this.error = '';
    try { await this.store.addCatalog('clients', name); this.adding = false; }
    catch (error) { this.error = this.store.errorMessage(error); }
    finally { this.saving = false; }
  }
}
