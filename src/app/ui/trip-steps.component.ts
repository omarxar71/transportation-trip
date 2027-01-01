import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MONTHS, isoDate, parseAmount, shiftDay } from '../core/utils/format';
import { ModalDirective } from './modal.directive';
import { Problem, TripDraft } from './trip-draft';

type Step = 'date' | 'driver' | 'plate' | 'contractor' | 'destination' | 'base' | 'review';
const STEPS: Array<[Step, string]> = [['date', 'اليوم'], ['driver', 'السائق'], ['plate', 'السيارة'], ['contractor', 'المقاول'], ['destination', 'الوجهة'], ['base', 'النولون'], ['review', 'المراجعة']];

/** Adding a trip on a phone: one question on the screen at a time, answered with one tap where possible. */
@Component({
  selector: 'app-trip-steps', standalone: true, imports: [FormsModule, ModalDirective],
  templateUrl: './trip-steps.component.html'
})
export class TripStepsComponent extends TripDraft {
  readonly steps = STEPS; readonly week = ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
  step: Step = 'date'; typed = ''; otherDate = false;
  blanks: number[] = []; days: Array<{ value: string; n: number; used: number }> = [];

  override ngOnInit(): void { super.ngOnInit(); this.buildDays(); }
  private buildDays(): void {
    const month = MONTHS.indexOf(this.record.month);
    this.otherDate = month < 0;
    if (month < 0) return;
    const first = new Date(this.record.year, month, 1);
    this.blanks = Array.from({ length: (first.getDay() + 1) % 7 }, (_, i) => i);
    this.days = Array.from({ length: new Date(this.record.year, month + 1, 0).getDate() }, (_, i) => {
      const value = shiftDay(isoDate(first), i);
      return { value, n: i + 1, used: this.record.trips.filter(trip => trip.date === value).length };
    });
  }
  get label(): string { return STEPS.find(([step]) => step === this.step)![1]; }
  get naming(): boolean { return ['driver', 'plate', 'contractor', 'destination'].includes(this.step); }
  get current(): string { return this.naming ? this[this.step as 'driver' | 'plate' | 'contractor' | 'destination'] : ''; }
  get choices(): string[] {
    const names = { driver: this.drivers, plate: this.plates, contractor: this.contractors, destination: this.destinations }[this.step as 'driver'] ?? [];
    return names.filter(name => this.fits(name, this.typed)).slice(0, 40);
  }
  get isNew(): boolean { return !!this.typed.trim() && !this.choices.includes(this.typed.trim()); }
  answer(step: Step): string {
    return { date: this.date ? `${this.weekdayLabel(this.date)} ${this.dayLabel(this.date)}` : '', driver: this.driver, plate: this.plate ? `${this.vehicleType} ${this.plate}` : '', contractor: this.contractor, destination: this.destination, base: parseAmount(this.base) ? `${this.base} جنيه` : '', review: '' }[step];
  }
  go(step: Step): void { this.step = step; this.typed = ''; this.error = ''; this.confirmation = ''; this.showTab(); if (step === 'base') this.focus('step-base'); }
  private showTab(): void { setTimeout(() => this.host.nativeElement.querySelector('.step-tabs .on')?.scrollIntoView({ inline: 'center', block: 'nearest' })); }
  /** Moves to the first question without an answer, so what the driver filled in is skipped. */
  next(): void { this.go(STEPS.find(([step]) => step !== 'review' && !this.answer(step))?.[0] ?? 'review'); }
  pickDay(value: string): void { this.date = value; this.clear('date'); this.next(); }
  pick(name: string): void {
    const value = name.trim(); if (!value) return;
    if (this.step === 'driver') this.setDriver(value);
    else if (this.step === 'plate') this.setPlate(value);
    else if (this.step === 'contractor') this.contractor = value;
    else this.destination = value;
    this.clear(this.step as Problem); this.next();
  }
  takePrice(value: number): void { this.usePrice(value); this.next(); }
  confirmBase(): void {
    const amount = parseAmount(this.base);
    if (!(amount > 0)) { this.problems.base = 'اكتب قيمة النولون بالأرقام.'; return; }
    this.tidyBase(); this.next();
  }
  protected override reveal(problem: Problem): void {
    const step = STEPS.find(([name]) => name === problem)?.[0];
    if (step) { this.step = step; this.showTab(); } else this.focus(`step-${problem}`);
  }
  protected override afterSaved(): void {
    this.driver = ''; this.plate = ''; this.contractor = ''; this.vehicleType = 'جامبو';
    this.markClean(); this.buildDays(); this.step = 'driver'; this.typed = ''; this.showTab();
  }
}
