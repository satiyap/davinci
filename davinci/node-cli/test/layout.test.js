import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parser.js';
import { calculateLayout } from '../src/layout.js';

describe('calculateLayout', () => {
  it('positions participants left to right', () => {
    const r = parse('participant Alice\nparticipant Bob\nparticipant Charlie');
    const layout = calculateLayout(r);
    const ax = layout.participantPositions.get('Alice').x;
    const bx = layout.participantPositions.get('Bob').x;
    const cx = layout.participantPositions.get('Charlie').x;
    assert.ok(ax < bx);
    assert.ok(bx < cx);
  });

  it('returns positive width and height', () => {
    const r = parse('Alice -> Bob: Hello');
    const layout = calculateLayout(r);
    assert.ok(layout.width > 0);
    assert.ok(layout.height > 0);
  });

  it('tracks participant widths', () => {
    const r = parse('participant "A Very Long Name" as Long');
    const layout = calculateLayout(r);
    const w = layout.participantWidths.get('Long');
    assert.ok(w >= 100); // at least default width
  });

  it('accounts for title in height', () => {
    const withTitle = calculateLayout(parse('title: Test\nAlice -> Bob: Hi'));
    const noTitle = calculateLayout(parse('Alice -> Bob: Hi'));
    assert.ok(withTitle.height > noTitle.height);
  });

  it('grows height with more messages', () => {
    const short = calculateLayout(parse('Alice -> Bob: One'));
    const long = calculateLayout(parse('Alice -> Bob: One\nBob -> Alice: Two\nAlice -> Bob: Three'));
    assert.ok(long.height > short.height);
  });

  it('sets lifelineEnd below last element', () => {
    const r = parse('Alice -> Bob: Hello\nBob -> Alice: World');
    const layout = calculateLayout(r);
    assert.ok(layout.lifelineEnd > 0);
  });

  it('handles bottomParticipants flag', () => {
    const r = parse('bottomparticipants true\nAlice -> Bob: Hi');
    const layout = calculateLayout(r);
    assert.equal(layout.bottomParticipants, true);
  });

  it('handles empty diagram', () => {
    const r = parse('participant Alice');
    const layout = calculateLayout(r);
    assert.ok(layout.width > 0);
    assert.ok(layout.height > 0);
  });
});
