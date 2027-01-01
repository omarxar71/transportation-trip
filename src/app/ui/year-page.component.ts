import { Component, ElementRef, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MonthlyRecord } from '../core/models/trip.model';
import { RecordsService } from '../core/services/records.service';
import { MONTHS, byUse, countTrips, digits, money, newestFirst, recordTotal } from '../core/utils/format';

/** Chooses what the window shows: a client across the top, then a month of the year. A month without a record can be opened here. */
@Component({ selector: 'app-year-page', standalone: true, imports: [FormsModule], templateUrl: './year-page.component.html', styleUrl: './year-page.component.scss' })
export class YearPageComponent implements OnChanges {
  @Input() activeId = '';
  @Output() opened = new EventEmitter<MonthlyRecord>();
  readonly months = MONTHS; readonly money = money; readonly digits = digits; readonly countTrips = countTrips;
  year = new Date().getFullYear(); client = ''; picked = '';
  saving = false; error = ''; adding = false; clientName = '';
  constructor(private store: RecordsService, private host: ElementRef<HTMLElement>) {}

  ngOnChanges(): void {
    const active = this.store.records.find(r => r.id === this.activeId);
    if (active) { this.year = active.year; this.client = active.client; } else this.client ||= this.clients[0] ?? '';
    this.picked = '';
    // On a phone the months are a strip, so bring the open one into view.
    setTimeout(() => {
      const strip = this.host.nativeElement.querySelector('.month-list'), on = strip?.querySelector('.on');
      if (strip && on && strip.scrollWidth > strip.clientWidth) strip.scrollBy({ left: on.getBoundingClientRect().left - strip.getBoundingClientRect().left - strip.clientWidth / 2 + on.clientWidth / 2 });
    });
  }
  get clients(): string[] { return byUse(this.store.catalogs.clients.map(c => c.name), this.store.records.map(r => r.client)); }
  get inYear(): MonthlyRecord[] { return this.store.records.filter(r => r.year === this.year && r.client === this.client); }
  /** Records whose month was typed by hand in the first version and is not a month name. */
  get unplaced(): MonthlyRecord[] { return this.inYear.filter(r => !MONTHS.includes(r.month)); }
  at(month: string): MonthlyRecord[] { return this.inYear.filter(r => r.month === month); }
  sum(records: MonthlyRecord[]): number { return records.reduce((total, record) => total + recordTotal(record), 0); }
  trips(records: MonthlyRecord[]): number { return records.reduce((total, record) => total + record.trips.length, 0); }
  isActive(records: MonthlyRecord[]): boolean { return records.some(r => r.id === this.activeId); }
  turn(by: number): void { this.year += by; this.picked = ''; }

  /** Goes to the client's latest month. A client with no months yet only shows their empty year. */
  choose(client: string): void {
    const records = newestFirst(this.store.records.filter(r => r.client === client));
    this.picked = ''; this.error = '';
    if (records.length) this.opened.emit(records.find(r => r.year === this.year) ?? records[0]); else this.client = client;
  }
  press(month: string): void {
    const records = this.at(month); this.error = '';
    if (records.length) { this.picked = ''; this.opened.emit(records.find(r => r.id === this.activeId) ?? records[0]); } else this.picked = this.picked === month ? '' : month;
  }
  async open(): Promise<void> {
    if (!this.picked || this.saving) return;
    const { client, picked: month, year } = this;
    this.saving = true; this.error = '';
    try { const record = await this.store.addRecord({ client, month, year, name: `${client} - ${month} ${year}` }); this.picked = ''; this.opened.emit(record); }
    catch (error) { this.error = this.store.errorMessage(error); }
    finally { this.saving = false; }
  }
  startClient(): void { this.adding = true; this.clientName = ''; setTimeout(() => document.getElementById('new-client')?.focus()); }
  async addClient(): Promise<void> {
    const name = this.clientName.trim();
    if (!name || this.saving) return;
    this.saving = true; this.error = '';
    try { await this.store.addCatalog('clients', name); this.adding = false; this.choose(name); }
    catch (error) { this.error = this.store.errorMessage(error); }
    finally { this.saving = false; }
  }
}
