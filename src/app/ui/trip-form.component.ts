import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalDirective } from './modal.directive';
import { PickerComponent } from './picker.component';
import { TripDraft } from './trip-draft';

/** The full form, used to edit a trip on a phone. */
@Component({
  selector: 'app-trip-form', standalone: true, imports: [FormsModule, ModalDirective, PickerComponent],
  templateUrl: './trip-form.component.html'
})
export class TripFormComponent extends TripDraft {}
