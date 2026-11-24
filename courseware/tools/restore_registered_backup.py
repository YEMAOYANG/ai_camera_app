#!/usr/bin/env python3
"""Restore a receipt-bound file collection from either store without a database.

The manifest contains both immutable cloud locators, never credentials. Run with
the repository's Python environment and existing COURSE_STORAGE/COS_TARGET config.
Only a newly created destination is accepted; no originals or cloud objects change.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import replace
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from core.course_storage_config import CourseStorageConfig
from repositories.course_storage_repository import _file, _relative, storage_id_for
from services.course_file_store import CourseFileStore

SCHEMA = "mira.courseware.registered-backup.v1"


@contextmanager
def recovery_network(store_name):
    """An explicit source address affects only this standalone recovery process."""
    address = os.environ.get("MIRA_BACKUP_SOURCE_ADDRESS") if store_name == "cos" else None
    if not address:
        yield
        return
    ipaddress.IPv4Address(address)
    import requests
    from requests.adapters import HTTPAdapter
    previous = requests.Session

    class Adapter(HTTPAdapter):
        def init_poolmanager(self, *args, **kwargs):
            kwargs["source_address"] = (address, 0)
            return super().init_poolmanager(*args, **kwargs)

    class Session(previous):
        def __init__(self):
            super().__init__()
            self.mount("https://", Adapter())

    # The existing COS reader imports Session when opening each object. All
    # workers are joined before restoring it; no application server is changed.
    requests.Session = Session
    try:
        yield
    finally:
        requests.Session = previous


def validate_manifest(manifest, store_name, config):
    if store_name not in {"minio", "cos"} or manifest.get("schemaVersion") != SCHEMA:
        raise ValueError("Invalid recovery manifest")
    identity = {"endpoint": config.endpoint, "bucket": config.bucket, "region": config.region}
    if manifest.get("storage", {}).get(store_name) != identity or config.mode != "registry":
        raise ValueError("Recovery storage identity mismatch")
    files = manifest.get("files")
    if not isinstance(files, list) or not files or len(files) > 200_000:
        raise ValueError("Invalid recovery file collection")
    paths = set()
    result = []
    for record in files:
        relative = _relative(record.get("path"))
        if relative in paths:
            raise ValueError("Duplicate recovery destination")
        paths.add(relative)
        # A private virtual source lets the existing checked reader restore
        # authoring files too; it never consults a live database or local file.
        virtual = "output/registered-recovery/" + record["sha256"]
        entry = _file({"sourcePath": virtual, "sha256": record["sha256"],
            "byteSize": record["byteSize"], "mimeType": record["mimeType"],
            "locator": record["locators"][store_name]})
        if store_name == "cos" and not entry["locator"].get("versionId"):
            raise ValueError("COS recovery version missing")
        result.append((record, entry))
    return result


class _ManifestRepository:
    def __init__(self, entries, storage):
        self.entries = {entry["sourcePath"]: entry for entry in entries}
        self.storage = storage

    def resolve(self, path, *, storage_id, expected_sha=None):
        if storage_id != self.storage:
            raise ValueError("Recovery storage changed")
        entry = self.entries.get(path)
        return entry if entry and (expected_sha is None or entry["sha256"] == expected_sha) else None


def restore_collection(manifest, store_name, destination, config, *, reader_factory=CourseFileStore):
    entries = validate_manifest(manifest, store_name, config)
    destination = Path(destination).absolute()
    parent = destination.parent
    if parent.resolve() != parent or not parent.is_dir():
        raise ValueError("Recovery parent must be a real existing directory")
    size = sum(record["byteSize"] for record, _ in entries)
    if shutil.disk_usage(parent).free < size + 2 * 1024 ** 3:
        raise ValueError("Recovery needs a 2 GiB free-space reserve")
    destination.mkdir(mode=0o700)
    storage = storage_id_for(config.endpoint, config.bucket, config.region)
    reader = reader_factory(config=config, project_root=ROOT,
        repository=_ManifestRepository([entry for _, entry in entries], storage))

    def restore_one(pair):
        record, entry = pair
        raw = reader.read_bytes(ROOT / entry["sourcePath"], expected_sha256=entry["sha256"], expected_bytes=entry["byteSize"])
        if raw is None or len(raw) != record["byteSize"] or hashlib.sha256(raw).hexdigest() != record["sha256"]:
            raise ValueError("Recovery file integrity failed")
        target = destination / record["path"]
        target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with target.open("xb") as output:
            output.write(raw)
        if hashlib.sha256(target.read_bytes()).hexdigest() != record["sha256"]:
            raise ValueError("Restored file readback failed")
        return len(raw)

    with recovery_network(store_name), ThreadPoolExecutor(max_workers=4) as pool:
        restored_bytes = sum(pool.map(restore_one, entries))
    return {"ok": True, "store": store_name, "restoredFiles": len(entries), "restoredBytes": restored_bytes,
        "manifestSha256": hashlib.sha256(json.dumps(manifest, ensure_ascii=False, sort_keys=True,
            separators=(",", ":")).encode()).hexdigest()}


def configured_store(name):
    from core.config import AppConfig
    AppConfig.from_env()  # Existing private configuration; never printed.
    if name == "minio":
        return replace(CourseStorageConfig.from_env(), mode="registry")
    environment = {"COURSE_STORAGE_" + key.removeprefix("COS_TARGET_"): value
        for key, value in os.environ.items() if key.startswith("COS_TARGET_")}
    environment.update(COURSE_STORAGE_MODE="registry", COURSE_STORAGE_PROVIDER="tencent-cos",
        COURSE_STORAGE_ADDRESSING_STYLE="virtual")
    return CourseStorageConfig.from_env(environment)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--store", choices=("minio", "cos"), required=True)
    parser.add_argument("--destination", type=Path, required=True)
    args = parser.parse_args()
    result = restore_collection(json.loads(args.manifest.read_text()), args.store,
        args.destination, configured_store(args.store))
    print(json.dumps(result))


if __name__ == "__main__":
    main()
