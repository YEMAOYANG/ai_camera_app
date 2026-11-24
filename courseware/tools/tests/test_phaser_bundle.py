import unittest
from courseware.tools.phaser_bundle import widget_source


class PhaserBundleTests(unittest.TestCase):
    def test_widgets_reject_unregistered_lesson_art(self):
        with self.assertRaisesRegex(ValueError, 'Unregistered image'):
            widget_source({'mode': 'ferry', 'levels': [{}, {}, {}],
                           'assets': {'rabbit': 'unregistered'}}, {})

    def test_unknown_mechanics_and_missing_level_progression_are_rejected(self):
        for spec in [{'mode': 'unknown', 'levels': [{}, {}, {}]},
                     {'mode': 'arc', 'levels': [{}]}]:
            with self.assertRaises(ValueError):
                widget_source(spec, {})

    def test_local_bundle_retains_classroom_protocol_and_pins_engine(self):
        spec = {'mode': 'arc', 'title': '配置标题', 'introduction': '配置口令',
                'levels': [{}, {}, {}], 'assets': {'rabbit': 'rabbit'}}
        html, css, script, digest = widget_source(spec, {'rabbit': {}})
        self.assertIn('K.game(', script)
        self.assertIn('MiraPhaser({', script)
        from courseware.tools.verify_linked_context import game_configuration
        configuration = game_configuration('<script>' + script + '</script>')
        self.assertEqual(configuration['status'], 'literal_authored_expressions')
        self.assertIn('配置口令', configuration['entryPoints'][0]['configurationExpression'])
        self.assertIn('current.taps.some', script)
        self.assertIn("imageLoadType: 'HTMLImageElement'", script)
        self.assertIn('__IMG:rabbit__', script)
        self.assertIn('data-phaser-adjust', html)
        self.assertIn('min-width:168px', css)
        self.assertEqual(len(digest), 64)
        self.assertNotIn('<script src=', html)
        self.assertNotIn('export function ', script)
        self.assertNotIn('</body', script.lower())
        self.assertNotIn('</script', script.lower())


if __name__ == '__main__':
    unittest.main()
