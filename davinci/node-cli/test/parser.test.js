import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parser.js';

describe('parse', () => {
  it('parses title', () => {
    const r = parse('title: Hello World');
    assert.equal(r.title, 'Hello World');
    assert.equal(r.errors.length, 0);
  });

  it('parses explicit participants', () => {
    const r = parse('participant Alice\nactor Bob\ndatabase DB');
    assert.equal(r.participants.length, 3);
    assert.equal(r.participants[0].type, 'participant');
    assert.equal(r.participants[1].type, 'actor');
    assert.equal(r.participants[2].type, 'database');
  });

  it('parses participant with alias', () => {
    const r = parse('participant "Web App" as App');
    assert.equal(r.participants[0].id, 'App');
    assert.equal(r.participants[0].name, 'Web App');
  });

  it('creates implicit participants from messages', () => {
    const r = parse('Alice -> Bob: Hello');
    assert.equal(r.participants.length, 2);
    assert.equal(r.participants[0].id, 'Alice');
    assert.equal(r.participants[1].id, 'Bob');
  });

  it('parses synchronous message', () => {
    const r = parse('Alice -> Bob: Hello');
    const msg = r.elements.find(e => e.type === 'message');
    assert.equal(msg.from, 'Alice');
    assert.equal(msg.to, 'Bob');
    assert.equal(msg.text, 'Hello');
    assert.equal(msg.arrowType, 'solid');
    assert.equal(msg.arrowHead, 'filled');
  });

  it('parses dashed return message', () => {
    const r = parse('Alice --> Bob: Response');
    const msg = r.elements.find(e => e.type === 'message');
    assert.equal(msg.arrowType, 'dashed');
  });

  it('parses async message (open arrow)', () => {
    const r = parse('Alice ->> Bob: Async');
    const msg = r.elements.find(e => e.type === 'message');
    assert.equal(msg.arrowHead, 'open');
  });

  it('parses lost message (cross)', () => {
    const r = parse('Alice -x Bob: Lost');
    const msg = r.elements.find(e => e.type === 'message');
    assert.equal(msg.arrowHead, 'cross');
  });

  it('parses activate/deactivate', () => {
    const r = parse('activate Alice\ndeactivate Alice');
    assert.equal(r.elements[0].type, 'activate');
    assert.equal(r.elements[1].type, 'deactivate');
  });

  it('parses note left/right/over', () => {
    const r = parse('participant Alice\nnote left of Alice: Left\nnote right of Alice: Right\nnote over Alice: Over');
    const notes = r.elements.filter(e => e.type === 'note');
    assert.equal(notes.length, 3);
    assert.equal(notes[0].position, 'left');
    assert.equal(notes[1].position, 'right');
    assert.equal(notes[2].position, 'over');
  });

  it('parses alt/else/end fragment', () => {
    const r = parse('alt Success\n  Alice -> Bob: OK\nelse Failure\n  Alice -> Bob: Error\nend');
    assert.equal(r.elements[0].type, 'fragment_start');
    assert.equal(r.elements[0].fragmentType, 'alt');
    assert.equal(r.elements[2].type, 'fragment_else');
    assert.equal(r.elements[4].type, 'fragment_end');
  });

  it('parses loop fragment', () => {
    const r = parse('loop Every 5s\n  Alice -> Bob: Ping\nend');
    assert.equal(r.elements[0].fragmentType, 'loop');
    assert.equal(r.elements[0].label, 'Every 5s');
  });

  it('parses par/and fragment', () => {
    const r = parse('par Task A\n  Alice -> Bob: A\nand Task B\n  Alice -> Charlie: B\nend');
    assert.equal(r.elements[0].fragmentType, 'par');
    const andEl = r.elements.find(e => e.type === 'fragment_else');
    assert.equal(andEl.fragmentType, 'and');
  });

  it('parses divider', () => {
    const r = parse('divider: Phase 2');
    assert.equal(r.elements[0].type, 'divider');
  });

  it('parses autonumber', () => {
    const r = parse('autonumber\nAlice -> Bob: Hi');
    assert.equal(r.elements[0].type, 'autonumber');
  });

  it('parses autoactivate', () => {
    const r = parse('autoactivate on');
    assert.equal(r.elements[0].type, 'autoactivate');
  });

  it('parses space', () => {
    const r = parse('space');
    assert.equal(r.elements[0].type, 'space');
  });

  it('parses theme', () => {
    const r = parse('theme vivid');
    assert.equal(r.themeName, 'vivid');
  });

  it('parses bottomparticipants', () => {
    const r = parse('bottomparticipants true');
    assert.equal(r.bottomParticipants, true);
  });

  it('parses create and destroy', () => {
    const r = parse('participant Alice\ncreate database DB\nAlice -> DB: Init\ndestroy DB');
    const create = r.elements.find(e => e.type === 'create');
    const destroy = r.elements.find(e => e.type === 'destroy');
    assert.ok(create);
    assert.ok(destroy);
  });

  it('reports errors for unknown syntax', () => {
    const r = parse('gobbledygook');
    assert.ok(r.errors.length > 0);
  });

  it('ignores comments and blank lines', () => {
    const r = parse('# comment\n\nAlice -> Bob: Hi');
    assert.equal(r.errors.length, 0);
    assert.equal(r.elements.filter(e => e.type === 'message').length, 1);
  });

  it('parses multiline note', () => {
    const r = parse('participant Alice\nnote right of Alice\n  Line one\n  Line two\nend note');
    const note = r.elements.find(e => e.type === 'note');
    assert.ok(note);
    assert.ok(note.text.includes('Line one'));
    assert.ok(note.text.includes('Line two'));
  });

  it('parses note across', () => {
    const r = parse('note across: Full width note');
    const note = r.elements.find(e => e.type === 'note');
    assert.equal(note.position, 'across');
  });

  it('parses delay', () => {
    const r = parse('... Waiting');
    assert.equal(r.elements[0].type, 'delay');
  });
});
