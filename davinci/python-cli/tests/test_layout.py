import unittest
from davinci.parser import parse
from davinci.layout import calculate_layout
from davinci.types import DEFAULT_LAYOUT_CONFIG


class TestLayout(unittest.TestCase):

    def test_participants_left_to_right(self):
        r = parse('participant Alice\nparticipant Bob\nparticipant Charlie')
        layout = calculate_layout(r, DEFAULT_LAYOUT_CONFIG)
        ax = layout.participant_positions['Alice'].x
        bx = layout.participant_positions['Bob'].x
        cx = layout.participant_positions['Charlie'].x
        self.assertLess(ax, bx)
        self.assertLess(bx, cx)

    def test_positive_dimensions(self):
        r = parse('Alice -> Bob: Hello')
        layout = calculate_layout(r, DEFAULT_LAYOUT_CONFIG)
        self.assertGreater(layout.width, 0)
        self.assertGreater(layout.height, 0)

    def test_participant_widths(self):
        r = parse('participant "A Very Long Name" as Long')
        layout = calculate_layout(r, DEFAULT_LAYOUT_CONFIG)
        self.assertGreaterEqual(layout.participant_widths['Long'], 100)

    def test_title_increases_height(self):
        with_title = calculate_layout(parse('title: Test\nAlice -> Bob: Hi'), DEFAULT_LAYOUT_CONFIG)
        no_title = calculate_layout(parse('Alice -> Bob: Hi'), DEFAULT_LAYOUT_CONFIG)
        self.assertGreater(with_title.height, no_title.height)

    def test_more_messages_increases_height(self):
        short = calculate_layout(parse('Alice -> Bob: One'), DEFAULT_LAYOUT_CONFIG)
        long = calculate_layout(parse('Alice -> Bob: One\nBob -> Alice: Two\nAlice -> Bob: Three'), DEFAULT_LAYOUT_CONFIG)
        self.assertGreater(long.height, short.height)

    def test_lifeline_end(self):
        r = parse('Alice -> Bob: Hello\nBob -> Alice: World')
        layout = calculate_layout(r, DEFAULT_LAYOUT_CONFIG)
        self.assertGreater(layout.lifeline_end, 0)

    def test_bottom_participants(self):
        r = parse('bottomparticipants true\nAlice -> Bob: Hi')
        layout = calculate_layout(r, DEFAULT_LAYOUT_CONFIG)
        self.assertTrue(layout.bottom_participants)

    def test_empty_diagram(self):
        r = parse('participant Alice')
        layout = calculate_layout(r, DEFAULT_LAYOUT_CONFIG)
        self.assertGreater(layout.width, 0)
        self.assertGreater(layout.height, 0)


if __name__ == '__main__':
    unittest.main()
