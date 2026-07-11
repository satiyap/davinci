/**
 * Back-compatible `render` entry point.
 *
 * Accepts either a legacy sequence `ParseResult` or a unified `DiagramModel`.
 * If the first argument has a `kind` field it delegates to `renderDiagram`;
 * otherwise it calls the sequence renderer directly. Existing callers keep
 * working unchanged; new callers can pass a `DiagramModel`.
 */
import type { ParseResult, DiagramModel } from './types';
import { render as renderSequence } from './sequence/svg';
import { renderDiagram } from './dispatch';

export function render(
  input: ParseResult | DiagramModel,
  themeName: string = 'default',
  config?: Parameters<typeof renderSequence>[2],
): string {
  if (input && typeof input === 'object' && 'kind' in input && (input as DiagramModel).kind) {
    return renderDiagram(input as DiagramModel, themeName);
  }
  return renderSequence(input as ParseResult, themeName, config);
}