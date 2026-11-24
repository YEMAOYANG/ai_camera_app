import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from courseware.tools.restore_registered_backup import SCHEMA, restore_collection, validate_manifest, recovery_network
from core.course_storage_config import CourseStorageConfig


class RegisteredRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.bytes = b"original recorded audio"
        self.sha = hashlib.sha256(self.bytes).hexdigest()
        self.config = CourseStorageConfig(mode="registry", endpoint="https://storage.invalid", bucket="study", region="local")
        self.manifest = {"schemaVersion": SCHEMA, "storage": {"minio": {"endpoint": self.config.endpoint,
            "bucket": self.config.bucket, "region": self.config.region}}, "files": [{
            "path": "output/course/audio.wav", "sha256": self.sha, "byteSize": len(self.bytes), "mimeType": "audio/wav",
            "locators": {"minio": {"kind": "object", "objectKey": "immutable/audio", "etag": '"' + 'a' * 32 + '"'}}}]}

    def reader(self, **kwargs):
        class Reader:
            def read_bytes(_self, path, **checks):
                entry = kwargs["repository"].entries[path.relative_to(kwargs["project_root"]).as_posix()]
                self.assertEqual(entry["sha256"], checks["expected_sha256"])
                return self.bytes
        return Reader()

    def test_restores_verified_bytes_without_database_and_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as temp:
            destination = Path(temp).resolve() / "restored"
            result = restore_collection(self.manifest, "minio", destination, self.config, reader_factory=self.reader)
            self.assertTrue(result["ok"])
            self.assertEqual((destination / "output/course/audio.wav").read_bytes(), self.bytes)
            with self.assertRaises(FileExistsError):
                restore_collection(self.manifest, "minio", destination, self.config, reader_factory=self.reader)

    def test_rejects_wrong_storage_unsafe_path_and_duplicates_before_writes(self):
        self.manifest["storage"]["minio"]["bucket"] = "different"
        with self.assertRaisesRegex(ValueError, "identity"):
            validate_manifest(self.manifest, "minio", self.config)
        self.manifest["storage"]["minio"]["bucket"] = "study"
        for value in ["../escape", "/absolute", "output/.env"]:
            self.manifest["files"][0]["path"] = value
            with self.assertRaises(ValueError):
                validate_manifest(self.manifest, "minio", self.config)
        self.manifest["files"][0]["path"] = "output/a"
        self.manifest["files"].append(self.manifest["files"][0].copy())
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            validate_manifest(self.manifest, "minio", self.config)

    def test_corrupt_remote_data_never_receives_success(self):
        self.bytes = b"damaged data"
        with tempfile.TemporaryDirectory() as temp:
            destination = Path(temp).resolve() / "restored"
            with self.assertRaisesRegex(ValueError, "integrity"):
                restore_collection(self.manifest, "minio", destination, self.config, reader_factory=self.reader)
            self.assertFalse((destination / "output/course/audio.wav").exists())

    def test_refuses_missing_cos_version_and_low_space(self):
        self.manifest["storage"]["cos"] = self.manifest["storage"]["minio"]
        self.manifest["files"][0]["locators"]["cos"] = self.manifest["files"][0]["locators"]["minio"]
        with self.assertRaisesRegex(ValueError, "version"):
            validate_manifest(self.manifest, "cos", self.config)
        with tempfile.TemporaryDirectory() as temp, patch("courseware.tools.restore_registered_backup.shutil.disk_usage") as usage:
            usage.return_value.free = 0
            destination = Path(temp).resolve() / "restored"
            with self.assertRaisesRegex(ValueError, "reserve"):
                restore_collection(self.manifest, "minio", destination, self.config, reader_factory=self.reader)
            self.assertFalse(destination.exists())

    def test_network_binding_is_explicit_scoped_and_restored_after_failure(self):
        import requests
        original = requests.Session
        with patch.dict("os.environ", {"MIRA_BACKUP_SOURCE_ADDRESS": "192.0.2.10"}):
            with recovery_network("minio"):
                self.assertIs(requests.Session, original)
            with self.assertRaisesRegex(ValueError, "test failure"):
                with recovery_network("cos"):
                    with requests.Session() as session:
                        options = session.adapters["https://"].poolmanager.connection_pool_kw
                        self.assertEqual(options["source_address"], ("192.0.2.10", 0))
                    raise ValueError("test failure")
            self.assertIs(requests.Session, original)


if __name__ == "__main__":
    unittest.main()
