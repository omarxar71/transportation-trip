import { Component, Input } from '@angular/core';

/** A truck's number plate, drawn with the red band Egyptian trucks carry. */
@Component({
  selector: 'app-plate', standalone: true,
  template: `@if (plate) { <span class="plate">{{ plate }}</span> } @else { <span class="plate blank">بدون لوحة</span> }`
})
export class PlateComponent { @Input() plate = ''; }
