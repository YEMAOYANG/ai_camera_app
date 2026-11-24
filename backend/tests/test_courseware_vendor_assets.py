import hashlib
import re
import unittest
from content.courseware_vendor_assets import without_registered_vendor_bodies


class RegisteredVendorTests(unittest.TestCase):
    def setUp(self):
        self.source = '/* pinned library https://example.org */const fallback="data:image/png;base64,AA";'
        self.sha = hashlib.sha256(self.source.encode()).hexdigest()
        self.registry = {'items': [{'id': 'test-runtime', 'sha256': self.sha, 'byteSize': len(self.source.encode())}]}
        self.open = '<script data-mira-vendor="test-runtime" data-sha256="' + self.sha + '">'

    def clean(self, text):
        return without_registered_vendor_bodies(text, registry=self.registry)

    def test_only_exact_registered_code_is_excluded(self):
        html = self.open + self.source + '</script><img src="https://outside.example/lesson.png">'
        result = self.clean(html)
        self.assertNotIn(self.source, result)
        self.assertIn('https://outside.example/lesson.png', result)
        self.assertRegex(result, r'https?://')
        self.assertEqual(self.clean('<script>' + self.source + '</script>'), '<script>' + self.source + '</script>')

    def test_changed_code_claimed_hash_external_src_and_duplicate_attributes_fail_closed(self):
        for html in [self.open + self.source + 'fetch("https://other.example")</script>',
                     self.open.replace(self.sha, '0' * 64) + self.source + '</script>',
                     self.open.replace('>', ' src="https://other.example/lib.js">') + self.source + '</script>',
                     self.open.replace('>', ' data-mira-vendor="test-runtime">') + self.source + '</script>']:
            with self.subTest(html=html), self.assertRaisesRegex(ValueError, 'vendor_script_invalid'):
                self.clean(html)


if __name__ == '__main__':
    unittest.main()
