import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom has <dialog> but not its methods, and no scrolling. These stand in for
// the part a unit test can see; focus containment and Esc are the browser's own
// and are checked in e2e/integration/sheets.spec.ts.
// Tests of server code run in Node, with no DOM to add them to.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) { this.open = false; };
  Element.prototype.scrollIntoView ??= function scrollIntoView() {};
}

afterEach(cleanup);
