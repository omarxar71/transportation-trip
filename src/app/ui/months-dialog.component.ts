import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MonthlyRecord } from '../core/models/trip.model';
import { RecordsService } from '../core/services/records.service';
import { MONTHS, digits, money, recordTotal } from '../core/utils/format';
import { ModalDirective } from './modal.directive';

/** The twelve months of a year with each month's total, to jump straight to one. */
@Component({
  selector: 'app-months-dialog', standalone: true, imports: [ModalDirective],
  template: `
    <dialog appModal class="dialog" aria-labelledby="months-title" (dismissed)="closed.emit()">
      <header class="dialog-head"><h2 id="months-title">اختر الشهر</h2><button type="button" class="icon-button" aria-label="إغلاق" (click)="closed.emit()">×</button></header>
      <div class="dialog-body">
        <div class="year-row"><button type="button" class="button outline" (click)="shown = shown - 1">{{ digits(shown - 1) }}</button><b>{{ digits(shown) }}</b><button type="button" class="button outline" (click)="shown = shown + 1">{{ digits(shown + 1) }}</button></div>
        <div class="months">
          @for (name of months; track name; let i = $index) {
            <button type="button" [class.on]="i === month && shown === year" (click)="chosen.emit({ month: i, year: shown })">{{ name }}<small>{{ total(name) ? money(total(name)) : 'فارغ' }}</small></button>
          }
        </div>
        @if (others.length) { <div class="chips">@for (item of others; track item.id) { <button type="button" class="chip" (click)="record.emit(item)">{{ item.month }}، {{ money(recordTotal(item)) }}</button> }</div> }
      </div>
    </dialog>
  `
})
export class MonthsDialogComponent {
  @Input({ required: true }) client = '';
  @Input({ required: true }) month = 0;
  @Input({ required: true }) set year(value: number) { this.current = this.shown = value; }
  get year(): number { return this.current; }
  @Output() closed = new EventEmitter<void>();
  @Output() chosen = new EventEmitter<{ month: number; year: number }>();
  @Output() record = new EventEmitter<MonthlyRecord>();
  readonly months = MONTHS; readonly money = money; readonly digits = digits; readonly recordTotal = recordTotal;
  shown = 0; private current = 0;
  constructor(private store: RecordsService) {}
  private get own(): MonthlyRecord[] { return this.store.records.filter(r => r.client === this.client && r.year === this.shown); }
  /** Months typed by hand in the first version, such as two months in one name. */
  get others(): MonthlyRecord[] { return this.own.filter(r => !MONTHS.includes(r.month)); }
  total(month: string): number { return this.own.filter(r => r.month === month).reduce((sum, r) => sum + recordTotal(r), 0); }
}
