<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightActiveLine } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { defaultKeymap, indentWithTab, history, historyKeymap } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';

const props = defineProps<{
  modelValue: string;
  theme?: 'light' | 'dark';
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const editorContainer = ref<HTMLDivElement | null>(null);
let editorView: EditorView | null = null;
const themeCompartment = new Compartment();

// Custom syntax highlighting for sequence diagrams
const sequenceDiagramLanguage = StreamLanguage.define({
  token(stream) {
    // Comments
    if (stream.match(/^#.*/)) return 'comment';

    // Title keyword
    if (stream.match(/^title\b/i)) return 'keyword';
    // Diagram type + workflow keywords
    if (stream.match(/^diagram\b/i)) return 'keyword';
    if (stream.match(/^(start|stop|task|decision|subprocess|input|output|wait|fork|join)\b/i)) return 'keyword';
    if (stream.match(/^(direction|lane|arrange)\b/i)) return 'keyword';
    if (stream.match(/^end\s+lane\b/i)) return 'controlKeyword';
    // Architecture keywords
    if (stream.match(/^(zone|person|actor|service|app|gateway|database|cache|queue|storage|function|external|node|iconpack)\b/i)) return 'keyword';
    if (stream.match(/^end\s+zone\b/i)) return 'controlKeyword';

    // Participant type keywords (all variations)
    if (stream.match(/^(participant|actor|boundary|control|entity|database|collections|queue|rparticipant)\b/i)) return 'keyword';

    // Control flow keywords
    if (stream.match(/^(alt|else|opt|loop|par|and|end|break|critical)\b/i)) return 'controlKeyword';

    // Lifecycle keywords
    if (stream.match(/^(create|destroy)\b/i)) return 'keyword';

    // Activation keywords
    if (stream.match(/^(activate|deactivate|autoactivate)\b/i)) return 'keyword';

    // Autonumber
    if (stream.match(/^autonumber\b/i)) return 'keyword';

    // Note keyword
    if (stream.match(/^note\b/i)) return 'keyword';

    // Divider keywords
    if (stream.match(/^divider\b/i)) return 'keyword';

    // Divider (legacy)
    if (stream.match(/^==.*==$/)) return 'atom';

    // Spacing
    if (stream.match(/^space\b/i)) return 'keyword';

    // Delay
    if (stream.match(/^\.\.\.$/)) return 'atom';

    // Box/group/frame keywords
    if (stream.match(/^(box|rect|group|participantgroup|frame|ref|bottomparticipants|participantspacing|participantstyle|messagestyle|lifelinestyle|activecolor|layer|layerstyle|theme)\b/i)) return 'keyword';

    // End box/group/frame
    if (stream.match(/^end\s+(box|group|participantgroup|frame|note)\b/i)) return 'controlKeyword';

    // Position keywords
    if (stream.match(/\b(left of|right of|over)\b/i)) return 'atom';

    // Arrow operators (extended)
    if (stream.match(/<?--?>?>|<?--?x|<?--?>>|->o|-->o|o->|o-->/)) return 'operator';

    // Strings
    if (stream.match(/"[^"]*"/)) return 'string';

    // As keyword
    if (stream.match(/\bas\b/i)) return 'keyword';

    // Colon (message separator)
    if (stream.match(/:/)) return 'punctuation';

    // Skip whitespace
    if (stream.eatSpace()) return null;

    // Identifiers (participant names)
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) return 'variableName';

    stream.next();
    return null;
  },
});

// Light theme syntax highlighting
const lightHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: '#0033b3', fontWeight: 'bold' },
  { tag: tags.controlKeyword, color: '#9c27b0', fontWeight: 'bold' },
  { tag: tags.atom, color: '#067d17' },
  { tag: tags.operator, color: '#e65100', fontWeight: 'bold' },
  { tag: tags.string, color: '#067d17' },
  { tag: tags.comment, color: '#8c8c8c', fontStyle: 'italic' },
  { tag: tags.punctuation, color: '#e65100' },
  { tag: tags.variableName, color: '#871094' },
]);

// Dark theme syntax highlighting
const darkHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: '#569cd6', fontWeight: 'bold' },
  { tag: tags.controlKeyword, color: '#c586c0', fontWeight: 'bold' },
  { tag: tags.atom, color: '#4ec9b0' },
  { tag: tags.operator, color: '#d7ba7d', fontWeight: 'bold' },
  { tag: tags.string, color: '#ce9178' },
  { tag: tags.comment, color: '#6a9955', fontStyle: 'italic' },
  { tag: tags.punctuation, color: '#d7ba7d' },
  { tag: tags.variableName, color: '#9cdcfe' },
]);

// Autocomplete definitions
const keywords = [
  // Participant types
  { label: 'participant', type: 'keyword', info: 'Declare a participant (rectangle)', apply: 'participant ' },
  { label: 'actor', type: 'keyword', info: 'Declare an actor (stick figure)', apply: 'actor ' },
  { label: 'boundary', type: 'keyword', info: 'Declare a boundary (bracket with circle)', apply: 'boundary ' },
  { label: 'control', type: 'keyword', info: 'Declare a control (circle with arrow)', apply: 'control ' },
  { label: 'entity', type: 'keyword', info: 'Declare an entity (circle with underline)', apply: 'entity ' },
  { label: 'database', type: 'keyword', info: 'Declare a database (cylinder)', apply: 'database ' },
  { label: 'collections', type: 'keyword', info: 'Declare a collection (stacked boxes)', apply: 'collections ' },
  { label: 'queue', type: 'keyword', info: 'Declare a queue (horizontal cylinder)', apply: 'queue ' },
  { label: 'rparticipant', type: 'keyword', info: 'Declare a rounded participant', apply: 'rparticipant ' },
  // Other keywords
  { label: 'title', type: 'keyword', info: 'Set diagram title', apply: 'title: ' },
  { label: 'activate', type: 'keyword', info: 'Start activation box', apply: 'activate ' },
  { label: 'deactivate', type: 'keyword', info: 'End activation box', apply: 'deactivate ' },
  { label: 'autoactivate on', type: 'keyword', info: 'Auto-activate on messages', apply: 'autoactivate on' },
  { label: 'autoactivate off', type: 'keyword', info: 'Disable auto-activate', apply: 'autoactivate off' },
  { label: 'note left of', type: 'keyword', info: 'Add note to the left', apply: 'note left of ' },
  { label: 'note right of', type: 'keyword', info: 'Add note to the right', apply: 'note right of ' },
  { label: 'note over', type: 'keyword', info: 'Add note over participant(s)', apply: 'note over ' },
  { label: 'note across', type: 'keyword', info: 'Note spanning all participants', apply: 'note across: ' },
  { label: 'end note', type: 'keyword', info: 'End multiline note', apply: 'end note' },
  { label: 'alt', type: 'keyword', info: 'Alternative (if/else) block', apply: 'alt ' },
  { label: 'else', type: 'keyword', info: 'Else branch in alt block', apply: 'else ' },
  { label: 'opt', type: 'keyword', info: 'Optional block', apply: 'opt ' },
  { label: 'loop', type: 'keyword', info: 'Loop block', apply: 'loop ' },
  { label: 'par', type: 'keyword', info: 'Parallel execution block', apply: 'par ' },
  { label: 'and', type: 'keyword', info: 'Additional parallel branch', apply: 'and ' },
  { label: 'break', type: 'keyword', info: 'Break block', apply: 'break ' },
  { label: 'critical', type: 'keyword', info: 'Critical section', apply: 'critical ' },
  { label: 'end', type: 'keyword', info: 'End block', apply: 'end' },
  // Lifecycle
  { label: 'create', type: 'keyword', info: 'Create participant mid-diagram', apply: 'create ' },
  { label: 'destroy', type: 'keyword', info: 'Destroy participant', apply: 'destroy ' },
  // Containers
  { label: 'box', type: 'keyword', info: 'Box around participants', apply: 'box "Title" ' },
  { label: 'end box', type: 'keyword', info: 'End box', apply: 'end box' },
  { label: 'ref over', type: 'keyword', info: 'Reference block', apply: 'ref over ' },
  { label: 'group', type: 'keyword', info: 'Participant group', apply: 'group "Label"\n' },
  { label: 'end group', type: 'keyword', info: 'End participant group', apply: 'end group' },
  { label: 'frame', type: 'keyword', info: 'Frame around diagram', apply: 'frame "Title"\n' },
  { label: 'end frame', type: 'keyword', info: 'End frame', apply: 'end frame' },
  // Dividers and spacing
  { label: 'divider (== text ==)', type: 'keyword', info: 'Divider with centered text', apply: '== Title ==' },
  { label: 'divider delay', type: 'keyword', info: 'Delay divider (dotted lifelines)', apply: 'divider delay: ' },
  { label: 'divider delay with height', type: 'keyword', info: 'Delay divider with min height', apply: 'divider delay with height 40: ' },
  { label: 'divider tear', type: 'keyword', info: 'Tear divider (jagged lines)', apply: 'divider tear: ' },
  { label: 'divider tear with height', type: 'keyword', info: 'Tear divider with min height', apply: 'divider tear with height 30: ' },
  // Lifeline style
  { label: 'lifelinestyle', type: 'keyword', info: 'Global lifeline style (#color;width;solid|dashed|dotted)', apply: 'lifelinestyle #gray;1;solid' },
  { label: 'lifelinestyle (participant)', type: 'keyword', info: 'Per-participant lifeline style', apply: 'lifelinestyle Participant #red;2;dashed' },
  { label: 'activecolor', type: 'keyword', info: 'Global activation color', apply: 'activecolor #lightblue' },
  { label: 'activecolor (participant)', type: 'keyword', info: 'Per-participant activation color', apply: 'activecolor Participant #yellow' },
  { label: 'layer', type: 'keyword', info: 'Assign participants to a color layer', apply: 'layer app Participant1, Participant2' },
  { label: 'layerstyle', type: 'keyword', info: 'Define layer colors', apply: 'layerstyle app #2563EB #DBEAFE' },
  { label: 'layerstyle (with label)', type: 'keyword', info: 'Layer with display label', apply: 'layerstyle "Display Name" as app #2563EB #DBEAFE' },
  { label: 'space', type: 'keyword', info: 'Vertical space (1 line = 45px)', apply: 'space' },
  { label: 'space N', type: 'keyword', info: 'Vertical space (N lines × 45px)', apply: 'space 2' },
  { label: 'space Npx', type: 'keyword', info: 'Vertical space (raw pixels)', apply: 'space 100px' },
  { label: 'space -N', type: 'keyword', info: 'Negative space (pulls up)', apply: 'space -1' },
  { label: 'delay', type: 'keyword', info: 'Delay indicator (...)', apply: '...' },
  { label: 'delay (with text)', type: 'keyword', info: 'Delay with custom text', apply: '... waiting' },
  { label: 'participantstyle', type: 'keyword', info: 'Global participant style', apply: 'participantstyle #fill #border' },
  { label: 'messagestyle', type: 'keyword', info: 'Global message style', apply: 'messagestyle #color;width;dash' },
  { label: 'divider', type: 'keyword', info: 'Divider line', apply: 'divider' },
  { label: 'divider (with text)', type: 'keyword', info: 'Divider with label', apply: 'divider: Section Break' },
  // Autonumber
  { label: 'autonumber', type: 'keyword', info: 'Auto-number messages', apply: 'autonumber' },
  { label: 'autonumber off', type: 'keyword', info: 'Stop auto-numbering', apply: 'autonumber off' },
  { label: 'autonumber resume', type: 'keyword', info: 'Resume auto-numbering', apply: 'autonumber resume' },
  // Layout
  { label: 'bottomparticipants true', type: 'keyword', info: 'Show participants at bottom', apply: 'bottomparticipants true' },
  { label: 'bottomparticipants false', type: 'keyword', info: 'Hide bottom participants', apply: 'bottomparticipants false' },
  { label: 'participantspacing', type: 'keyword', info: 'Set minimum participant spacing', apply: 'participantspacing 10' },
  { label: 'theme', type: 'keyword', info: 'Set theme (default, vivid, corporate, ocean, earth, neon)', apply: 'theme vivid' },
  // ——— Workflow diagram keywords ———
  { label: 'diagram sequence', type: 'keyword', info: 'Sequence diagram (default)', apply: 'diagram sequence\n' },
  { label: 'diagram workflow', type: 'keyword', info: 'Workflow/flowchart diagram', apply: 'diagram workflow\n' },
  { label: 'direction TB', type: 'keyword', info: 'Workflow rank axis: top→bottom', apply: 'direction TB' },
  { label: 'direction LR', type: 'keyword', info: 'Workflow rank axis: left→right', apply: 'direction LR' },
  { label: 'start', type: 'keyword', info: 'Workflow start node (pill)', apply: 'start ' },
  { label: 'stop', type: 'keyword', info: 'Workflow stop node (pill)', apply: 'stop ' },
  { label: 'task', type: 'keyword', info: 'Workflow task (rect)', apply: 'task ' },
  { label: 'decision', type: 'keyword', info: 'Workflow decision (diamond)', apply: 'decision ' },
  { label: 'subprocess', type: 'keyword', info: 'Workflow subprocess (double-border rect)', apply: 'subprocess ' },
  { label: 'input', type: 'keyword', info: 'Workflow input (parallelogram)', apply: 'input ' },
  { label: 'output', type: 'keyword', info: 'Workflow output (parallelogram)', apply: 'output ' },
  { label: 'wait', type: 'keyword', info: 'Workflow wait (rounded + WAIT tag)', apply: 'wait ' },
  { label: 'fork', type: 'keyword', info: 'Workflow fork bar', apply: 'fork ' },
  { label: 'join', type: 'keyword', info: 'Workflow join bar', apply: 'join ' },
  { label: 'lane', type: 'keyword', info: 'Swimlane block', apply: 'lane Label\n' },
  { label: 'end lane', type: 'keyword', info: 'End a swimlane block', apply: 'end lane' },
  { label: 'arrange rank same', type: 'keyword', info: 'Force nodes onto one rank', apply: 'arrange rank same A, B' },
  { label: 'arrange before', type: 'keyword', info: 'rank(A) < rank(B)', apply: 'arrange A before B' },
  { label: 'arrange order', type: 'keyword', info: 'Fixed relative order within a rank', apply: 'arrange order A, B, C' },
  { label: 'arrange align', type: 'keyword', info: 'Same column (TB) / row (LR)', apply: 'arrange align A, B' },
  { label: 'arrange spacing', type: 'keyword', info: 'rankGap [nodeGap] px', apply: 'arrange spacing 60 40' },
  { label: 'arrange quality fast', type: 'keyword', info: 'Use the fast arrange tier', apply: 'arrange quality fast' },
  { label: 'arrange quality tidy', type: 'keyword', info: 'Use the tidy arrange tier', apply: 'arrange quality tidy' },
  // ——— Architecture diagram keywords ———
  { label: 'diagram architecture', type: 'keyword', info: 'Architecture diagram (zones + nodes)', apply: 'diagram architecture\n' },
  { label: 'zone', type: 'keyword', info: 'A nestable container zone', apply: 'zone "Label"\n' },
  { label: 'end zone', type: 'keyword', info: 'End a zone', apply: 'end zone' },
  { label: 'person', type: 'keyword', info: 'A person (head + shoulders)', apply: 'person ' },
  { label: 'service', type: 'keyword', info: 'A service (rounded rect, «service»)', apply: 'service ' },
  { label: 'app', type: 'keyword', info: 'An app (rounded rect, «app»)', apply: 'app ' },
  { label: 'gateway', type: 'keyword', info: 'A gateway (hexagon)', apply: 'gateway ' },
  { label: 'database', type: 'keyword', info: 'A database (vertical cylinder)', apply: 'database ' },
  { label: 'cache', type: 'keyword', info: 'A cache (cylinder, «cache»)', apply: 'cache ' },
  { label: 'queue', type: 'keyword', info: 'A queue (horizontal cylinder)', apply: 'queue ' },
  { label: 'storage', type: 'keyword', info: 'Storage (folded-corner rect)', apply: 'storage ' },
  { label: 'function', type: 'keyword', info: 'A function (rounded rect, «fn»)', apply: 'function ' },
  { label: 'external', type: 'keyword', info: 'An external system (dashed rect)', apply: 'external ' },
  { label: 'node', type: 'keyword', info: 'A generic node (plain rect)', apply: 'node ' },
  { label: 'iconpack', type: 'keyword', info: 'Declare an icon pack (Phase 3)', apply: 'iconpack aws' },
];

const snippets = [
  {
    label: 'participant-alias',
    type: 'snippet',
    info: 'Participant with alias',
    apply: 'participant LongName as Alias'
  },
  {
    label: 'message-sync',
    type: 'snippet',
    info: 'Synchronous message',
    apply: 'A -> B: Message'
  },
  {
    label: 'message-async',
    type: 'snippet',
    info: 'Asynchronous/return message',
    apply: 'A --> B: Response'
  },
  {
    label: 'message-open',
    type: 'snippet',
    info: 'Open arrow message',
    apply: 'A ->> B: Async call'
  },
  {
    label: 'alt-block',
    type: 'snippet',
    info: 'Alternative (if/else) block',
    apply: 'alt condition\n  A -> B: if branch\nelse other\n  A -> B: else branch\nend'
  },
  {
    label: 'opt-block',
    type: 'snippet',
    info: 'Optional block',
    apply: 'opt condition\n  A -> B: optional action\nend'
  },
  {
    label: 'loop-block',
    type: 'snippet',
    info: 'Loop block',
    apply: 'loop condition\n  A -> B: repeated action\nend'
  },
  {
    label: 'activate-block',
    type: 'snippet',
    info: 'Activation block',
    apply: 'activate A\nA -> B: processing\ndeactivate A'
  },
  {
    label: 'create-destroy',
    type: 'snippet',
    info: 'Create and destroy participant',
    apply: 'create participant B\nA -> B: initialize\nB -> A: ready\ndestroy B'
  },
  {
    label: 'box-block',
    type: 'snippet',
    info: 'Box around participants',
    apply: 'box "Service Layer" #lightblue\nparticipant A\nparticipant B\nend box'
  },
  {
    label: 'ref-block',
    type: 'snippet',
    info: 'Reference block',
    apply: 'ref over A, B: See other diagram'
  },
  {
    label: 'note-multiline',
    type: 'snippet',
    info: 'Multiline note',
    apply: 'note over A\n  Line 1\n  Line 2\nend note'
  },
  {
    label: 'frame-block',
    type: 'snippet',
    info: 'Frame around diagram',
    apply: 'frame "Title"\nparticipant A\nparticipant B\nA -> B: message\nend frame'
  },
  {
    label: 'group-block',
    type: 'snippet',
    info: 'Participant group',
    apply: 'group "Label"\nparticipant A\nparticipant B\nend group'
  },
  {
    label: 'divider-delay',
    type: 'snippet',
    info: 'Delay divider with multiline text',
    apply: 'divider delay: Processing takes a while'
  },
  {
    label: 'divider-tear',
    type: 'snippet',
    info: 'Tear divider with height',
    apply: 'divider tear with height 30: Time passes'
  },
  {
    label: 'workflow-diagram',
    type: 'snippet',
    info: 'Workflow diagram template',
    apply: `diagram workflow
title: Workflow Title
direction TB

start Begin
task "Do work" as Work
decision "OK?" as Check
stop Done

Begin -> Work
Work -> Check
Check -> Done: yes
Check -> Work: no`
  },
  {
    label: 'basic-diagram',
    type: 'snippet',
    info: 'Basic diagram template',
    apply: `title: Diagram Title

participant Client
participant Server

Client -> Server: Request
activate Server
Server --> Client: Response
deactivate Server`
  },
];

// Extract participant names from the current document
function getParticipants(doc: string): string[] {
  const participants: string[] = [];
  const lines = doc.split('\n');

  for (const line of lines) {
    // Match participant/actor declarations
    const participantMatch = line.match(/^\s*(?:participant|actor)\s+(\S+)(?:\s+as\s+(\S+))?/i);
    if (participantMatch) {
      const name = participantMatch[2] ?? participantMatch[1];
      if (name) participants.push(name);
    }

    // Match participants from messages
    const messageMatch = line.match(/^\s*(\S+)\s*(?:--?>?>|--?x|--?>>)\s*(\S+)/);
    if (messageMatch) {
      const from = messageMatch[1];
      const to = messageMatch[2];
      if (from && !participants.includes(from)) participants.push(from);
      if (to && !participants.includes(to)) participants.push(to);
    }
  }

  return [...new Set(participants)];
}

// Autocomplete function
function sequenceDiagramCompletion(context: CompletionContext): CompletionResult | null {
  const word = context.matchBefore(/[\w-]*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;

  const doc = context.state.doc.toString();
  const participants = getParticipants(doc);

  // Get current line to provide context-aware completions
  const line = context.state.doc.lineAt(context.pos);
  const lineText = line.text.slice(0, context.pos - line.from);

  const options: Array<{ label: string; type: string; info?: string; apply?: string; boost?: number }> = [];

  // Add keywords at start of line
  if (lineText.trim() === word.text || lineText.trim() === '') {
    options.push(...keywords);
    options.push(...snippets);
  }

  // Add participant completions after certain keywords
  if (/^\s*(activate|deactivate|note\s+(?:left of|right of|over))\s*$/i.test(lineText)) {
    participants.forEach(p => {
      options.push({ label: p, type: 'variable', info: 'Participant', boost: 2 });
    });
  }

  // Add arrow completions after participant name
  if (/^\s*\w+\s*$/.test(lineText)) {
    options.push(
      { label: '->', type: 'operator', info: 'Sync message', apply: '-> ', boost: 3 },
      { label: '-->', type: 'operator', info: 'Return/async message', apply: '--> ', boost: 2 },
      { label: '->>', type: 'operator', info: 'Open arrow', apply: '->> ', boost: 1 },
      { label: '-x', type: 'operator', info: 'Lost message', apply: '-x ', boost: 0 },
      { label: '<->', type: 'operator', info: 'Bidirectional', apply: '<-> ', boost: 0 },
      { label: '<-->', type: 'operator', info: 'Bidirectional dashed', apply: '<--> ', boost: 0 },
      { label: '->o', type: 'operator', info: 'Circle end', apply: '->o ', boost: 0 },
      { label: 'o->', type: 'operator', info: 'Circle start', apply: 'o-> ', boost: 0 },
    );
  }

  // Add participant completions after arrows
  if (/^\s*\w+\s*(?:--?>?>|--?x|--?>>)\s*$/i.test(lineText)) {
    participants.forEach(p => {
      options.push({ label: p, type: 'variable', info: 'Participant', boost: 2 });
    });
  }

  // Add colon completion
  if (/^\s*\w+\s*(?:--?>?>|--?x|--?>>)\s*\w+\s*$/.test(lineText)) {
    options.push({ label: ':', type: 'punctuation', info: 'Message text', apply: ': ', boost: 3 });
  }

  // Always include participant names as general completions
  participants.forEach(p => {
    if (!options.find(o => o.label === p)) {
      options.push({ label: p, type: 'variable', info: 'Participant' });
    }
  });

  return {
    from: word.from,
    options,
    validFor: /^[\w-]*$/
  };
}

const lightTheme = EditorView.theme({
  '&': { backgroundColor: '#ffffff', color: '#1a1a1a' },
  '.cm-gutters': { backgroundColor: '#f8f9fa', color: '#6c757d', borderRight: '1px solid #dee2e6' },
  '.cm-activeLineGutter': { backgroundColor: '#e9ecef' },
  '.cm-activeLine': { backgroundColor: '#f8f9fa' },
  '.cm-tooltip': { backgroundColor: '#ffffff', border: '1px solid #dee2e6', borderRadius: '4px' },
  '.cm-tooltip-autocomplete': { '& > ul > li': { padding: '4px 8px' } },
  '.cm-completionLabel': { fontSize: '13px' },
  '.cm-completionDetail': { fontSize: '12px', color: '#6c757d', marginLeft: '8px' },
});

const darkTheme = EditorView.theme({
  '&': { backgroundColor: '#1e1e1e', color: '#d4d4d4' },
  '.cm-gutters': { backgroundColor: '#252526', color: '#858585', borderRight: '1px solid #3c3c3c' },
  '.cm-activeLineGutter': { backgroundColor: '#2d2d30' },
  '.cm-activeLine': { backgroundColor: '#2d2d30' },
  '.cm-tooltip': { backgroundColor: '#252526', border: '1px solid #3c3c3c', borderRadius: '4px' },
  '.cm-tooltip-autocomplete': { '& > ul > li': { padding: '4px 8px' } },
  '.cm-completionLabel': { fontSize: '13px' },
  '.cm-completionDetail': { fontSize: '12px', color: '#858585', marginLeft: '8px' },
}, { dark: true });

const getThemeExtension = (isDark: boolean) => [
  isDark ? darkTheme : lightTheme,
  syntaxHighlighting(isDark ? darkHighlightStyle : lightHighlightStyle),
];

const baseExtensions = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  history(),
  keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
  sequenceDiagramLanguage,
  autocompletion({
    override: [sequenceDiagramCompletion],
    icons: true,
    addToOptions: [
      {
        render: (completion) => {
          const span = document.createElement('span');
          span.className = 'cm-completionDetail';
          span.textContent = completion.info as string || '';
          return span;
        },
        position: 100
      }
    ]
  }),
  EditorView.lineWrapping,
  EditorView.theme({
    '&': { height: '100%', fontSize: '14px' },
    '.cm-scroller': { fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace" },
    '.cm-content': { padding: '10px 0' },
    '.cm-line': { padding: '0 10px' },
  }),
  EditorView.updateListener.of((update) => {
    if (update.docChanged) {
      emit('update:modelValue', update.state.doc.toString());
    }
  }),
];

onMounted(() => {
  if (!editorContainer.value) return;

  const state = EditorState.create({
    doc: props.modelValue,
    extensions: [
      ...baseExtensions,
      themeCompartment.of(getThemeExtension(props.theme === 'dark')),
    ],
  });

  editorView = new EditorView({
    state,
    parent: editorContainer.value,
  });
});

onBeforeUnmount(() => {
  editorView?.destroy();
});

watch(() => props.modelValue, (newVal) => {
  if (editorView && newVal !== editorView.state.doc.toString()) {
    editorView.dispatch({
      changes: { from: 0, to: editorView.state.doc.length, insert: newVal },
    });
  }
});

watch(() => props.theme, (newTheme) => {
  if (editorView) {
    editorView.dispatch({
      effects: themeCompartment.reconfigure(getThemeExtension(newTheme === 'dark')),
    });
  }
});

const goToLine = (line: number) => {
  if (!editorView) return;
  const doc = editorView.state.doc;
  if (line < 1 || line > doc.lines) return;
  const lineInfo = doc.line(line);
  editorView.dispatch({
    selection: { anchor: lineInfo.from },
    effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
  });
  editorView.focus();
};

defineExpose({ goToLine });
</script>

<template>
  <div ref="editorContainer" class="editor-container"></div>
</template>

<style scoped>
.editor-container {
  height: 100%;
  overflow: hidden;
}

.editor-container :deep(.cm-editor) {
  height: 100%;
}

.editor-container :deep(.cm-scroller) {
  overflow: auto;
}

.editor-container :deep(.cm-tooltip-autocomplete) {
  min-width: 200px;
}

.editor-container :deep(.cm-completionIcon) {
  padding-right: 8px;
}

.editor-container :deep(.cm-completionIcon-keyword)::after {
  content: 'K';
  color: #0033b3;
  font-weight: bold;
}

.editor-container :deep(.cm-completionIcon-snippet)::after {
  content: 'S';
  color: #9c27b0;
  font-weight: bold;
}

.editor-container :deep(.cm-completionIcon-variable)::after {
  content: 'P';
  color: #871094;
  font-weight: bold;
}

.editor-container :deep(.cm-completionIcon-operator)::after {
  content: '→';
  color: #e65100;
  font-weight: bold;
}
</style>
