import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InView } from './in-view';

@Component({
  imports: [InView],
  template: `<button type="button">agir</button>@if (answer(); as text) { <p vcInView>{{ text }}</p> }`,
})
class Host {
  readonly answer = signal('');
}

describe('InView (B-160)', () => {
  const scroll = vi.fn();

  beforeEach(() => {
    scroll.mockReset();
    // O jsdom nao tem scrollIntoView: aqui so se ve quem o pediu, e quando.
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element, options: unknown) {
        scroll(this.textContent, options);
      },
    });
  });

  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('brings an answer into view when it appears, and again when a new one takes its place', () => {
    const fixture = TestBed.createComponent(Host);
    const show = (text: string) => {
      fixture.componentInstance.answer.set(text);
      fixture.detectChanges();
    };
    fixture.detectChanges();
    expect(scroll).not.toHaveBeenCalled();
    show('recusada');
    expect(scroll.mock.calls).toEqual([['recusada', { block: 'nearest' }]]);
    show('');
    show('executada');
    expect(scroll).toHaveBeenCalledTimes(2);
  });
});
