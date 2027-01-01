import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { parseAmount, readDay, shiftDay, writeDay } from '../core/utils/format';
import { PickerComponent } from './picker.component';
import { Problem, TripDraft } from './trip-draft';

type Cell = 'date' | 'driver' | 'destination' | 'base';
const CELLS: Cell[] = ['date', 'driver', 'destination', 'base'];

/** The line you type into: the next empty line of the month, or an existing trip being corrected in place. */
@Component({
  selector: 'app-ledger-row', standalone: true, imports: [FormsModule, PickerComponent],
  templateUrl: './ledger-row.component.html'
})
export class LedgerRowComponent extends TripDraft {
  @Input() number = 0;
  cell: Cell = 'date'; dayText = ''; more = false; pointed = -1;

  protected override dateProblem = 'اكتب يوماً صحيحاً، مثل 12، أو 3/1 ليوم في شهر آخر.';

  get prefix(): string { return this.trip ? 'edit' : 'new'; }
  override ngOnInit(): void {
    super.ngOnInit(); this.dayText = writeDay(this.date, this.record);
    if (this.trip) this.focusCell('driver');
  }
  get complete(): boolean { return !!this.plate.trim() && !!this.contractor.trim(); }
  get extraTotal(): number { return this.total - (parseAmount(this.base) || 0); }
  /** What the strip under the line offers for the cell being typed in. */
  get offers(): string[] {
    if (this.cell === 'date') {
      const days = [-1, 0, 1, 2].map(step => this.date ? shiftDay(this.date, step) : '').filter(Boolean);
      return days.map(day => writeDay(day, this.record)).filter(day => day !== this.dayText);
    }
    if (this.cell === 'driver') return this.matching(this.drivers, this.driver);
    if (this.cell === 'destination') return this.matching(this.destinations, this.destination);
    return this.lastPrice ? [this.money(this.lastPrice)] : [];
  }
  get offerLabel(): string {
    return this.cell === 'base' ? `آخر ${this.vehicleType} إلى ${this.destination}` : { date: 'اليوم', driver: 'السائق', destination: 'الوجهة' }[this.cell];
  }
  /** The chosen name leaves the strip, so it shows only what you could pick instead. */
  private matching(names: string[], typed: string): string[] {
    return names.filter(name => name !== typed.trim() && (names.includes(typed.trim()) || this.fits(name, typed))).slice(0, 6);
  }

  enter(cell: Cell): void { if (this.cell !== cell) this.pointed = -1; this.cell = cell; }
  typeDay(text: string): void { this.dayText = text; this.date = readDay(text, this.record); this.clear('date'); }
  tidyDay(): void { if (this.date) this.dayText = writeDay(this.date, this.record); }
  typeDriver(name: string): void { this.pointed = -1; this.setDriver(name); }
  typeDestination(name: string): void { this.pointed = -1; this.destination = name; this.clear('destination'); }
  take(offer: string): void {
    if (this.cell === 'date') this.typeDay(offer);
    else if (this.cell === 'driver') this.setDriver(offer);
    else if (this.cell === 'destination') this.typeDestination(offer);
    else { this.base = offer; this.clear('base'); }
    this.forward();
  }
  key(event: KeyboardEvent): void {
    const offers = this.offers;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.pointed >= 0 && offers[this.pointed]) this.take(offers[this.pointed]); else if (this.cell === 'base') void this.submit(); else this.forward();
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && offers.length) {
      event.preventDefault();
      this.pointed = (this.pointed + (event.key === 'ArrowDown' ? 1 : this.pointed < 0 ? 0 : -1) + offers.length) % offers.length;
    } else if (event.key === 'Escape' && this.trip) this.dismiss();
  }
  submit(): Promise<void> { return this.save(!this.trip); }

  private forward(): void {
    this.pointed = -1;
    // A driver with no known vehicle or contractor needs them once; after that they fill themselves in.
    if (this.cell === 'driver' && this.driver.trim() && !this.complete) { this.more = true; this.focusChoices(this.plate.trim() ? 'contractor' : 'plate'); return; }
    const next = CELLS[CELLS.indexOf(this.cell) + 1];
    if (next) this.focusCell(next); else this.focusId('save');
  }
  private focusChoices(id: string): void {
    setTimeout(() => this.host.nativeElement.querySelector(`#${this.prefix}-${id}`)?.closest('app-picker')?.querySelector<HTMLElement>('.chip, input')?.focus());
  }
  private focusCell(cell: Cell): void { this.cell = cell; this.focusId(cell); }
  private focusId(id: string): void { this.focus(`${this.prefix}-${id}`); }
  protected override reveal(problem: Problem): void {
    if (!CELLS.includes(problem as Cell)) this.more = true;
    this.focusId(problem);
  }
  protected override afterSaved(): void {
    this.driver = ''; this.plate = ''; this.contractor = ''; this.vehicleType = 'جامبو'; this.more = false;
    this.markClean(); this.focusCell('driver');
  }
}
