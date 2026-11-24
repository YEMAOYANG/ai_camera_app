"""Planning-stage checks: no raster creation or browser is needed."""

import importlib.util
import json
from pathlib import Path
import sys
import unittest


ROOT = Path(__file__).resolve().parents[1]


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


rebuilt = load('pencil_rebuild_v6', ROOT / 'diagrams' / 'rebuild.py')
legacy = load('pencil_legacy_records', ROOT / 'diagrams' / 'render.py')


class RebuildPlanTest(unittest.TestCase):
    def test_loads_match_the_retained_paired_view_model(self):
        for new, old in zip(rebuilt.LOADS, legacy.TRIALS):
            self.assertEqual([(x.kind, x.compartment, x.offset, x.height) for x in new],
                             [(x.kind, x.bin, x.offset, x.size) for x in old])

    def test_capacity_has_two_separate_positions_and_only_two_actual_pencil_tops(self):
        plans = rebuilt.plans()
        expected = [x for x in rebuilt.LOADS[2] if x.compartment == 'low']
        for key in ('low-bin-plan-detail', 'low-bin-trial-detail'):
            plan = plans[key]
            self.assertEqual([x['kind'] for x in plan['footprints']], [x.kind for x in expected])
            self.assertEqual(plan['projection'], 'top')
            self.assertEqual(plan['pairedRetainedSide'], 'trial-3-side')
            (a, b) = plan['footprints']
            self.assertGreater(b['center'][0]-a['center'][0], a['radius']+b['radius'])
        reserved = plans['low-bin-plan-detail']['primitives']
        self.assertEqual(sum(p.get('tag') == 'reserved-position' for p in reserved), 2)
        self.assertFalse(any(p.get('tag') in {x.kind for x in expected} for p in reserved))
        actual = plans['low-bin-trial-detail']['primitives']
        self.assertEqual(sum(p.get('tag') in {x.kind for x in expected} for p in actual), 2)

    def test_base_designs_change_only_support_width_without_claiming_a_trial_result(self):
        plans = rebuilt.plans()
        narrow, wide = (plans['same-load-'+width+'-base'] for width in ('narrow', 'wide'))
        self.assertEqual(narrow['load'], wide['load'])
        self.assertEqual(narrow['holderBounds'], wide['holderBounds'])
        self.assertLess(narrow['baseBounds'][2]-narrow['baseBounds'][0],
                        wide['baseBounds'][2]-wide['baseBounds'][0])
        unchanged = lambda p: [x for x in p['primitives']
                               if not str(x.get('tag','')).startswith('base-contact')]
        self.assertEqual(unchanged(narrow), unchanged(wide))
        self.assertEqual(narrow['baseDepthProjection'],wide['baseDepthProjection'])
        for plan in (narrow, wide):
            self.assertIs(plan['releasePerformed'], False)
            self.assertIsNone(plan['observedPhysicalOutcome'])

    def test_every_new_primitive_stays_in_its_own_frame(self):
        plans = rebuilt.plans()
        self.assertEqual(set(plans), rebuilt.REVISED_IDS)
        for name, plan in plans.items():
            width, height = plan['size']
            for p in plan['primitives']:
                if 'box' in p:
                    x0,y0,x1,y1 = p['box']
                    self.assertTrue(0 <= x0 < x1 <= width, (name,p))
                    self.assertTrue(0 <= y0 < y1 <= height, (name,p))
                else:
                    self.assertTrue(all(0 <= x <= width and 0 <= y <= height
                                        for x,y in p['points']), (name,p))

    def test_material_arrows_end_on_the_matching_component(self):
        parts = rebuilt.plans()['design-plan']['primitives']
        by_tag = {p['tag']:p for p in parts if p.get('tag')}
        x,y = by_tag['paper-to-cylinder']['points'][-1]
        x0,y0,x1,y1 = by_tag['low-cylinder-wall']['box']
        elliptical = lambda inset: ((x-(x0+x1)/2)/((x1-x0)/2-inset))**2 + ((y-(y0+y1)/2)/((y1-y0)/2-inset))**2
        self.assertLess(elliptical(0),1)
        self.assertGreater(elliptical(12),1)
        x,y = by_tag['cardboard-to-base']['points'][-1]
        x0,y0,x1,y1 = by_tag['planned-base']['box']
        self.assertTrue(x0 < x < x1 and y0 < y < y1)
        x,y = by_tag['tray-paper-to-tray']['points'][-1]
        x0,y0,x1,y1 = by_tag['planned-tray']['box']
        self.assertTrue(x0 < x < x1 and y0 < y < y1)

    def test_planning_does_not_create_rasters_and_game_cues_have_their_actual_scene(self):
        before = {p.relative_to(ROOT) for p in ROOT.rglob('*.png')}
        rebuilt.plans()
        self.assertEqual({p.relative_to(ROOT) for p in ROOT.rglob('*.png')},before)
        lesson = json.loads((ROOT/'lesson.json').read_text())
        for key in rebuilt.REVISED_IDS:
            path = lesson['images'][key]['file']
            self.assertEqual(path, 'assets/v7/'+key+'.png')
        scenes = {s['key']:s for s in lesson['scenes']}
        for key in ('sort-parts','take-two-views'):
            game = scenes[key]
            self.assertEqual(game['gameAudioVersion'],2)
            release = next(b for b in game['script'] if b.get('setState') == {'pause':False})
            self.assertIs(release['waitForDemoResult'], True)
            for ident in game['gameAudio'].values():
                source,number = ident.rsplit('-',1)
                self.assertIn('say', scenes[source]['script'][int(number)-1])
        for key in ('choose-materials','build-and-try','compare-photos'):
            words = ''.join(b.get('say','') for b in scenes[key]['script'])
            self.assertNotIn('再按快门', words)
            self.assertNotIn('再推', words)


if __name__ == '__main__':
    unittest.main()
