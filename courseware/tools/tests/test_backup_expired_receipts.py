import base64
import json
import unittest

from tools.courseware_backup import BackupError, _verify_remote_media_receipt


class ExpiredReceiptBackupTests(unittest.TestCase):
    now = 1_800_000_000

    def url(self, expires, host="result.oss-accelerate.aliyuncs.com"):
        return (f"https://{host}/audio.wav?OSSAccessKeyId=test-id"
                f"&Expires={expires}&Signature=test-signature")

    def receipt(self, urls):
        body = json.dumps({"output": {"audio": urls}}).encode()
        return json.dumps({"bodyBase64": base64.b64encode(body).decode()}).encode()

    def test_preserves_complete_expired_receipt_bytes(self):
        raw = self.receipt([self.url(self.now - 3600)])
        original = bytes(raw)
        _verify_remote_media_receipt(raw, now=self.now)
        self.assertEqual(raw, original)

    def test_live_or_uncertain_urls_still_block_export(self):
        urls = [self.url(self.now + 3600), self.url(self.now - 60),
                self.url("unknown"), self.url(self.now - 3600) + "&Expires=1",
                self.url(self.now - 3600).replace("Expires=", "Unknown="),
                self.url(self.now - 3600, "aliyuncs.com.attacker.example"),
                self.url(self.now - 3600).replace("https:", "http:"),
                "https://bucket.example/file?X-Amz-Credential=id&X-Amz-Signature=sig&Expires=1"]
        for url in urls:
            with self.subTest(url=url), self.assertRaisesRegex(BackupError, "signed_provider_url"):
                _verify_remote_media_receipt(self.receipt([url]), now=self.now)

    def test_one_expired_url_does_not_hide_another_live_url(self):
        with self.assertRaisesRegex(BackupError, "signed_provider_url"):
            _verify_remote_media_receipt(self.receipt([
                self.url(self.now - 3600), self.url(self.now + 3600)]), now=self.now)

    def test_escaped_live_json_url_is_rejected(self):
        raw = json.dumps({"url": self.url(self.now + 3600)}).replace("/", "\\/").encode()
        with self.assertRaisesRegex(BackupError, "signed_provider_url"):
            _verify_remote_media_receipt(raw, now=self.now)

    def test_unknown_fragment_cannot_borrow_an_expired_urls_timestamp(self):
        with self.assertRaisesRegex(BackupError, "signed_provider_url"):
            _verify_remote_media_receipt(self.receipt([
                self.url(self.now - 3600), "OSSAccessKeyId=other&Signature=other"]), now=self.now)


if __name__ == "__main__":
    unittest.main()
