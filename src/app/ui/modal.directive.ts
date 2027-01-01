import { AfterViewInit, Directive, ElementRef, EventEmitter, HostListener, OnDestroy, Output } from '@angular/core';

/** Opens a native dialog as a modal, so focus stays inside it and returns afterwards. */
@Directive({ selector: 'dialog[appModal]', standalone: true })
export class ModalDirective implements AfterViewInit, OnDestroy {
  @Output() dismissed = new EventEmitter<void>();
  constructor(private el: ElementRef<HTMLDialogElement>) {}
  ngAfterViewInit(): void { this.el.nativeElement.showModal(); }
  ngOnDestroy(): void { if (this.el.nativeElement.open) this.el.nativeElement.close(); }
  @HostListener('cancel', ['$event']) onCancel(event: Event): void {
    if (event.target !== this.el.nativeElement) return;
    event.preventDefault(); this.dismissed.emit();
  }
}
