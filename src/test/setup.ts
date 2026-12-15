import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { installDialogPolyfill, installMatchMedia, resetViewport } from './environment';

installMatchMedia();
installDialogPolyfill();

beforeEach(() => {
  resetViewport();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
});
