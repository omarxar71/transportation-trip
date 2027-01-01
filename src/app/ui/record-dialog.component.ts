import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { MonthlyRecord } from '../core/models/trip.model';
import { RecordsService } from '../core/services/records.service';
import { MONTHS, byUse, countTrips, digits, newestFirst } from '../core/utils/format';
import { ModalDirective } from './modal.directive';
import { PickerComponent } from './picker.component';

@Component({
  selector: 'app-record-dialog', standalone: true, imports: [ModalDirective, PickerComponent],
  template: `
    <dialog appModal class="dialog" aria-labelledby="record-title" (dismissed)="closed.emit()">
      <form (submit)="$event.preventDefault(); submit()">
        <header class="dialog-head"><h2 id="record-title">سجل شهر جديد</h2><button type="button" class="icon-button" aria-label="إغلاق" (click)="closed.emit()">×</button></header>
        <div class="dialog-body">
          <div class="field">
            <label for="record-client">العميل</label>
            <app-picker inputId="record-client" label="العميل" otherLabel="عميل آخر" placeholder="اسم العميل" [options]="clients" [value]="client" [invalid]="missingClient" (valueChange)="setClient($event)" />
            @if (missingClient) { <p class="field-error">اختر العميل أو اكتب اسمه.</p> }
          </div>
          <div class="field">
            <div class="year-row">
              <span class="field-label" id="month-label">الشهر</span>
              <div class="stepper">
                <button type="button" aria-label="السنة السابقة" (click)="year = year - 1; touched = true">‹</button>
                <b aria-live="polite">{{ digits(year) }}</b>
                <button type="button" aria-label="السنة التالية" (click)="year = year + 1; touched = true">›</button>
              </div>
            </div>
            <div class="months" role="group" aria-labelledby="month-label">
              @for (name of months; track name) {
                <button type="button" class="month" [class.on]="month === name" [class.exists]="!!find(name)" [attr.aria-pressed]="month === name" (click)="month = name; touched = true">
                  {{ name }}<small>{{ find(name) ? countTrips(find(name)!.trips.length) : '' }}</small>
                </button>
              }
            </div>
          </div>
          @if (error) { <p class="alert" role="alert">{{ error }}</p> }
        </div>
        <footer class="dialog-foot">
          @if (existing; as record) {
            <p class="foot-note">يوجد سجل لـ{{ record.client }} عن {{ record.month }} {{ digits(record.year) }}.</p>
            <button type="button" class="button quiet" [disabled]="saving" (click)="create(true)">إنشاء سجل ثانٍ</button>
            <button type="submit" class="button primary">فتح السجل</button>
          } @else {
            <button type="submit" class="button primary grow" [disabled]="saving">{{ saving ? 'جارٍ الإنشاء...' : 'إنشاء سجل ' + month + ' ' + digits(year) }}</button>
          }
        </footer>
      </form>
    </dialog>`
})
export class RecordDialogComponent implements OnInit {
  @Input() presetClient = '';
  @Output() closed = new EventEmitter<void>();
  @Output() opened = new EventEmitter<MonthlyRecord>();
  readonly months = MONTHS; readonly digits = digits; readonly countTrips = countTrips;
  clients: string[] = []; client = ''; month = ''; year = 0;
  touched = false; saving = false; missingClient = false; error = '';
  constructor(private store: RecordsService) {}

  ngOnInit(): void {
    this.clients = byUse(this.store.catalogs.clients.map(item => item.name), this.store.records.map(record => record.client));
    this.client = this.presetClient || newestFirst(this.store.records)[0]?.client || (this.clients.length === 1 ? this.clients[0] : '');
    this.suggestMonth();
  }
  get existing(): MonthlyRecord | undefined { return this.find(this.month); }
  find(month: string): MonthlyRecord | undefined {
    return this.store.records.find(record => record.client === this.client.trim() && record.year === this.year && record.month === month);
  }
  setClient(name: string): void { this.client = name; this.missingClient = false; if (!this.touched) this.suggestMonth(); }
  /** This month, or the next one when this month already has a record. */
  suggestMonth(today = new Date()): void {
    this.year = today.getFullYear(); this.month = MONTHS[today.getMonth()];
    if (this.existing) {
      const next = new Date(today.getFullYear(), today.getMonth() + 1, 1);
      this.year = next.getFullYear(); this.month = MONTHS[next.getMonth()];
    }
  }
  submit(): void { if (this.existing) this.opened.emit(this.existing); else void this.create(false); }
  async create(second: boolean): Promise<void> {
    const client = this.client.trim();
    this.missingClient = !client;
    if (!client || this.saving) return;
    const same = this.store.records.filter(r => r.client === client && r.month === this.month && r.year === this.year).length;
    const name = `${client} - ${this.month} ${this.year}${second ? ` (${same + 1})` : ''}`;
    this.saving = true; this.error = '';
    try { this.opened.emit(await this.store.addRecord({ client, month: this.month, year: this.year, name })); }
    catch (error) { this.error = this.store.errorMessage(error); }
    finally { this.saving = false; }
  }
}
