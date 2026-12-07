#!/usr/bin/env python3
"""Manage Mira's two-layer OpenMAIC customization architecture.

Layer 1 (`openmaic-runtime/overlay/`):
  Mira-owned files that do not exist in upstream OpenMAIC. Edited directly as
  normal source files with zero merge-conflict surface across upstream upgrades.

Layer 2 (`openmaic-runtime/patches/0001..0006-*.patch`):
  Six deterministic, domain-grouped thin patches against tracked upstream files.

Both layers are cryptographically locked in `openmaic-runtime/upstream.lock.json`
and verified by `bootstrap-upstream.sh` on every checkout.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys


RUNTIME_ROOT = Path(__file__).resolve().parents[1]
OVERLAY_DIR = RUNTIME_ROOT / "overlay"
PATCHES_DIR = RUNTIME_ROOT / "patches"
LOCK_FILE = RUNTIME_ROOT / "upstream.lock.json"
OVERLAY_STATE_REL = Path(".git") / "mira-overlay-state.json"

DOMAIN_PATCHES = (
    ("0001-mira-auth-media-health.patch", "auth-media-health"),
    ("0002-mira-student-player-chrome.patch", "student-player-chrome"),
    ("0003-mira-generation-agent-providers.patch", "generation-agent-providers"),
    ("0004-mira-storage-persistence.patch", "storage-persistence"),
    ("0005-mira-build-config-lockfile.patch", "build-config-lockfile"),
    ("0006-mira-upstream-test-adjustments.patch", "upstream-test-adjustments"),
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def is_executable(path: Path) -> bool:
    return bool(path.lstat().st_mode & stat.S_IXUSR)


def classify_upstream_file(relpath: str) -> str:
    """Assign a tracked upstream file deterministically to one of 6 domains."""
    p = relpath.replace("\\", "/")

    # 0006: Upstream tests and snapshots
    if (
        p.startswith("tests/")
        or "/test/" in p
        or "/__tests__/" in p
        or p.endswith(".test.ts")
        or p.endswith(".test.tsx")
        or p.endswith(".test.js")
        or p.endswith(".test.mjs")
        or p.endswith(".snap")
    ):
        return "0006-mira-upstream-test-adjustments.patch"

    # 0005: Root/package build configs & lockfiles
    if (
        p in {
            "Dockerfile",
            "next.config.ts",
            "next.config.mjs",
            "instrumentation.ts",
            "package.json",
            "pnpm-lock.yaml",
            "tsconfig.json",
            ".gitignore",
            "vitest.config.ts",
            "vitest.config.mjs",
        }
        or p.endswith("/package.json")
        or p.endswith("/pnpm-lock.yaml")
        or p.endswith("/tsconfig.json")
    ):
        return "0005-mira-build-config-lockfile.patch"

    # 0004: Storage & persistence layer
    if (
        p.startswith("packages/@openmaic/storage/")
        or p.startswith("app/api/persistence/")
        or p.startswith("lib/persistence/")
        or p.startswith("lib/server/materials/")
        or p in {"lib/server/classroom-storage.ts", "lib/utils/stage-storage.ts"}
    ):
        return "0004-mira-storage-persistence.patch"

    # 0001: Auth, health, classroom-media, TTS/ASR & audio player
    if (
        p == "middleware.ts"
        or p.startswith("app/api/health/")
        or p.startswith("app/api/classroom-media/")
        or p.startswith("app/api/transcription/")
        or p.startswith("app/api/generate/tts/")
        or p.startswith("lib/audio/")
        or p in {
            "lib/utils/audio-player.ts",
            "lib/hooks/use-asr-available.ts",
            "lib/hooks/use-audio-recorder.ts",
            "lib/hooks/use-discussion-tts.ts",
        }
    ):
        return "0001-mira-auth-media-health.patch"

    # 0002: Student classroom UI, playback engine, renderer, DSL, PBL, chat UI
    if (
        p in {"app/layout.tsx", "app/globals.css", "lib/utils/iframe.ts"}
        or p.startswith("app/classroom/")
        or p.startswith("app/generation-preview/")
        or p.startswith("components/")
        or p.startswith("lib/playback/")
        or p.startswith("lib/classroom/")
        or p.startswith("lib/interactive/")
        or p.startswith("lib/store/")
        or p.startswith("lib/hooks/")
        or p.startswith("lib/i18n/")
        or p.startswith("lib/pbl/")
        or p.startswith("lib/chat/")
        or p.startswith("lib/orchestration/")
        or p.startswith("packages/@openmaic/renderer/")
        or p.startswith("packages/@openmaic/dsl/")
        or p.startswith("packages/@openmaic/editor/")
    ):
        return "0002-mira-student-player-chrome.patch"

    # 0003: Generation pipeline, agent-runtime, providers, web-search, media
    return "0003-mira-generation-agent-providers.patch"


def compute_overlay_manifest(overlay_dir: Path) -> dict:
    if not overlay_dir.exists():
        empty_hash = hashlib.sha256(b"").hexdigest()
        return {"fileCount": 0, "treeSha256": empty_hash}

    entries: list[str] = []
    for path in sorted(overlay_dir.rglob("*")):
        if path.is_dir():
            continue
        if path.is_symlink():
            raise RuntimeError(f"Symlink not permitted inside overlay/: {path}")
        rel = path.relative_to(overlay_dir).as_posix()
        if rel.endswith("/.DS_Store") or rel == ".DS_Store":
            continue
        exec_bit = "1" if is_executable(path) else "0"
        digest = sha256_file(path)
        entries.append(f"{rel}\t{exec_bit}\t{digest}\n")

    tree_hash = hashlib.sha256("".join(entries).encode("utf-8")).hexdigest()
    return {"fileCount": len(entries), "treeSha256": tree_hash}


def compute_patch_manifest(patches_dir: Path) -> dict:
    patches = sorted(
        p for p in patches_dir.glob("*.patch") if p.is_file()
    )
    if not patches:
        raise RuntimeError(f"No patch files found in {patches_dir}")

    series_lines: list[str] = []
    latest_name = ""
    latest_sha = ""
    for patch in patches:
        digest = sha256_file(patch)
        series_lines.append(f"{patch.name}\t{digest}\n")
        latest_name = patch.name
        latest_sha = digest

    series_sha = hashlib.sha256("".join(series_lines).encode("utf-8")).hexdigest()
    return {
        "count": len(patches),
        "latest": latest_name,
        "latestSha256": latest_sha,
        "seriesSha256": series_sha,
    }


def cmd_verify_lock(args: argparse.Namespace) -> int:
    lock_file = Path(args.lock)
    overlay_dir = Path(args.overlay)
    patches_dir = Path(args.patches)

    if not lock_file.is_file():
        print(f"OpenMAIC upstream lock is missing: {lock_file}", file=sys.stderr)
        return 1

    lock = json.loads(lock_file.read_text(encoding="utf-8"))
    actual_patches = compute_patch_manifest(patches_dir)
    expected_patches = lock.get("patchManifest", {})

    if expected_patches.get("count") != actual_patches["count"]:
        print(
            f"OpenMAIC patch manifest count mismatch: expected {expected_patches.get('count')}, got {actual_patches['count']}",
            file=sys.stderr,
        )
        return 1
    if expected_patches.get("latest") != actual_patches["latest"]:
        print(
            f"OpenMAIC latest patch name mismatch: expected {expected_patches.get('latest')}, got {actual_patches['latest']}",
            file=sys.stderr,
        )
        return 1
    if expected_patches.get("latestSha256") != actual_patches["latestSha256"]:
        print("OpenMAIC latest patch checksum mismatch.", file=sys.stderr)
        return 1
    if (
        "seriesSha256" in expected_patches
        and expected_patches["seriesSha256"] != actual_patches["seriesSha256"]
    ):
        print("OpenMAIC patch series checksum mismatch.", file=sys.stderr)
        return 1

    expected_overlay = lock.get("overlayManifest")
    if expected_overlay is not None:
        actual_overlay = compute_overlay_manifest(overlay_dir)
        if expected_overlay.get("fileCount") != actual_overlay["fileCount"]:
            print(
                f"OpenMAIC overlay file count mismatch: expected {expected_overlay.get('fileCount')}, got {actual_overlay['fileCount']}",
                file=sys.stderr,
            )
            return 1
        if expected_overlay.get("treeSha256") != actual_overlay["treeSha256"]:
            print("OpenMAIC overlay tree checksum mismatch.", file=sys.stderr)
            return 1

    if args.print_env:
        print(f"LOCK_REPOSITORY={lock['repository']}")
        print(f"LOCK_COMMIT={lock['commit']}")
        print(f"LOCK_VERSION={lock['version']}")
    return 0


def prune_empty_parents(path: Path, stop_root: Path) -> None:
    cur = path.parent
    while cur != stop_root and cur.is_dir():
        try:
            cur.rmdir()
        except OSError:
            break
        cur = cur.parent


def cmd_clean_overlay(args: argparse.Namespace) -> int:
    source_dir = Path(args.source).resolve()
    state_file = source_dir / OVERLAY_STATE_REL
    if not state_file.is_file():
        return 0

    state = json.loads(state_file.read_text(encoding="utf-8"))
    files: dict[str, str] = state.get("files", {})
    modified: list[str] = []
    for rel, recorded_sha in sorted(files.items()):
        target = (source_dir / rel).resolve()
        if not str(target).startswith(str(source_dir) + os.sep):
            print(f"Refusing unsafe overlay path in state: {rel}", file=sys.stderr)
            return 1
        if target.is_file():
            if sha256_file(target) != recorded_sha:
                modified.append(rel)

    if modified:
        print(
            "OpenMAIC checkout has local edits inside reviewed overlay files; refusing to overwrite:\n  "
            + "\n  ".join(modified[:20]),
            file=sys.stderr,
        )
        return 1

    for rel in sorted(files.keys(), reverse=True):
        target = source_dir / rel
        if target.is_file():
            target.unlink()
            prune_empty_parents(target, source_dir)

    state_file.unlink()
    return 0


def cmd_apply_overlay(args: argparse.Namespace) -> int:
    source_dir = Path(args.source).resolve()
    overlay_dir = Path(args.overlay).resolve()
    state_file = source_dir / OVERLAY_STATE_REL

    if not overlay_dir.is_dir():
        return 0

    # Ensure no overlay file overwrites a tracked upstream file
    tracked = set(
        subprocess.check_output(
            ["git", "-C", str(source_dir), "ls-files"],
            text=True,
        ).splitlines()
    )

    installed: dict[str, str] = {}
    for src in sorted(overlay_dir.rglob("*")):
        if src.is_dir():
            continue
        if src.is_symlink():
            print(f"Symlink not permitted inside overlay/: {src}", file=sys.stderr)
            return 1
        rel = src.relative_to(overlay_dir).as_posix()
        if rel.endswith("/.DS_Store") or rel == ".DS_Store":
            continue
        if rel in tracked:
            print(
                f"Overlay file collides with tracked upstream file: {rel}. Move its changes into a domain patch.",
                file=sys.stderr,
            )
            return 1
        dst = (source_dir / rel).resolve()
        if not str(dst).startswith(str(source_dir) + os.sep):
            print(f"Unsafe overlay destination path: {rel}", file=sys.stderr)
            return 1
        if dst.exists():
            print(
                f"Refusing to overwrite existing untracked file during overlay apply: {rel}",
                file=sys.stderr,
            )
            return 1
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        installed[rel] = sha256_file(dst)

    state_file.write_text(
        json.dumps({"files": installed}, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    return 0


def cmd_export(args: argparse.Namespace) -> int:
    source_dir = Path(args.source).resolve()
    base_commit = subprocess.check_output(
        ["git", "-C", str(source_dir), "rev-parse", f"{args.base}^{{commit}}"],
        text=True,
    ).strip()
    head_ref = args.head or "HEAD"
    overlay_dir = Path(args.overlay).resolve()
    patches_dir = Path(args.patches).resolve()
    lock_file = Path(args.lock).resolve()

    if args.working_tree:
        # Compare working tree (tracked + untracked non-ignored) against base_commit
        tracked_diff = subprocess.check_output(
            ["git", "-C", str(source_dir), "diff", "--name-status", base_commit],
            text=True,
        ).splitlines()
        untracked = subprocess.check_output(
            [
                "git",
                "-C",
                str(source_dir),
                "ls-files",
                "--others",
                "--exclude-standard",
            ],
            text=True,
        ).splitlines()
        added_files: set[str] = set()
        modified_upstream: list[str] = []
        base_tracked = set(
            subprocess.check_output(
                ["git", "-C", str(source_dir), "ls-tree", "-r", "--name-only", base_commit],
                text=True,
            ).splitlines()
        )
        for line in tracked_diff:
            if not line.strip():
                continue
            parts = line.split("\t")
            status, rel = parts[0], parts[-1]
            if status.startswith("A") or rel not in base_tracked:
                added_files.add(rel)
            else:
                modified_upstream.append(rel)
        for rel in untracked:
            if rel and rel not in base_tracked:
                added_files.add(rel)
    else:
        diff_lines = subprocess.check_output(
            ["git", "-C", str(source_dir), "diff", "--name-status", "--no-renames", base_commit, head_ref],
            text=True,
        ).splitlines()
        added_files = set()
        modified_upstream = []
        for line in diff_lines:
            if not line.strip():
                continue
            status, rel = line.split("\t", 1)
            if status == "A":
                added_files.add(rel)
            elif status in {"M", "D", "T"}:
                modified_upstream.append(rel)
            else:
                raise RuntimeError(f"Unexpected git diff status {status!r} for {rel}")

    # 1. Sync overlay/ cleanly
    if overlay_dir.exists():
        shutil.rmtree(overlay_dir)
    overlay_dir.mkdir(parents=True, exist_ok=True)

    for rel in sorted(added_files):
        dst = overlay_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if args.working_tree:
            shutil.copy2(source_dir / rel, dst)
        else:
            blob = subprocess.check_output(
                ["git", "-C", str(source_dir), "show", f"{head_ref}:{rel}"]
            )
            dst.write_bytes(blob)
            mode_line = subprocess.check_output(
                ["git", "-C", str(source_dir), "ls-tree", head_ref, "--", rel],
                text=True,
            ).strip()
            if mode_line.startswith("100755"):
                dst.chmod(0o755)

    # 2. Generate the 6 domain patches cleanly
    patches_dir.mkdir(parents=True, exist_ok=True)
    for old_patch in patches_dir.glob("*.patch"):
        old_patch.unlink()

    buckets: dict[str, list[str]] = {name: [] for name, _ in DOMAIN_PATCHES}
    for rel in sorted(set(modified_upstream)):
        if args.exclude_lockfiles and (rel == "pnpm-lock.yaml" or rel.endswith("/pnpm-lock.yaml")):
            continue
        patch_name = classify_upstream_file(rel)
        buckets[patch_name].append(rel)

    generated_summary: list[tuple[str, int, int]] = []
    for patch_name, _ in DOMAIN_PATCHES:
        files = buckets[patch_name]
        if not files:
            continue
        cmd = ["git", "-C", str(source_dir), "diff", "--binary", "--no-renames", base_commit]
        if not args.working_tree:
            cmd.append(head_ref)
        cmd.append("--")
        cmd.extend(files)
        patch_bytes = subprocess.check_output(cmd)
        if not patch_bytes:
            continue
        out_path = patches_dir / patch_name
        out_path.write_bytes(patch_bytes)
        generated_summary.append((patch_name, len(files), len(patch_bytes)))

    # 3. Recompute & write upstream.lock.json
    existing_lock = (
        json.loads(lock_file.read_text(encoding="utf-8"))
        if lock_file.is_file()
        else {}
    )
    overlay_manifest = compute_overlay_manifest(overlay_dir)
    patch_manifest = compute_patch_manifest(patches_dir)
    new_lock = {
        "repository": existing_lock.get(
            "repository", "https://github.com/THU-MAIC/OpenMAIC.git"
        ),
        "commit": base_commit,
        "version": args.version or existing_lock.get("version", "1.0.0"),
        "license": existing_lock.get("license", "MIT"),
        "verifiedAt": datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z"),
        "overlayManifest": overlay_manifest,
        "patchManifest": patch_manifest,
    }
    lock_file.write_text(
        json.dumps(new_lock, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    print(
        f"Exported overlay ({overlay_manifest['fileCount']} files) + "
        f"{patch_manifest['count']} domain patches against {new_lock['version']} ({base_commit[:12]}):"
    )
    for patch_name, fcount, size in generated_summary:
        print(f"  {patch_name}: {fcount} files ({size:,} bytes)")
    return 0


def cmd_refresh_lock(args: argparse.Namespace) -> int:
    """Recompute overlayManifest and patchManifest in upstream.lock.json after direct overlay edits."""
    lock_file = Path(args.lock).resolve()
    overlay_dir = Path(args.overlay).resolve()
    patches_dir = Path(args.patches).resolve()
    lock = json.loads(lock_file.read_text(encoding="utf-8"))
    lock["overlayManifest"] = compute_overlay_manifest(overlay_dir)
    lock["patchManifest"] = compute_patch_manifest(patches_dir)
    lock["verifiedAt"] = (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )
    lock_file.write_text(
        json.dumps(lock, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(
        f"Updated {lock_file.name}: overlay={lock['overlayManifest']['fileCount']} files, "
        f"patches={lock['patchManifest']['count']} ({lock['patchManifest']['latest']})"
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--overlay", default=str(OVERLAY_DIR))
    parser.add_argument("--patches", default=str(PATCHES_DIR))
    parser.add_argument("--lock", default=str(LOCK_FILE))
    sub = parser.add_subparsers(dest="command", required=True)

    p_verify = sub.add_parser("verify-lock", help="Verify overlay + patch manifests against upstream.lock.json")
    p_verify.add_argument("--print-env", action="store_true")
    p_verify.set_defaults(func=cmd_verify_lock)

    p_clean = sub.add_parser("clean-overlay", help="Safely remove previously installed overlay files from checkout")
    p_clean.add_argument("--source", required=True)
    p_clean.set_defaults(func=cmd_clean_overlay)

    p_apply = sub.add_parser("apply-overlay", help="Copy overlay/ into pristine upstream checkout and record state")
    p_apply.add_argument("--source", required=True)
    p_apply.set_defaults(func=cmd_apply_overlay)

    p_export = sub.add_parser("export", help="Export overlay/ + 6 domain patches from a Mira OpenMAIC git repo")
    p_export.add_argument("--source", required=True)
    p_export.add_argument("--base", required=True, help="Upstream commit/tag")
    p_export.add_argument("--head", default="HEAD", help="Mira branch/commit to export")
    p_export.add_argument("--version", help="Upstream semver version for upstream.lock.json")
    p_export.add_argument("--working-tree", action="store_true", help="Export working tree instead of committed HEAD")
    p_export.add_argument("--exclude-lockfiles", action="store_true")
    p_export.set_defaults(func=cmd_export)

    p_refresh = sub.add_parser("refresh-lock", help="Recompute overlayManifest and patchManifest hashes in lockfile")
    p_refresh.set_defaults(func=cmd_refresh_lock)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
