from pathlib import Path
import os
import tempfile
import unittest

from courseware.tools.next_static_assets import extract_next_static_urls, resolve_next_static_asset


class NextStaticAssetsTests(unittest.TestCase):
    origin = 'http://127.0.0.1:3100'
    document = origin + '/classroom/lesson?mira=1&textbook=1'

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=os.environ['MIRA_TASK_TMPDIR'])
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.build = self.root / '.next'
        self.static = self.build / 'static'
        self.static.mkdir(parents=True)

    def asset(self, relative):
        path = self.static / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b'actual fixture bytes')
        return path

    def test_actual_encoded_route_brackets_and_nested_route_groups_map_to_real_files(self):
        expected = self.asset('chunks/app/(student)/classroom/[id]/page-a.js')
        url = self.origin + '/_next/static/chunks/app/(student)/classroom/%5Bid%5D/page-a.js?dpl=123#chunk'
        self.assertEqual(resolve_next_static_asset(url, self.document, self.build), expected)
        self.assertEqual(extract_next_static_urls('<script src="' + url + '"></script>', self.document), (url,))

    def test_html_parser_finds_relative_absolute_unquoted_and_entity_attributes(self):
        html = '''<!-- <script src="https://evil.test/ignored.js"></script> -->
            <script>const text = "src='/not-an-asset.js'";</script>
            <SCRIPT defer SRC="./_next/static/chunks/player.js?q=1&amp;v=2#tail"></SCRIPT>
            <link rel=stylesheet href=/_next/static/css/main.css>
            <link rel="preload" as="script" href="http://127.0.0.1:3100/_next/static/chunks/polyfill.js" />
            <script src="/_next/static/chunks/player.js?q=1&amp;v=2#tail"></script>
            <link rel=icon href=/favicon.ico><link rel=preload as=font href=/fonts/font.woff2>'''
        urls = extract_next_static_urls(html, self.origin + '/entry')
        self.assertEqual(urls, (self.origin+'/_next/static/chunks/player.js?q=1&v=2#tail',
            self.origin+'/_next/static/css/main.css', self.origin+'/_next/static/chunks/polyfill.js'))
        for relative in ('chunks/player.js', 'css/main.css', 'chunks/polyfill.js'):
            self.asset(relative)
        for url in urls:
            self.assertTrue(resolve_next_static_asset(url, self.document, self.build).is_file())

    def test_query_and_fragment_are_only_removed_from_disk_mapping(self):
        path = self.asset('chunks/a?literal#name.js')
        url = '/_next/static/chunks/a%3Fliteral%23name.js?query=/other#fragment'
        self.assertEqual(resolve_next_static_asset(url, self.document, self.build), path)
        self.assertEqual(extract_next_static_urls('<script src="'+url+'"></script>', self.document),
                         (self.origin+url,))

    def test_cross_origin_credentials_and_non_http_urls_are_rejected(self):
        for value in ('https://127.0.0.1:3100/_next/static/a.js',
                      '//evil.test/_next/static/a.js', 'http://127.0.0.1:3101/_next/static/a.js',
                      'http://user:pass@127.0.0.1:3100/_next/static/a.js',
                      'data:text/javascript,alert(1)', 'javascript:alert(1)',
                      'http://127.0.0.1:99999/_next/static/a.js'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                extract_next_static_urls('<script src="'+value+'"></script>', self.document)

    def test_decode_once_rejects_traversal_separators_nul_bad_escapes_and_control_characters(self):
        self.asset('chunks/[id]/page.js')
        for tail in ('../secret.js', 'chunks/../../secret.js', '%2e%2e/secret.js',
                     'chunks/%2E/page.js', 'chunks/%2fsecret.js', 'chunks/%5csecret.js',
                     'chunks/%00.js', 'chunks/%0a.js', 'chunks/%GG.js', 'chunks/%.js',
                     'chunks/%ff.js', 'chunks/%255Bid%255D/page.js', 'chunks/%252e%252e/a.js',
                     'chunks//a.js', 'chunks\\a.js'):
            with self.subTest(tail=tail), self.assertRaises(ValueError):
                resolve_next_static_asset('/_next/static/'+tail, self.document, self.build)

    def test_relative_urls_follow_urljoin_and_default_ports_have_browser_origin_semantics(self):
        path = self.asset('chunks/a.js')
        self.assertEqual(resolve_next_static_asset('static/chunks/a.js', self.origin+'/_next/index', self.build), path)
        self.assertEqual(extract_next_static_urls('<script src="http://example.test:80/_next/static/a.js"></script>',
            'http://example.test/entry'), ('http://example.test:80/_next/static/a.js',))
        with self.assertRaises(ValueError):
            extract_next_static_urls('<script src="http://example.test:0/_next/static/a.js"></script>',
                                     'http://example.test/entry')

    def test_symlink_file_directory_and_static_root_cannot_escape_build(self):
        outside = self.root / 'outside';outside.mkdir();(outside / 'a.js').write_bytes(b'outside')
        (self.static / 'file.js').symlink_to(outside / 'a.js')
        (self.static / 'escape').symlink_to(outside, target_is_directory=True)
        for value in ('file.js', 'escape/a.js'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                resolve_next_static_asset('/_next/static/'+value, self.document, self.build)
        other = self.root / 'other-build';other.mkdir();(other / 'static').symlink_to(outside, target_is_directory=True)
        with self.assertRaises(ValueError):
            resolve_next_static_asset('/_next/static/a.js', self.document, other)

    def test_internal_symlink_is_safe_but_missing_files_non_assets_and_ambiguous_html_fail(self):
        target = self.asset('chunks/a.js');(self.static / 'alias.js').symlink_to(target)
        self.assertEqual(resolve_next_static_asset('/_next/static/alias.js', self.document, self.build), target)
        with self.assertRaises(FileNotFoundError):
            resolve_next_static_asset('/_next/static/missing.js', self.document, self.build)
        for value in ('/assets/a.js', '/_next/static/a.png', '/_next/static/'):
            with self.assertRaises(ValueError):resolve_next_static_asset(value, self.document, self.build)
        for html in ('<script src="a.js" src="b.js"></script>', '<script src=""></script>',
                     '<base href="/other/"><script src="/_next/static/a.js"></script>'):
            with self.assertRaises(ValueError):extract_next_static_urls(html, self.document)


if __name__ == '__main__':
    unittest.main()
