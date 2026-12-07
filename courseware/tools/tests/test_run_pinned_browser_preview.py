import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

from courseware.tools import run_pinned_browser_preview as preview


class PinnedBrowserPreviewTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.workspace = self.root / 'scratch'
        self.workspace.mkdir()
        (self.root / 'output/courseware-production').mkdir(parents=True)
        self.input = self.root / 'output/courseware-lessons/unit/release'
        self.input.mkdir(parents=True)
        plan = self.input.parent / 'dry-run.json'
        plan.write_text(json.dumps({'classroomId': 'tbpub_' + 'a' * 24}))
        tools = self.root / 'courseware/tools'
        tools.mkdir(parents=True)
        pins = {}
        for path in (tools / 'prepublish_gateway_preview.py', tools / 'prepublish_gateway_preview.mjs', plan):
            if not path.exists():
                path.write_bytes(b'original source')
            pins[path.relative_to(self.root).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
        self.plan = plan.relative_to(self.root).as_posix()
        self.manifest = {
            'schemaVersion': preview.SCHEMA, 'phase': 'formal',
            'argv': ['-m', 'courseware.tools.prepublish_gateway_preview', '--package',
                     self.input.relative_to(self.root).as_posix(), '--plan', self.plan, '--student-minimum'],
            'pins': pins, 'classroomId': 'tbpub_' + 'a' * 24, 'expectedBuild': 'live-runtime',
            'stdoutRelative': 'result.json',
        }
        self.relative = 'output/courseware-lessons/unit/browser.json'
        self.path = self.root / self.relative

    def freeze(self):
        data = json.dumps(self.manifest).encode()
        self.path.write_bytes(data)
        return hashlib.sha256(data).hexdigest()

    def run_preview(self, digest, *, exit_code=0, builds=None):
        def execute(argv, **options):
            self.assertEqual(argv[2:], self.manifest['argv'])
            self.assertEqual(options['stdin'], subprocess.DEVNULL)
            self.assertTrue(self.receipt(digest, 'intent').exists())
            options['stdout'].write(b'\x00original stdout\n')
            return subprocess.CompletedProcess(argv, exit_code)

        with patch.object(preview, 'native_build', side_effect=builds, return_value='live-runtime') as native, \
                patch.object(preview.shutil, 'disk_usage', return_value=Mock(free=preview.MIN_FREE_BYTES)), \
                patch.object(preview.subprocess, 'run', side_effect=execute) as runner, \
                patch('builtins.print'):
            status = preview.run(self.root, self.workspace, self.relative, digest)
            self.assertEqual(native.call_count, 2)
            self.assertEqual(runner.call_count, 1)
            return status

    def test_real_isolated_child_import_does_not_write_bytecode(self):
        module = self.root / 'courseware/tools/prepublish_gateway_preview.py'
        sibling = module.with_name('local_bytecode_fixture.py')
        for directory in (module.parent.parent, module.parent):
            (directory / '__init__.py').touch()
        sibling.write_text('value = 42\n')
        module.write_text(
            'import sys\n'
            'from .local_bytecode_fixture import value\n'
            'print(sys.dont_write_bytecode, sys.flags.ignore_environment, value)\n'
        )
        for path in (module, sibling):
            self.manifest['pins'][path.relative_to(self.root).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
        digest = self.freeze()
        with patch.object(preview, 'native_build', return_value='live-runtime'), \
                patch.object(preview.shutil, 'disk_usage', return_value=Mock(free=preview.MIN_FREE_BYTES)), \
                patch('builtins.print'):
            self.assertEqual(preview.run(self.root, self.workspace, self.relative, digest), 0)
        self.assertEqual((self.workspace / 'result.json').read_bytes(), b'True 1 42\n')
        self.assertTrue(self.receipt(digest, 'result').is_file())
        self.assertEqual(list((self.root / 'courseware').rglob('*.pyc')), [])

    def receipt(self, digest, kind):
        return self.root / 'output/courseware-production/browser-preview-runs' / f'{digest}.{kind}.json'

    def select_prevoice_quiz(self):
        source = self.root / 'courseware/lessons/unit'
        source.mkdir(parents=True)
        self.manifest.update(phase='prevoice', argv=[
            '-m', 'courseware.tools.prevoice_native_preview',
            '--source', source.relative_to(self.root).as_posix(),
            '--work', self.input.relative_to(self.root).as_posix(),
            '--draft-sha256', 'd' * 64, '--notes-sha256', 'e' * 64,
            '--scene', 'scene-picture-check', '--quiz', 'scene-picture-check=parts-to-whole',
        ])
        for extension in ('py', 'mjs'):
            relative = f'courseware/tools/prevoice_native_preview.{extension}'
            (self.root / relative).write_bytes(b'original prevoice source')
            self.manifest['pins'][relative] = hashlib.sha256(b'original prevoice source').hexdigest()

    def test_prevoice_quiz_uses_original_argv_and_single_use_build_checks(self):
        self.select_prevoice_quiz()
        digest = self.freeze()
        self.assertEqual(self.run_preview(digest, builds=['live-runtime', 'changed']), 0)
        result = json.loads(self.receipt(digest, 'result').read_bytes())
        self.assertFalse(result['runtimeVerified'])
        self.assertEqual(result['runtimeBuildAfter'], 'changed')
        self.assertEqual(result['childExit'], 0)
        (self.workspace / 'result.json').unlink()
        with self.assertRaisesRegex(ValueError, 'already claimed'):
            self.run_preview(digest)

    def test_prevoice_quiz_rejects_invalid_scope_before_claim_or_runtime_probe(self):
        self.select_prevoice_quiz()
        valid = self.manifest['argv']
        for argv in [
            valid[:-1], valid[:-1] + ['wrong=first'],
            valid[:-1] + ['scene-picture-check='],
            valid[:-1] + ['scene-picture-check=first=second'],
            valid + ['--quiz', 'scene-picture-check=other'],
            valid + ['--scene', 'another-scene'],
            valid + ['--native-widget'], valid + ['--teacher-before-input'],
            valid + ['--device-scale-factor', '2'],
            valid + ['--target', 'scene-picture-check=illustration'],
            valid + ['--interaction-plan', self.plan],
        ]:
            with self.subTest(argv=argv), patch.object(preview, 'native_build') as native, \
                    patch.object(preview.subprocess, 'run') as execute:
                self.manifest['argv'] = argv
                digest = self.freeze()
                with self.assertRaisesRegex(ValueError, 'Missing value|Silent quiz'):
                    preview.run(self.root, self.workspace, self.relative, digest)
                self.assertFalse(self.receipt(digest, 'intent').exists())
                native.assert_not_called()
                execute.assert_not_called()

    def test_formal_quiz_stays_a_valueless_switch(self):
        self.manifest['argv'].append('--quiz')
        self.assertEqual(preview.read_manifest(self.root, self.relative, self.freeze())[1],
                         self.manifest['argv'])
        self.manifest['argv'].append('scene-picture-check=parts-to-whole')
        with self.assertRaisesRegex(ValueError, 'Unsupported stock preview argument'):
            preview.read_manifest(self.root, self.relative, self.freeze())

    def test_nonzero_exit_and_stdout_are_original_duplicate_never_executes(self):
        digest = self.freeze()
        self.assertEqual(self.run_preview(digest, exit_code=7), 7)
        stdout = self.workspace / 'result.json'
        self.assertEqual(stdout.read_bytes(), b'\x00original stdout\n')
        result = json.loads(self.receipt(digest, 'result').read_bytes())
        self.assertEqual(result['childExit'], 7)
        self.assertEqual(result['stdoutSha256'], hashlib.sha256(stdout.read_bytes()).hexdigest())
        stdout.unlink()
        with self.assertRaisesRegex(ValueError, 'already claimed'):
            self.run_preview(digest)

    def test_build_drift_cannot_certify_result_and_child_exit_is_preserved(self):
        digest = self.freeze()
        self.assertEqual(self.run_preview(digest, builds=['live-runtime', 'changed']), 0)
        result = json.loads(self.receipt(digest, 'result').read_bytes())
        self.assertFalse(result['runtimeVerified'])
        self.assertEqual(result['childExit'], 0)

    def test_crash_leaves_intent_and_cannot_be_rerun(self):
        digest = self.freeze()
        with patch.object(preview, 'native_build', return_value='live-runtime'), \
                patch.object(preview.shutil, 'disk_usage', return_value=Mock(free=preview.MIN_FREE_BYTES)), \
                patch.object(preview.subprocess, 'run', side_effect=OSError('spawn interrupted')) as execute:
            with self.assertRaisesRegex(OSError, 'spawn interrupted'):
                preview.run(self.root, self.workspace, self.relative, digest)
            self.assertTrue(self.receipt(digest, 'intent').exists())
            self.assertFalse(self.receipt(digest, 'result').exists())
            (self.workspace / 'result.json').unlink()
            with self.assertRaisesRegex(ValueError, 'already claimed'):
                preview.run(self.root, self.workspace, self.relative, digest)
            execute.assert_called_once()

    def test_low_space_on_either_volume_is_a_hold_before_claim_or_spawn(self):
        digest = self.freeze()
        for failing in (self.root, self.workspace):
            with patch.object(preview.shutil, 'disk_usage',
                              side_effect=lambda path: Mock(free=preview.MIN_FREE_BYTES - int(path == failing))), \
                    patch.object(preview, 'native_build') as native:
                with self.assertRaisesRegex(ValueError, 'less than 5 GiB'):
                    preview.run(self.root, self.workspace, self.relative, digest)
                native.assert_not_called()
        self.assertFalse(self.receipt(digest, 'intent').exists())

    def test_manifest_source_and_stock_argv_must_match(self):
        digest = self.freeze()
        with self.assertRaisesRegex(ValueError, 'manifest SHA-256 changed'):
            preview.read_manifest(self.root, self.relative, '0' * 64)
        plan = self.root / self.plan
        plan.write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'input SHA-256 changed'):
            preview.read_manifest(self.root, self.relative, digest)
        self.manifest['argv'] = ['-c', 'anything']
        with self.assertRaisesRegex(ValueError, 'stock module'):
            preview.read_manifest(self.root, self.relative, self.freeze())

    def test_abbreviated_port_and_symlink_are_disallowed(self):
        self.manifest['argv'] += ['--runtime-p', '3116']
        with self.assertRaisesRegex(ValueError, 'Unsupported stock preview argument'):
            preview.read_manifest(self.root, self.relative, self.freeze())
        self.manifest['argv'] = self.manifest['argv'][:-2]
        plan = self.root / self.plan
        plan.unlink()
        plan.symlink_to(self.path)
        with self.assertRaisesRegex(ValueError, 'Linked repository path'):
            preview.read_manifest(self.root, self.relative, self.freeze())

    def test_existing_stdout_is_not_overwritten_and_wrong_native_build_is_not_claimed(self):
        digest = self.freeze()
        existing = self.workspace / 'result.json'
        existing.write_bytes(b'prior original')
        with patch.object(preview.shutil, 'disk_usage', return_value=Mock(free=preview.MIN_FREE_BYTES)), \
                patch.object(preview, 'native_build', return_value='wrong-runtime'), \
                patch.object(preview.subprocess, 'run') as execute:
            with self.assertRaisesRegex(ValueError, 'Live Native build differs'):
                preview.run(self.root, self.workspace, self.relative, digest)
            execute.assert_not_called()
        with patch.object(preview.shutil, 'disk_usage', return_value=Mock(free=preview.MIN_FREE_BYTES)), \
                patch.object(preview, 'native_build', return_value='live-runtime'):
            with self.assertRaisesRegex(ValueError, 'stdout already exists'):
                preview.run(self.root, self.workspace, self.relative, digest)
        self.assertEqual(existing.read_bytes(), b'prior original')
        self.assertFalse(self.receipt(digest, 'intent').exists())

    def test_loopback_probe_uses_actual_response_build_not_a_manifest_value(self):
        response = Mock(status=200)
        response.read.return_value = b'<script>self.__next_f.push("{\\"b\\":\\"actual-build\\"}")</script>'
        with patch.object(preview, 'HTTPConnection') as http:
            http.return_value.getresponse.return_value = response
            self.assertEqual(preview.native_build(3116, self.manifest['classroomId']), 'actual-build')
            http.assert_called_once_with('127.0.0.1', 3116, timeout=15)
            http.return_value.request.assert_called_once_with(
                'GET', f"/classroom/{self.manifest['classroomId']}?mira=1&textbook=1",
                headers={'Accept-Encoding': 'identity'})
