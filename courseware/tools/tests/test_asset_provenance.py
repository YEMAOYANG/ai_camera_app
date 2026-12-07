from hashlib import sha256
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

from courseware.tools import asset_provenance, build, image_atlas


FIXTURE = Path(__file__).parent / 'fixtures' / 'build_lesson'


class StrictIllustrationTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve() / 'source'
        shutil.copytree(FIXTURE, self.root)
        self.lesson_path = self.root / 'lesson.json'
        self.lesson = json.loads(self.lesson_path.read_bytes())
        self.scene = next(s for s in self.lesson['scenes'] if s['type'] == 'interactive')
        self.page = self.root / 'pages' / (self.scene['page'] + '.js')

    def save_source(self):
        self.lesson_path.write_text(json.dumps(self.lesson), encoding='utf-8')

    def pin(self, key, receipt):
        path = self.root / asset_provenance.FILENAME
        index = json.loads(path.read_bytes()) if path.exists() else {
            'schemaVersion': asset_provenance.SCHEMA, 'receipts': {}}
        index['receipts'][key] = {'path': receipt.relative_to(self.root).as_posix(),
                                  'sha256': sha256(receipt.read_bytes()).hexdigest()}
        path.write_text(json.dumps(index), encoding='utf-8')

    def orchard(self, art):
        self.scene.pop('startImage', None)
        self.page.write_text(
            f'const config = {{levels: [], art: {art}}}; K.game(K.gameTemplates.orchardCatch(config));',
            encoding='utf-8',
        )

    def test_retained_two_board_cover_and_single_crop_require_original_pixels(self):
        def pin(path, value=None):
            target = self.root / path
            target.parent.mkdir(exist_ok=True)
            if isinstance(value, Image.Image):
                value.save(target)
            elif value is not None:
                target.write_text(json.dumps(value))
            return {'path': path, 'sha256': sha256(target.read_bytes()).hexdigest()}

        renderer = pin('art-source/renderer.py', 'original recorded render source')
        prompt = 'original illustration prompt'
        plan = pin('art-source/plan.json', {'boards': [{'key': k, 'prompt': prompt, 'roles': [k]}
                                                       for k in ('layer-a', 'layer-b')]})
        background = Image.new('RGBA', (8, 8), 'blue')
        sprite = Image.new('RGBA', (4, 4), 'white')
        sprite.putpixel((1, 1), (255, 0, 0, 255))
        cleaned = Image.new('RGBA', sprite.size, (0, 0, 0, 0))
        cleaned.putpixel((1, 1), (255, 0, 0, 255))
        crops = {}
        rows = {}
        for name, original, derived, clear in (('layer-a', background, background, False),
                                               ('layer-b', sprite, cleaned, True)):
            master = pin(f'art-source/{name}.png', original)
            output = pin(f'assets/{name}.png', derived)
            result = pin(f'art-source/{name}-result.json', {
                'provider': 'built-in ImageGen', 'status': 'returned_preserved', 'board': name,
                'source': f'/local/.codex/generated_images/session/{name}.png',
                'sha256': master['sha256'], 'dimensions': list(original.size)})
            intent = pin(f'art-source/{name}-intent.json', {
                'board': name, 'firstOnly': True, 'bodySha256': '9' * 64, 'roleIds': [name],
                'rawPromptSha256': sha256(prompt.encode()).hexdigest()})
            box = [0, 0, *original.size]
            crops[name] = {'promptPlan': plan, 'master': master, 'result': result, 'intent': intent,
                           'originId': name, 'renderer': renderer, 'output': output, 'crop': box,
                           'thumbnailMax': list(derived.size), 'clearNearWhiteFromBorder': clear}
            rows[name] = {'original': master, 'asset': output, 'crop': box, 'alpha': clear}
        crop_receipt = pin('art-source/crops.json', {'crops': rows})
        for row in crops.values():
            row['receipt'] = crop_receipt
        self.assertEqual(asset_provenance._legacy_crop(self.root, 'layer-a', crops['layer-a']).tobytes(),
                         background.tobytes())
        result = background.copy()
        result.alpha_composite(cleaned, (2, 2))
        output = pin('assets/retained.png', result)
        receipt = pin('art-source/composed.json', {'crops': crop_receipt, 'composed': [output]})
        claim = {'receipt': receipt, 'renderer': renderer, 'background': 'layer-a', 'sprite': 'layer-b',
                 'backgroundFit': [8, 8], 'spriteContain': [4, 4], 'spriteCenter': [4, 4]}
        index = {'legacyCrops': crops, 'composites': {'cover': claim}}
        raw = (self.root / output['path']).read_bytes()
        spec = {'file': output['path']}
        asset_provenance._legacy_composite(self.root, index, 'cover', spec, raw)
        with self.assertRaisesRegex(ValueError, 'original composition output SHA'):
            asset_provenance._legacy_composite(self.root, index, 'cover', spec, raw + b'changed')
        claim['spriteCenter'] = [3, 4]
        with self.assertRaisesRegex(ValueError, 'composition pixels'):
            asset_provenance._legacy_composite(self.root, index, 'cover', spec, raw)
        claim['spriteCenter'] = [4, 4]
        crops['layer-b']['crop'] = [0, 0, 3, 4]
        with self.assertRaisesRegex(ValueError, 'crop geometry'):
            asset_provenance._legacy_composite(self.root, index, 'cover', spec, raw)

    def test_legacy_build_unchanged_but_strict_missing_cover_is_rejected_before_output(self):
        first = build.prepare(self.root, self.root.parent / 'legacy', stage_id='test', now_ms=1)
        strict = self.root.parent / 'strict'
        with self.assertRaisesRegex(build.BuildError, 'startImage'):
            build.prepare(self.root, strict, stage_id='test', now_ms=1, require_illustration_provenance=True)
        self.assertFalse(strict.exists())
        file = self.root / self.lesson['images']['picture']['file']
        legacy_receipt = self.root / 'asset-origin.json'
        legacy_receipt.write_text(json.dumps({'schemaVersion': 'mira.courseware.asset-origin.v1',
            'originals': {'picture': {'file': file.relative_to(self.root).as_posix(),
                'sha256': sha256(file.read_bytes()).hexdigest(), 'generator': image_atlas.SOURCE,
                'prompt': 'fixture master image'}}}), encoding='utf-8')
        self.pin('picture', legacy_receipt)
        self.assertEqual(first, build.prepare(self.root, strict, stage_id='test', now_ms=1))

    def test_registered_abstract_background_and_counting_art_do_not_become_illustration_slots(self):
        self.scene.pop('startImage')
        self.page.write_text("K.gameTemplates.magnetMarbles({art:{backdrop:'__IMG:picture__',"
                             "icons:{2:'__IMG:picture__'}}});", encoding='utf-8')
        asset_provenance.check_registered_illustrations(self.root, self.lesson)

    def test_exact_count_position_and_geometry_can_each_be_the_start_image(self):
        file = self.root / self.lesson['images']['picture']['file']
        renderer = self.root / 'diagrams.py'
        renderer.write_text('# retained deterministic drawing source\n', encoding='utf-8')
        index_path = self.root / asset_provenance.FILENAME
        for key in ('tray-zero', 'queue-start', 'lawn-outline'):
            with self.subTest(key=key):
                self.lesson['images'][key] = self.lesson['images']['picture']
                self.scene['startImage'] = key
                diagram = {'kind': 'exact-diagram', 'image': key, 'sha256': sha256(file.read_bytes()).hexdigest(),
                           'renderer': {'path': renderer.name, 'sha256': sha256(renderer.read_bytes()).hexdigest()}}
                index = {'schemaVersion': asset_provenance.SCHEMA, 'diagrams': {self.scene['key']: diagram}}
                index_path.write_text(json.dumps(index), encoding='utf-8')
                asset_provenance.check_registered_illustrations(self.root, self.lesson)
                diagram['renderer']['sha256'] = 'a' * 64
                index_path.write_text(json.dumps(index), encoding='utf-8')
                with self.assertRaisesRegex(ValueError, 'diagram renderer SHA-256 changed'):
                    asset_provenance.check_registered_illustrations(self.root, self.lesson)
        self.orchard("{icons:{fruit:'__IMG:lawn-outline__'}}")
        with self.assertRaisesRegex(ValueError, 'orchardCatch.art.icons.fruit'):
            asset_provenance.check_registered_illustrations(self.root, self.lesson)

    def test_legacy_full_frame_resizing_preserves_original_registered_pixels(self):
        master = self.root / 'master.png'
        original = Image.new('RGB', (48, 28), (20, 60, 90))
        original.paste((200, 40, 80), (8, 2, 25, 24))
        original.save(master)
        registered = self.root / self.lesson['images']['picture']['file']
        original.resize((23, 14), Image.Resampling.LANCZOS).save(registered)
        def pin(path):
            return {'path': path.name, 'sha256': sha256(path.read_bytes()).hexdigest()}
        source = self.root / 'asset-catalog.json'
        source.write_text(json.dumps({'assets': {'cover': {'kind': 'codex-builtin-imagegen',
            'sourceSha256': pin(master)['sha256'], 'sha256': pin(registered)['sha256'],
            'prompt': 'original retained prompt',
            'derivative': {'method': 'Pillow LANCZOS 全画幅常规缩放', 'mode': 'RGB'}}}}), encoding='utf-8')
        receipt = self.root / 'old-assets.json'
        receipt.write_text(json.dumps({'reused': {'cover.png': {'kind': 'codex-builtin-imagegen',
            'source': {'path': 'assets/cover.png', 'sha256': pin(registered)['sha256']},
            'sourceCatalog': pin(source), 'originalImageGenOutputSha256': pin(master)['sha256'],
            'originalPrompt': 'original retained prompt'}}}), encoding='utf-8')
        claim = {'receipt': pin(receipt), 'promptPlan': pin(source), 'master': pin(master), 'renderer': pin(source),
                 'originId': 'cover.png', 'outputSha256': pin(registered)['sha256'],
                 'mode': 'RGB', 'crop': None, 'resize': 'lanczos'}
        index_path = self.root / asset_provenance.FILENAME
        def write_claim(value):
            index_path.write_text(json.dumps({'schemaVersion': asset_provenance.SCHEMA,
                                             'derivatives': {'picture': value}}), encoding='utf-8')
        write_claim(claim)
        asset_provenance.check_registered_illustrations(self.root, self.lesson)
        for alteration in ({'crop': [1, 2, 48, 28]}, {'resize': 'fit-lanczos'}, {'mode': 'RGBA'},
                           {'master': {**pin(master), 'sha256': 'c' * 64}},
                           {'promptPlan': {**pin(source), 'sha256': 'd' * 64}}):
            with self.subTest(alteration=alteration), self.assertRaises(ValueError):
                write_claim({**claim, **alteration})
                asset_provenance.check_registered_illustrations(self.root, self.lesson)
        write_claim(claim)
        original.resize((23, 14), Image.Resampling.NEAREST).save(registered)
        with self.assertRaisesRegex(ValueError, 'registered derivative SHA-256'):
            asset_provenance.check_registered_illustrations(self.root, self.lesson)

    def test_fruit_cannot_use_programmatic_art_or_a_missing_dynamic_fallback(self):
        receipt = self.root / 'diagram.json'
        receipt.write_text(json.dumps({'source': 'programmatic', 'role': 'exact-diagram'}), encoding='utf-8')
        self.pin('picture', receipt)
        self.orchard("{icons:{fruit:'__IMG:picture__'}}")
        with self.assertRaisesRegex(ValueError, 'orchardCatch.art.icons.fruit.*built-in ImageGen'):
            asset_provenance.check_registered_illustrations(self.root, self.lesson)
        for art in ('{}', '{icons:{}}', '{icons:{fruit:compute()}}',
                    "{icons:{...dynamic,fruit:'__IMG:picture__'}}"):
            with self.subTest(art=art), self.assertRaisesRegex(ValueError, 'fruit'):
                self.orchard(art)
                asset_provenance.check_registered_illustrations(self.root, self.lesson)
        self.orchard("{icons:{fruit:'__IMG:picture__'}}")
        self.page.write_text(self.page.read_text() + "\nconfig.art.icons.fruit = anotherImage;",
                             encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'not statically bound'):
            asset_provenance.check_registered_illustrations(self.root, self.lesson)

    def test_atlas_fruit_checks_output_master_prompt_and_crop(self):
        directory = self.root / 'art-source'
        directory.mkdir()
        master = directory / 'original.png'
        image = Image.new('RGB', (450, 300))
        for row in range(2):
            for col in range(3):
                image.paste((40 + row * 50, 40 + col * 50, 80), (col*150, row*150, col*150+150, row*150+150))
        image.save(master)
        plan = {'atlasId': 'fixture', 'rows': 2, 'columns': 3, 'background': 'cream',
                'assets': [{'assetKey': f'fruit-{i}', 'description': 'fixture only', 'usedBy': ['test']}
                           for i in range(6)]}
        receipt = image_atlas.split_atlas(plan, self.root, master, b'fixture prompt', max_edge=128)
        self.lesson['images']['fruit-0'] = {'file': 'assets/fruit-0.png'}
        self.pin('fruit-0', receipt)
        self.orchard("{backdrop:'__IMG:picture__',icons:{fruit:'__IMG:fruit-0__'}}")
        self.page.write_text(self.page.read_text() + "\nconst cover = config.art.backdrop;\n"
                             "const fruit = config.art.icons.fruit;", encoding='utf-8')
        asset_provenance.check_registered_illustrations(self.root, self.lesson)

        original = receipt.read_bytes()
        for field, changed in [('sha256', 'a' * 64), ('generatedSourceSha256', 'b' * 64),
                               ('prompt', 'other prompt'), ('sourceCrop', [150, 0, 300, 150])]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                proof = json.loads(original)
                proof['assets'][0][field] = changed
                receipt.write_text(json.dumps(proof), encoding='utf-8')
                self.pin('fruit-0', receipt)
                asset_provenance.check_registered_illustrations(self.root, self.lesson)

    def test_antigravity_image_generator_origin_and_atlas_pass_provenance(self):
        file = self.root / self.lesson['images']['picture']['file']
        origin_receipt = self.root / 'asset-origin.json'
        origin_receipt.write_text(json.dumps({'schemaVersion': 'mira.courseware.asset-origin.v1',
            'originals': {'picture': {'file': file.relative_to(self.root).as_posix(),
                'sha256': sha256(file.read_bytes()).hexdigest(),
                'generator': image_atlas.ANTIGRAVITY_SOURCE,
                'prompt': 'antigravity fixture master image'}}}), encoding='utf-8')
        self.pin('picture', origin_receipt)
        asset_provenance.check_registered_illustrations(self.root, self.lesson)

        directory = self.root / 'art-source'
        directory.mkdir()
        master = directory / 'ag-original.png'
        image = Image.new('RGB', (450, 300), '#f6eedc')
        image.save(master)
        plan = {'atlasId': 'ag-fixture', 'rows': 2, 'columns': 3, 'background': 'cream',
                'assets': [{'assetKey': f'ag-fruit-{i}', 'description': 'fixture only', 'usedBy': ['test']}
                           for i in range(6)]}
        receipt = image_atlas.split_atlas(plan, self.root, master, b'ag prompt', max_edge=128,
                                          source_generator=image_atlas.ANTIGRAVITY_SOURCE)
        self.lesson['images']['ag-fruit-0'] = {'file': 'assets/ag-fruit-0.png'}
        self.pin('ag-fruit-0', receipt)
        self.orchard("{backdrop:'__IMG:picture__',icons:{fruit:'__IMG:ag-fruit-0__'}}")
        asset_provenance.check_registered_illustrations(self.root, self.lesson)
