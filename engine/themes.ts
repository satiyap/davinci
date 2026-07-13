import type { Theme } from './types';

const livBase = {
  background: '#ffffff',
  participantFill: '#DCFCE7',
  participantStroke: '#16A34A',
  participantText: '#16A34A',
  lifelineStroke: '#D1D5DB',
  messageStroke: '#374151',
  messageText: '#374151',
  activationFill: '#DCFCE7',
  activationStroke: '#15803D',
  fragmentStroke: '#D1D5DB',
  fragmentFill: '#F9FAFB',
  fragmentText: '#374151',
  titleText: '#374151',
} as const;

// Workflow palette shared by every theme (Phase 1). Mockup-aligned defaults;
// each theme may override individual slots below if it wants a different feel.
const wfPalette = {
  wfStartFill: '#ECFDF5', wfStartStroke: '#10B981',
  wfTaskFill: '#EFF6FF', wfTaskStroke: '#3B82F6',
  wfDecisionFill: '#FEF3C7', wfDecisionStroke: '#F59E0B',
  wfIoFill: '#FEF9C3', wfIoStroke: '#CA8A04',
  wfSubprocessFill: '#F5F3FF', wfSubprocessStroke: '#8B5CF6',
  wfWaitFill: '#F1F5F9', wfWaitStroke: '#64748B',
  laneFill: '#F8FAFC', laneLabel: '#475569',
  wfEdge: '#475569', wfEdgeLabel: '#334155',
  wfNoteFill: '#FEF9C3', wfNoteStroke: '#CA8A04',
  zoneLabel: '#475569', archNodeFill: '#ffffff', archNodeStroke: '#0284C7',
  archEdge: '#475569', archEdgeLabel: '#334155',
} as const;

export const themes: Record<string, Theme> = {
  default: {
    ...wfPalette,
    name: 'Default',
    background: '#f8fafc',
    participantFill: '#ffffff',
    participantStroke: '#1e40af',
    participantText: '#1e40af',
    lifelineStroke: '#93c5fd',
    messageStroke: '#1e40af',
    messageText: '#1e40af',
    activationFill: '#dbeafe',
    activationStroke: '#1e40af',
    noteFill: '#fef3c7',
    noteStroke: '#d97706',
    noteText: '#92400e',
    fragmentStroke: '#3b82f6',
    fragmentFill: '#eff6ff',
    fragmentText: '#1e40af',
    titleText: '#1e3a8a',
  },
  vivid: {
    ...livBase,
    ...wfPalette,
    name: 'Vivid',
    noteFill: '#FFE4E6', noteStroke: '#BE123C', noteText: '#BE123C',
    layers: {
      app:             { primary: '#2563EB', background: '#DBEAFE' },
      gateway:         { primary: '#7C3AED', background: '#EDE9FE' },
      service:         { primary: '#059669', background: '#D1FAE5' },
      analytics:       { primary: '#EA580C', background: '#FFEDD5' },
      infrastructure:  { primary: '#CA8A04', background: '#FEF9C3', activationStroke: '#A16207' },
      datastore:       { primary: '#0F766E', background: '#CCFBF1' },
      externalservice: { primary: '#64748B', background: '#F1F5F9' },
    },
  },
  corporate: {
    ...livBase,
    ...wfPalette,
    name: 'Corporate',
    noteFill: '#FEF3C7', noteStroke: '#A16207', noteText: '#A16207',
    layers: {
      app:             { primary: '#3730A3', background: '#E0E7FF' },
      gateway:         { primary: '#6B21A8', background: '#F3E8FF' },
      service:         { primary: '#0E7490', background: '#D5F5F6' },
      analytics:       { primary: '#B91C1C', background: '#FEE2E2' },
      infrastructure:  { primary: '#4B5563', background: '#E5E7EB' },
      datastore:       { primary: '#1E40AF', background: '#DBEAFE' },
      externalservice: { primary: '#78716C', background: '#F5F5F4' },
    },
  },
  ocean: {
    ...livBase,
    ...wfPalette,
    name: 'Ocean',
    noteFill: '#FEF9C3', noteStroke: '#A16207', noteText: '#A16207',
    layers: {
      app:             { primary: '#0E7490', background: '#CFFAFE' },
      gateway:         { primary: '#1D4ED8', background: '#DBEAFE' },
      service:         { primary: '#047857', background: '#D1FAE5' },
      analytics:       { primary: '#BE123C', background: '#FFE4E6' },
      infrastructure:  { primary: '#6D28D9', background: '#EDE9FE' },
      datastore:       { primary: '#3730A3', background: '#E0E7FF' },
      externalservice: { primary: '#475569', background: '#F1F5F9' },
    },
  },
  earth: {
    ...livBase,
    ...wfPalette,
    name: 'Earth',
    noteFill: '#F3E8FF', noteStroke: '#7E22CE', noteText: '#7E22CE',
    layers: {
      app:             { primary: '#B45309', background: '#FEF3C7' },
      gateway:         { primary: '#166534', background: '#D1FAE5' },
      service:         { primary: '#1E40AF', background: '#DBEAFE' },
      analytics:       { primary: '#9F1239', background: '#FFE4E6' },
      infrastructure:  { primary: '#57534E', background: '#F5F5F4' },
      datastore:       { primary: '#115E59', background: '#CCFBF1' },
      externalservice: { primary: '#374151', background: '#E5E7EB' },
    },
  },
  neon: {
    ...livBase,
    ...wfPalette,
    name: 'Neon',
    noteFill: '#FEF2F2', noteStroke: '#EF4444', noteText: '#B91C1C',
    layers: {
      app:             { primary: '#10B981', background: '#ECFDF5' },
      gateway:         { primary: '#D946EF', background: '#FDF4FF' },
      service:         { primary: '#3B82F6', background: '#EFF6FF' },
      analytics:       { primary: '#F97316', background: '#FFF7ED' },
      infrastructure:  { primary: '#EAB308', background: '#FEFCE8', activationStroke: '#A16207' },
      datastore:       { primary: '#14B8A6', background: '#F0FDFA' },
      externalservice: { primary: '#94A3B8', background: '#F8FAFC' },
    },
  },
  // casual = hand-drawn Excalidraw-style look (EDA-visuals aesthetic): white
  // canvas, #1e1e1e ink, Open Color tints, wobble filter + handwritten font
  // stack applied by the renderers via `sketch`/`fontFamily`.
  casual: {
    ...wfPalette,
    name: 'Casual',
    background: '#ffffff',
    // sequence: grape-tinted participants, ink messages (EDA-visuals producer boxes)
    participantFill: '#eebefa', participantStroke: '#1e1e1e', participantText: '#1e1e1e',
    lifelineStroke: '#adb5bd',
    messageStroke: '#1e1e1e', messageText: '#1e1e1e',
    activationFill: '#ffec99', activationStroke: '#1e1e1e',
    noteFill: '#fff9db', noteStroke: '#f08c00', noteText: '#5c4a03',
    fragmentStroke: '#868e96', fragmentFill: '#f8f9fa', fragmentText: '#343a40',
    titleText: '#1e1e1e',
    // workflow: Open Color tinted fills, ink strokes everywhere
    wfStartFill: '#b2f2bb', wfStartStroke: '#1e1e1e',
    wfTaskFill: '#a5d8ff', wfTaskStroke: '#1e1e1e',
    wfDecisionFill: '#ffec99', wfDecisionStroke: '#1e1e1e',
    wfIoFill: '#ffd8a8', wfIoStroke: '#1e1e1e',
    wfSubprocessFill: '#d0bfff', wfSubprocessStroke: '#1e1e1e',
    wfWaitFill: '#e9ecef', wfWaitStroke: '#1e1e1e',
    laneFill: '#f8f9fa', laneLabel: '#343a40',
    wfEdge: '#1e1e1e', wfEdgeLabel: '#495057',
    wfNoteFill: '#fff9db', wfNoteStroke: '#f08c00',
    // architecture: ink outlines; per-kind tints are applied in the renderer
    zoneLabel: '#343a40',
    archNodeFill: '#ffffff', archNodeStroke: '#1e1e1e',
    archEdge: '#1e1e1e', archEdgeLabel: '#495057',
    // sketch mode
    sketch: true,
    fontFamily: "'Segoe Print', 'Comic Sans MS', 'Chalkboard SE', 'Comic Neue', cursive",
  },
};

export function getTheme(name: string): Theme {
  return themes[name] ?? themes['default']!;
}