// Davinci sequence-diagram engine — the single source of truth.
//
// Pure TypeScript with zero runtime dependencies. Consumed by both the web app
// (in the browser) and the CLI (via Node/Bun). No DOM APIs are used, so every
// export here runs identically in a browser and on the command line.

export { parse } from './parser';
export { render } from './svg';
export { calculateLayout, defaultLayoutConfig } from './layout';
export type { Layout } from './layout';
export { themes, getTheme } from './themes';
export * from './types';
