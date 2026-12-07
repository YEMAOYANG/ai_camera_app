"""Passive witness tests use synthetic rasters, never a course approval."""
from copy import deepcopy
from hashlib import sha256
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

from courseware.tools.passive_text_contribution import SCHEMA, _nine_points, verify_passive_text_observation


class PassiveTextContributionTests(unittest.TestCase):
    def test_exact_pixel_contribution_restoration_and_source_binding(self):
        with TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR']) as temporary:
            root = Path(temporary)
            image = Image.new('RGB', (640, 360), 'white')
            hidden = image.copy()
            image.paste((107, 68, 35), (30, 80, 34, 85))
            refs = {}
            for name, raster in (('original', image), ('hidden', hidden), ('restored', image)):
                file = root / (name + '.png')
                raster.save(file)
                refs[name] = {'path': str(file), 'sha256': sha256(file.read_bytes()).hexdigest()}
            content = '<p>字</p>'
            source_sha = sha256(content.encode()).hexdigest()
            bounds = {'left': 30, 'top': 80, 'width': 4, 'height': 5}
            geometry = dict(bounds=bounds, visible=bounds, samplePointsHit=False,
                            passiveTextParentNinePointsHit=True, passiveTextDocumentTimeOrigin=3600,
                            samplePoints=_nine_points(bounds), passiveTextParentHits=[True]*9,
                            textBinding=dict(textSha256=sha256('字'.encode()).hexdigest(), authoredHtmlSha256=source_sha,
                                             fontSetStatus='loaded', observedFontStyles=['bold 34px YaHei']))
            proof = dict(schemaVersion=SCHEMA, sceneId='example', targetId='text_sample', **refs,
                         originalLeafHit=False, parentNinePointsHit=True, leafPointerEvents='none',
                         originalStyleAttributePresent=False, originalInlineStyle=None, restoredInlineStyle=None,
                         documentTimeOrigin=3600, sourceHtmlSha256=source_sha, renderedHtmlSha256=source_sha,
                         pixelRegion=bounds)
            result = dict(id='feature', phase='slide-initial', targetType='text', targetId='text_sample', passed=True,
                          feature=dict(width=4, height=5, area=20), geometry=geometry, passiveTextContribution=proof,
                          baselineSha256='b' * 64)
            region = dict(id='feature', targetId='text_sample', before=dict(geometry=geometry, endedEpochMs=1),
                          after=dict(geometry=deepcopy(geometry), startedEpochMs=4))
            capture = dict(**refs['original'], captureStartedEpochMs=2, captureFinishedEpochMs=3, regions=[region])
            observation = dict(sceneId='example', criticalVisualChecks=dict(checks=[result], textCapture=capture))
            scene = dict(id='example', type='slide',
                         content=dict(canvas=dict(elements=[dict(id='text_sample', type='text', content=content)])))
            brief = dict(criticalVisualChecks=[dict(id='feature', sceneId='example', phase='slide-initial',
                         targetId='text_sample', targetType='text', expectedText='字',
                         baseline=dict(sha256='b' * 64),
                         minimum=dict(width=4, height=5, area=20),
                         colorCore=dict(rgb=[107, 68, 35], tolerance=24))])
            verify_passive_text_observation(observation, [scene], brief, root)
            for key, value in (('sourceHtmlSha256', '0' * 64), ('documentTimeOrigin', 3601),
                               ('restoredInlineStyle', 'visibility:hidden'), ('originalLeafHit', True),
                               ('hidden', {**refs['hidden'], 'sha256': '0' * 64})):
                with self.subTest(key=key), self.assertRaises(ValueError):
                    result['passiveTextContribution'] = {**proof, key: value}
                    verify_passive_text_observation(observation, [scene], brief, root)
            result['passiveTextContribution'] = proof
            for role in ('hidden', 'restored'):
                with self.subTest(role=role), self.assertRaises(ValueError):
                    filename = root / (role + '.png')
                    (image if role == 'hidden' else hidden).save(filename)
                    proof[role]['sha256'] = sha256(filename.read_bytes()).hexdigest()
                    verify_passive_text_observation(observation, [scene], brief, root)
                (hidden if role == 'hidden' else image).save(filename)
                proof[role]['sha256'] = sha256(filename.read_bytes()).hexdigest()
            del result['passiveTextContribution']
            with self.assertRaisesRegex(ValueError, 'missing its typed proof'):
                verify_passive_text_observation(observation, [scene], brief, root)
