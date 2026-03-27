import unittest
from davinci.parser import parse


class TestParser(unittest.TestCase):

    def test_title(self):
        r = parse('title: Hello World')
        self.assertEqual(r.title, 'Hello World')
        self.assertEqual(len(r.errors), 0)

    def test_explicit_participants(self):
        r = parse('participant Alice\nactor Bob\ndatabase DB')
        self.assertEqual(len(r.participants), 3)
        self.assertEqual(r.participants[0].type, 'participant')
        self.assertEqual(r.participants[1].type, 'actor')
        self.assertEqual(r.participants[2].type, 'database')

    def test_participant_alias(self):
        r = parse('participant "Web App" as App')
        self.assertEqual(r.participants[0].id, 'App')
        self.assertEqual(r.participants[0].name, 'Web App')

    def test_implicit_participants(self):
        r = parse('Alice -> Bob: Hello')
        self.assertEqual(len(r.participants), 2)
        self.assertEqual(r.participants[0].id, 'Alice')
        self.assertEqual(r.participants[1].id, 'Bob')

    def test_sync_message(self):
        r = parse('Alice -> Bob: Hello')
        msg = next(e for e in r.elements if e.element_type() == 'message')
        self.assertEqual(msg.from_p, 'Alice')
        self.assertEqual(msg.to_p, 'Bob')
        self.assertEqual(msg.text, 'Hello')
        self.assertEqual(msg.arrow_type, 'solid')
        self.assertEqual(msg.arrow_head, 'filled')

    def test_dashed_message(self):
        r = parse('Alice --> Bob: Response')
        msg = next(e for e in r.elements if e.element_type() == 'message')
        self.assertEqual(msg.arrow_type, 'dashed')

    def test_async_message(self):
        r = parse('Alice ->> Bob: Async')
        msg = next(e for e in r.elements if e.element_type() == 'message')
        self.assertEqual(msg.arrow_head, 'open')

    def test_lost_message(self):
        r = parse('Alice -x Bob: Lost')
        msg = next(e for e in r.elements if e.element_type() == 'message')
        self.assertEqual(msg.arrow_head, 'cross')

    def test_activate_deactivate(self):
        r = parse('participant Alice\nactivate Alice\ndeactivate Alice')
        types = [e.element_type() for e in r.elements if e.element_type() in ('activate', 'deactivate')]
        self.assertEqual(types, ['activate', 'deactivate'])

    def test_notes(self):
        r = parse('participant Alice\nnote left of Alice: Left\nnote right of Alice: Right\nnote over Alice: Over')
        notes = [e for e in r.elements if e.element_type() == 'note']
        self.assertEqual(len(notes), 3)
        self.assertEqual(notes[0].position, 'left')
        self.assertEqual(notes[1].position, 'right')
        self.assertEqual(notes[2].position, 'over')

    def test_alt_fragment(self):
        r = parse('alt Success\n  Alice -> Bob: OK\nelse Failure\n  Alice -> Bob: Error\nend')
        types = [e.element_type() for e in r.elements]
        self.assertIn('fragment_start', types)
        self.assertIn('fragment_else', types)
        self.assertIn('fragment_end', types)
        frag = next(e for e in r.elements if e.element_type() == 'fragment_start')
        self.assertEqual(frag.fragment_type, 'alt')

    def test_loop_fragment(self):
        r = parse('loop Every 5s\n  Alice -> Bob: Ping\nend')
        frag = next(e for e in r.elements if e.element_type() == 'fragment_start')
        self.assertEqual(frag.fragment_type, 'loop')
        self.assertEqual(frag.label, 'Every 5s')

    def test_par_and_fragment(self):
        r = parse('par Task A\n  Alice -> Bob: A\nand Task B\n  Alice -> Charlie: B\nend')
        frag = next(e for e in r.elements if e.element_type() == 'fragment_start')
        self.assertEqual(frag.fragment_type, 'par')
        and_el = next(e for e in r.elements if e.element_type() == 'fragment_else')
        self.assertEqual(and_el.fragment_type, 'and')

    def test_divider(self):
        r = parse('divider: Phase 2')
        self.assertTrue(any(e.element_type() == 'divider' for e in r.elements))

    def test_autonumber(self):
        r = parse('autonumber\nAlice -> Bob: Hi')
        self.assertTrue(any(e.element_type() == 'autonumber' for e in r.elements))

    def test_autoactivate(self):
        r = parse('autoactivate on')
        self.assertTrue(any(e.element_type() == 'autoactivate' for e in r.elements))

    def test_space(self):
        r = parse('space')
        self.assertTrue(any(e.element_type() == 'space' for e in r.elements))

    def test_theme(self):
        r = parse('theme vivid')
        self.assertEqual(r.theme_name, 'vivid')

    def test_bottom_participants(self):
        r = parse('bottomparticipants true')
        self.assertTrue(r.bottom_participants)

    def test_create_destroy(self):
        r = parse('participant Alice\ncreate database DB\nAlice -> DB: Init\ndestroy DB')
        types = [e.element_type() for e in r.elements]
        self.assertIn('create', types)
        self.assertIn('destroy', types)

    def test_unknown_syntax_error(self):
        r = parse('gobbledygook')
        self.assertGreater(len(r.errors), 0)

    def test_comments_and_blanks(self):
        r = parse('# comment\n\nAlice -> Bob: Hi')
        self.assertEqual(len(r.errors), 0)
        msgs = [e for e in r.elements if e.element_type() == 'message']
        self.assertEqual(len(msgs), 1)

    def test_multiline_note(self):
        r = parse('participant Alice\nnote right of Alice\n  Line one\n  Line two\nend note')
        note = next(e for e in r.elements if e.element_type() == 'note')
        self.assertIn('Line one', note.text)
        self.assertIn('Line two', note.text)

    def test_note_across(self):
        r = parse('note across: Full width note')
        note = next(e for e in r.elements if e.element_type() == 'note')
        self.assertEqual(note.position, 'across')

    def test_delay(self):
        r = parse('... Waiting')
        self.assertTrue(any(e.element_type() == 'delay' for e in r.elements))


if __name__ == '__main__':
    unittest.main()
