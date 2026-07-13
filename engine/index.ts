// Davinci engine — the single source of truth.
//
// Pure TypeScript with zero runtime dependencies. Consumed by both the web app
// (in the browser) and the CLI (via Node/Bun). No DOM APIs are used, so every
// export here runs identically in a browser and on the command line.
//
// Phase 0+: the engine dispatches between sequence / workflow / architecture
// diagram types. The legacy sequence API (`parse`, `render`, `calculateLayout`)
// is unchanged; new callers use `parseDiagram` / `renderDiagram`.

// ——— existing, unchanged behavior (sequence) ———
export { parse } from './sequence/parser';
export { render } from './svg-compat';
export { calculateLayout, defaultLayoutConfig } from './sequence/layout';
export type { Layout } from './sequence/layout';
export { themes, getTheme } from './themes';
export { FONT_FAMILY, estimateTextWidth, maxLineWidth, wrapText } from './core/text';
export * from './types';

// ——— new: multi-type dispatch ———
export { detectDiagramType, parseDiagram, renderDiagram, toAst, diagramStats } from './dispatch';
export { diag, suggestKeyword, editDistance, ErrorCodes } from './core/diagnostics';
export { resolveIcon, hasIconPack, listIcons, registerIconPack, ICON_ALIASES } from './icons/registry';
export type { IconPack } from './icons/registry';
export { getZonePreset, ZONE_PRESETS } from './architecture/zone-presets';
export type { ZonePreset } from './architecture/zone-presets';
export { auditArchitecture } from './architecture/audit';
export type { RuleAudit, RuleViolation, RuleId } from './architecture/audit';