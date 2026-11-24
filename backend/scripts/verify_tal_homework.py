#!/usr/bin/env python3
"""One private TAL grading smoke call; dry-run by default, never resubmit a run.

The caller supplies an HTTPS image URL. This tool never uploads local images,
loads application configuration, connects to a database, or changes providers.
Keep the output directory: its journal prevents replay of an uncertain paid call.
"""
from __future__ import annotations

import argparse
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.verify_tencent_homework import private_write

from integrations.ai.tal_homework_stream import Events
from integrations.ai.tal_homework_provider import HOST, MAX_BYTES, encoded, https_stream, signed_request, signature

SCHEMA = "mira.tal-homework-smoke.v2"
LEGACY_SCHEMA = "mira.tal-homework-smoke.v1"


def credentials(path=None):
    if path:
        file = Path(path)
        if not file.is_absolute() or file.is_symlink() or file.stat().st_mode & 0o077 or file.stat().st_size > 65536:
            raise ValueError("invalid credential file")
        value = json.loads(file.read_bytes())
        pair = value["access_key_id"], value["access_key_secret"]
    else:
        pair = os.environ.get("TAL_ACCESS_KEY_ID"), os.environ.get("TAL_ACCESS_KEY_SECRET")
    if any(not isinstance(item, str) or not item.strip() or len(item) > 1024 or any(ord(c) < 32 for c in item) for item in pair):
        raise ValueError("invalid credentials")
    return pair


def image_binding(url, path):
    if url:
        parts = urlsplit(url)
        if parts.scheme != "https" or not parts.hostname or parts.username or parts.password or parts.fragment:
            raise ValueError("HTTPS image URL required")
    return {"imageUrlSha256": hashlib.sha256(url.encode()).hexdigest() if url else None,
            "localImageSha256": hashlib.sha256(Path(path).read_bytes()).hexdigest() if path else None}


def execute(folder, state, url, pair, *, account, device, timeout, transport):
    started = time.monotonic()
    path, headers, body = signed_request([url], pair, account, device, "mira-smoke")
    events, total, source, response_hash = Events(), 0, None, hashlib.sha256()
    state.update(status="dispatching", submitCount=1, responseComplete=False,
                 requestSha256=hashlib.sha256(body).hexdigest())
    private_write(folder / "state.json", encoded(state))  # Durable intent before network access.
    try:
        descriptor = os.open(folder / "response.sse", os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(descriptor, "wb") as receipt:
            directory = os.open(folder, os.O_RDONLY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
            source = transport(path, headers, body, timeout)
            for status, chunk in source:
                if state.get("httpStatus") != status:
                    state["httpStatus"] = status
                    private_write(folder / "state.json", encoded(state))
                bounded = chunk[:MAX_BYTES - total]
                receipt.write(bounded)
                receipt.flush()
                os.fsync(receipt.fileno())
                total += len(bounded)
                response_hash.update(bounded)
                if len(bounded) != len(chunk):
                    raise ValueError("response limit")
                if status != 200:
                    continue  # Preserve non-SSE rejection bodies before classifying.
                events.feed(chunk)
                if events.ended:
                    break
        state["responseComplete"] = state.get("httpStatus") != 200 or events.ended
        state["status"] = ("http_rejected" if state.get("httpStatus") not in (None, 200)
                           else events.status)
    except (Exception, KeyboardInterrupt):
        state["status"] = "http_rejected" if state.get("httpStatus") not in (None, 200) else "submission_unknown"
    finally:
        if source is not None and hasattr(source, "close"):
            source.close()
        state.update(eventCount=events.count, responseBytes=total, responseSha256=response_hash.hexdigest(),
                     elapsedSeconds=round(time.monotonic() - started, 3), summary=events.summary())
        private_write(folder / "state.json", encoded(state))
    return state


def main(argv=None, *, transport=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--image-url")
    parser.add_argument("--image-path", help="Optional local image hash only; never uploaded")
    parser.add_argument("--credentials-file", help="Absolute private JSON file; otherwise use TAL_ACCESS_KEY_ID/SECRET")
    parser.add_argument("--account-id", default="mira-smoke")
    parser.add_argument("--device-id", default="mira-smoke")
    parser.add_argument("--timeout-seconds", type=int, default=90)
    parser.add_argument("--execute", action="store_true")
    args = parser.parse_args(argv)
    lock = None
    try:
        folder = Path(args.output_dir)
        if not folder.is_absolute() or folder.is_symlink() or not 1 <= args.timeout_seconds <= 120:
            raise ValueError("invalid local arguments")
        if any(not re.fullmatch(r"[A-Za-z0-9_-]{1,32}", item) for item in (args.account_id, args.device_id)):
            raise ValueError("invalid business identity")
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        folder.chmod(0o700)
        lock = os.open(folder / "run.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state_path = folder / "state.json"
        if state_path.is_symlink():
            raise ValueError("invalid state path")
        state = json.loads(state_path.read_bytes()) if state_path.exists() else {"schema": SCHEMA, "status": "prepared", "submitCount": 0}
        if state.get("schema") not in (SCHEMA, LEGACY_SCHEMA) or state.get("status") != "prepared" or type(state.get("submitCount")) is not int or state["submitCount"] != 0:
            print(encoded({"status": "replay_blocked"}).decode())
            return 2
        binding = image_binding(args.image_url, args.image_path)
        if any(state.get(key) is not None and value is not None and state[key] != value for key, value in binding.items()):
            raise ValueError("prepared source changed")
        state["schema"] = SCHEMA
        state.update({key: value for key, value in binding.items() if value is not None or key not in state})
        private_write(state_path, encoded(state))
        if args.execute:
            if not args.image_url:
                raise ValueError("image URL required")
            state = execute(folder, state, args.image_url, credentials(args.credentials_file), account=args.account_id,
                            device=args.device_id, timeout=args.timeout_seconds, transport=transport or https_stream)
        print(encoded({key: state[key] for key in ("status", "submitCount", "eventCount", "summary") if key in state}).decode())
        return 0 if not args.execute or state["status"] == "completed" else 2
    except (Exception, KeyboardInterrupt):
        print(encoded({"status": "local_preflight_failed"}).decode())
        return 2
    finally:
        if lock is not None:
            os.close(lock)


if __name__ == "__main__":
    raise SystemExit(main())
