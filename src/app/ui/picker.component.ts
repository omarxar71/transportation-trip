import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { fold } from '../core/utils/format';

/** Pick a saved name with one tap, or type to search the rest or add a new one. */
@Component({
  selector: 'app-picker', standalone: true,
  template: `
    @if (options.length) {
      <div class="chips" role="group" [attr.aria-label]="label">
        @for (option of chips; track option) {
          <button type="button" class="chip" [class.on]="option === value" [attr.aria-pressed]="option === value" (click)="choose(option)">{{ option }}</button>
        }
        @if (!showInput) { <button type="button" class="chip add" [id]="inputId" [attr.aria-label]="otherLabel" (click)="openInput()">{{ otherLabel }}</button> }
      </div>
    }
    @if (showInput) {
    <div class="picker-field">
      <input #field type="text" autocomplete="off" role="combobox" aria-autocomplete="list"
        [id]="inputId" [value]="value" [placeholder]="placeholder"
        [attr.aria-expanded]="open && matches.length > 0" [attr.aria-controls]="inputId + '-list'" [attr.aria-invalid]="invalid"
        [attr.aria-activedescendant]="active >= 0 ? inputId + '-' + active : null"
        (input)="typed(field.value)" (focus)="open = true; searching = false" (blur)="blurred()" (keydown)="key($event)" />
      @if (open && matches.length) {
        <ul class="picker-list" role="listbox" [id]="inputId + '-list'" [attr.aria-label]="label">
          @for (option of matches; track option; let i = $index) {
            <li role="option" [id]="inputId + '-' + i" [class.active]="i === active" [attr.aria-selected]="option === value"
              (mousedown)="$event.preventDefault()" (click)="choose(option)">{{ option }}</li>
          }
        </ul>
      }
    </div>
    }
    @if (value.trim() && !known) { <p class="hint">جديد، سيُضاف إلى القائمة عند الحفظ.</p> }
  `
})
export class PickerComponent {
  @Input({ required: true }) inputId = '';
  @Input({ required: true }) label = '';
  @Input() options: string[] = [];
  @Input() value = '';
  @Input() placeholder = '';
  @Input() otherLabel = 'اسم آخر';
  @Input() quick = 6;
  @Input() invalid = false;
  @Output() valueChange = new EventEmitter<string>();
  @ViewChild('field') field?: ElementRef<HTMLInputElement>;
  open = false; searching = false; active = -1; typing = false;

  get chips(): string[] { return this.options.slice(0, this.quick); }
  /** The text box stays out of the way while a chip already answers the question. */
  get showInput(): boolean { return this.typing || !this.options.length || (!!this.value && !this.chips.includes(this.value)); }
  get known(): boolean { return this.options.includes(this.value.trim()); }
  get matches(): string[] {
    if (!this.searching) return this.options.length > this.quick ? this.options.slice(0, 30) : [];
    const query = fold(this.value);
    return this.options.filter(option => fold(option).includes(query) && option !== this.value).slice(0, 30);
  }
  constructor(private changes: ChangeDetectorRef) {}
  /** Drawn and focused within the tap itself, because a phone only opens its keyboard then. */
  openInput(): void { this.typing = true; if (this.value) this.set(''); this.changes.detectChanges(); this.field?.nativeElement.focus(); }
  typed(text: string): void { this.open = true; this.searching = true; this.active = -1; this.set(text); }
  choose(option: string): void { this.open = false; this.typing = false; this.active = -1; this.set(option); }
/** Leaving the box can be the start of a tap on something below it, so nothing may move until that tap has landed. */
  blurred(): void {
    this.active = -1; if (this.value !== this.value.trim()) this.set(this.value.trim());
    setTimeout(() => { if (document.activeElement === this.field?.nativeElement) return; this.open = false; if (this.value.trim()) this.typing = false; }, 200);
  }
  key(event: KeyboardEvent): void {
    const count = this.matches.length;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && count) {
      event.preventDefault(); this.open = true;
      this.active = event.key === 'ArrowDown' ? (this.active + 1) % count : (this.active <= 0 ? count : this.active) - 1;
      setTimeout(() => document.getElementById(`${this.inputId}-${this.active}`)?.scrollIntoView({ block: 'nearest' }));
    } else if (event.key === 'Enter' && this.open && this.active >= 0) { event.preventDefault(); this.choose(this.matches[this.active]); }
    else if (event.key === 'Escape' && this.open && count) { event.preventDefault(); event.stopPropagation(); this.open = false; }
  }
  private set(value: string): void { this.value = value; this.valueChange.emit(value); }
}
