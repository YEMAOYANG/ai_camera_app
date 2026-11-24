"""Export one course's exact, owned teaching artifacts without changing authority.

This is a Mira archive, not the OpenMAIC .maic interchange format. Database
reads, original files and verified delivery bytes are collected in a private
directory. Uploading, deleting, generation and publication are separate jobs.
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
import hashlib
from io import BytesIO
import json
import mimetypes
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import unicodedata
import uuid
import zipfile

from content.textbook_review_evidence import restore_review_text
from content.courseware_release import (ADJUDICATED_LIGHT_SCHEMA, OWNER_DECISION_EVIDENCE_KEYS,
                                        validate_frozen_owner_adjudication)
from scripts import course_storage_releases as releases
from services.course_media_object_store import CourseMediaObjectStore
from services.course_file_store import (CourseFileStore, CourseFileStorageError, course_bytes, course_exists,
                                        course_is_dir, course_glob, course_stat)
from core.course_storage_config import CourseStorageConfig


ROOT = Path(__file__).resolve().parents[2]
SCHEMA = "mira.course-archive.export.v1"
MAX_FILE_BYTES = 768 * 1024 * 1024
MAX_ARCHIVE_BYTES = 4 * 1024 * 1024 * 1024
MAX_FILES = 12000
PRIVATE_DISK_RESERVE = 1024**3
_ID = re.compile(r"[A-Za-z0-9_.:-]+\Z")
_SECRET_KEYS = frozenset({"apikey", "accesskey", "accesskeyid", "secretaccesskey", "secretkey", "password",
    "accesstoken", "refreshtoken", "runtimetoken", "cookie", "cookies", "privatekey",
    "clientsecret", "sessiontoken", "internalapitoken", "providerkey", "bearertoken",
    "tokenhash", "principalid", "childid", "familyid", "learningsessionid"})
_CREDENTIAL_NAMES = frozenset({"owner.cookies", ".env", ".env.local", ".env.production",
    "cookies.json", "storage-state.json", "storageState.json"})
_SOURCE_TEXT_EXTENSIONS = frozenset({".html", ".htm", ".md", ".txt", ".svg", ".csv",
    ".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".css", ".scss", ".sass",
    ".less", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".sh", ".bash", ".zsh",
    ".sql", ".patch", ".diff", ".sha256", ".text", ".rst", ".xml", ".xhtml",
    ".sse", ".jsonl", ".body"})
_SOURCE_EXTENSIONS = frozenset({".json", ".html", ".htm", ".md", ".txt", ".pdf", ".png",
    ".webp", ".jpg", ".jpeg", ".gif", ".svg", ".mp3", ".wav", ".ogg", ".mp4",
    ".webm", ".glb", ".csv"}) | _SOURCE_TEXT_EXTENSIONS
_PRIVATE_RUNTIME_EXCLUSIONS = {
    PurePosixPath("output/textbook-operator-lessons/pep-chinese-g1-upper-2022-standard/"
        "u4-l1/teaching-1/quality-repairs/formal-audio-predispatch-recovery-v1/old-build"):
        "retained_private_runtime_recovery_backup",
    PurePosixPath("output/textbook-operator-lessons/pep-chinese-g1-upper-2022-standard/"
        "u4-l3/teaching-1/planning/native-operator-staging-0242"):
        "retained_private_runtime_compile_staging",
}
_PUBLIC_IMAGE_URL = re.compile(r"(?<![A-Za-z0-9_./])https://pics[0-7]\.baidu\.com/feed/"
    r"[a-f0-9]{40}\.jpeg@f_auto\?token=[a-f0-9]{32}(?![a-f0-9&/?#A-Za-z0-9_%-])")


class CourseArchiveError(ValueError):
    """Only stable error codes; never include configuration or credential data."""


def _require(value, code):
    if not value:
        raise CourseArchiveError(code)


def _require_private_space(directory, byte_size, *, phase="payload"):
    """Keep the shared filesystem reserve before another private write."""
    stat = os.statvfs(directory)
    _require(stat.f_bavail * stat.f_frsize >= byte_size + PRIVATE_DISK_RESERVE,
             "archive_" + phase + "_space_insufficient")


def _json(value):
    return (releases.canonical(value) + "\n").encode("utf8")


def _sha(raw):
    return hashlib.sha256(raw).hexdigest()


def _hash_file(path):
    entry = CourseFileStore().read_bytes(path)
    if entry is not None:
        return _sha(entry)
    checksum = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            checksum.update(chunk)
    return checksum.hexdigest()


def _media_mime(name):
    value = mimetypes.guess_type(name)[0] or "application/octet-stream"
    return {"audio/x-wav": "audio/wav", "audio/mp3": "audio/mpeg", "image/jpg": "image/jpeg"}.get(value, value)


def _safe_name(value):
    value = re.sub(r"[\\/\x00-\x1f\x7f-\x9f?#%]", "-", str(value)).strip(" .")
    _require(value and value not in {".", ".."}, "archive_name_invalid")
    while len(value.encode("utf8")) > 160:
        value = value[:-1]
    return value


def _storage_name(value):
    """Match course-storage.mjs displayName for newly derived public directories."""
    value = unicodedata.normalize("NFKC", str(value or ""))
    value = re.sub(r'[\\/:*?"<>|#%\x00-\x1f\x7f]', "-", value)
    # ECMAScript whitespace differs from Python \s (notably U+0085/FEFF).
    value = re.sub(r"[ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+", " ", value)
    value = value.strip(". -")
    result, byte_size = "", 0
    for character in value:
        size = len(character.encode("utf8"))
        if byte_size + size > 120:
            break
        result += character
        byte_size += size
    _require(result and result not in {".", ".."}, "storage_name_invalid")
    return result


def _safe_relative(value):
    _require(isinstance(value, str) and "\\" not in value
             and not re.search(r"[\x00-\x1f\x7f-\x9f]", value), "archive_path_invalid")
    parts = value.split("/")
    _require(parts and not any(not p.strip() or p in {".", ".."} for p in parts)
             and not PurePosixPath(value).is_absolute(), "archive_path_invalid")
    return value


def _credential_file(path):
    return any(p in _CREDENTIAL_NAMES or p.startswith(".env.") for p in path.parts) or path.suffix.lower() in {
        ".pem", ".key", ".p12", ".pfx", ".cookies", ".sqlite", ".db", ".log"}


def _private_runtime_exclusion(path):
    # These are explicitly retained operator recovery copies of the compiled
    # application, not lesson originals. Never follow or delete this subtree.
    parts = path.parts
    for root, reason in _PRIVATE_RUNTIME_EXCLUSIONS.items():
        approved = root.parts
        if any(parts[start:start + len(approved)] == approved
               for start in range(len(parts) - len(approved) + 1)):
            return reason
    return None


def _original_suffix(path):
    # Retained repair originals keep their exact backup filename, but use the
    # same parser and credential checks as their underlying source format.
    suffix = path.suffix.lower()
    if suffix in {".before", ".before-finite"}:
        base = Path(path.stem).suffix.lower()
        if base in _SOURCE_EXTENSIONS:
            return base
    return suffix


def _source_text_file(path):
    return path.name in {"BUILD_ID", "SHA256SUMS"} or _original_suffix(path) in _SOURCE_TEXT_EXTENSIONS or (
        path.name == "LICENSE" and "/provenance/vendor/three-0.160.0/" in path.as_posix())


def _supported_source_file(path):
    return (_original_suffix(path) in _SOURCE_EXTENSIONS or _source_text_file(path)
            or path.name in {"http-original-response.bin", "https-original-response.bin"})


def _check_public(value):
    """Fail closed on actual secret/session values; teaching token counts are OK."""
    if isinstance(value, dict):
        for key, item in value.items():
            normalized = re.sub(r"[^a-z0-9]", "", str(key).lower())
            sensitive = normalized in _SECRET_KEYS or bool(re.search(
                r"(?:apikey|secretkey|accesstoken|refreshtoken|password|privatekey|clientsecret)$", normalized))
            _require(not (sensitive and item not in (None, "", [], {})),
                     "credential_or_student_data_in_artifact")
            # Course audit records also call a human approval explanation
            # "authorization". Only prose is acceptable; HTTP/opaque values
            # remain credentials. Nested approval objects are scanned normally.
            if normalized == "authorization" and isinstance(item, str) and item:
                human_prose = len(item.split()) >= 8 or len(re.findall(r"[\u3400-\u9fff]", item)) >= 4
                _require(human_prose and not re.match(
                    r"\s*(?:Bearer|Basic|Digest|Token|Negotiate|AWS4-HMAC-SHA256)\b", item, re.I),
                         "credential_or_student_data_in_artifact")
            _check_public(item)
    elif isinstance(value, list):
        for item in value:
            _check_public(item)
    elif isinstance(value, str):
        _require(not re.search(r"(?:(?:Bearer|Basic)\s+[A-Za-z0-9._+/=-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY|"
                               r"\b(?:tbpt|tbpr|ompr)_[A-Za-z0-9_-]{16,})", value),
                 "credential_or_student_data_in_artifact")
        _require(not re.search(r"\b(?:postgres(?:ql)?|mysql(?:\+pymysql)?|https?)://[^/\s:@]+:[^@\s]+@", value),
                 "credential_or_student_data_in_artifact")
        # Exact public image anti-hotlink references are research evidence,
        # not account/API credentials. This is a validation copy only; archives
        # retain the original string and byte serialization unchanged.
        credential_scan = _PUBLIC_IMAGE_URL.sub("public-image-reference", value)
        _require(not re.search(r"(?i)(?:[?&](?:api_key|access_token|token|secret)=)[^\s&#\"']+|"
                               r"(?:api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]\s*[\"'][A-Za-z0-9._/-]{12,}", credential_scan),
                 "credential_or_student_data_in_artifact")
        # Serialized JSON columns retain their exact original bytes below.
        if value.lstrip().startswith(("{", "[")):
            try:
                decoded = json.loads(value)
            except (ValueError, RecursionError):
                return
            _check_public(decoded)


def _check_source_text(raw, suffix, *, source_path=None):
    """Inspect inert source/config text without importing or executing it."""
    if source_path is not None and Path(source_path).name == "BUILD_ID":
        _require(len(raw) <= 128 and re.fullmatch(rb"[A-Za-z0-9_-]+\n?", raw),
                 "original_build_id_invalid")
    if source_path is not None and Path(source_path).name == "SHA256SUMS":
        _require(0 < len(raw) <= 1024 * 1024, "original_checksum_manifest_invalid")
        for line in raw.splitlines():
            match = re.fullmatch(rb"[a-f0-9]{64} [ *]([^\x00-\x1f\x7f]+)", line)
            _require(match is not None, "original_checksum_manifest_invalid")
            name = match[1].decode("utf8")
            _safe_relative(name)
    text = raw.decode("utf8")
    _check_public(text)
    # Logs keep their exact byte serialization. Inspect every complete JSON
    # row/SSE data payload as data; incomplete historical fragments remain text.
    for line in text.splitlines():
        candidate = line.strip()
        if candidate.startswith("data:"):
            candidate = candidate[5:].lstrip()
        if candidate.startswith(("{", "[")):
            try:
                value = json.loads(candidate)
            except json.JSONDecodeError:
                continue
            _check_public(value)
    key = (r"(?:[A-Za-z_]{0,80}api[_-]?key|access[_-]?key(?:[_-]?id)?|secret[_-]?(?:access[_-]?)?key|"
           r"access[_-]?token|refresh[_-]?token|runtime[_-]?token|password|cookie|cookies|"
           r"private[_-]?key|client[_-]?secret|internal[_-]?api[_-]?token|session[_-]?token|"
           r"provider[_-]?key|bearer[_-]?token|token[_-]?hash|principal[_-]?id|child[_-]?id|family[_-]?id|"
           r"learning[_-]?session[_-]?id|authorization)")
    # A quoted credential assignment is sensitive even when it is a short
    # literal. Names read from os.environ/process.env are not literal secrets.
    for match in re.finditer(r"(?i)(?<![A-Za-z0-9_])['\"]?(?P<key>" + key +
                             r")[ '\"]*[:=]\s*['\"](?P<value>[^'\"\r\n]*)['\"]", text):
        # `${occupied ? chair.childId : 'empty'}` reads a domain field in a
        # conditional; it does not assign a student's identity. A member's
        # `= 'literal'` assignment and quoted JSON/object keys remain scanned.
        if (match.start() and text[match.start() - 1] == "."
                and re.search(r":\s*['\"]", match[0])):
            continue
        normalized = re.sub(r"[^a-z0-9]", "", match["key"].lower())
        # Preserve inert DOM attribute maps and the exact all-ones UUID used
        # by retained unit-test fixtures. Neither is a live credential. This
        # does not exempt other literals or any directory of source files.
        if normalized == "accesskey" and match["value"] == "accessKey":
            continue
        if (normalized == "cookie" and source_path is not None
                and Path(source_path).name.endswith(".test.ts")
                and match["value"] == "11111111-1111-4111-8111-111111111111"):
            continue
        _check_public({match["key"]: match["value"]})
    if suffix in {".yaml", ".yml", ".toml", ".ini", ".cfg"}:
        for match in re.finditer(r"(?im)^\s*(?:-\s*)?['\"]?(?P<key>" + key +
                                 r")[ '\"]*[:=]\s*(?P<value>[^\r\n#;]*)", text):
            value = match["value"].strip().strip("'\"")
            if value.lower() in {"", "null", "none", "false", "true", "~"} or re.fullmatch(r"\$\{[A-Z_]+\}", value):
                continue
            _check_public({match["key"]: value})


def _inspect_original(raw, path):
    if _original_suffix(path) == ".json":
        try:
            value = json.loads(raw)
        except json.JSONDecodeError:
            _check_source_text(raw, ".json", source_path=path)
            return None, False
        _check_public(value)
        return value, True
    if _source_text_file(path):
        _check_source_text(raw, _original_suffix(path), source_path=path)
    return None, False


def validate_material_bytes(raw, mime_type, *, expected_sha256=None, expected_bytes=None):
    """Validate a DB-bound material's real format, including extensionless originals.

    Return the canonical MIME; no arbitrary binary passthrough or execution is
    allowed. Both the automatic exporter and material migration use this seam.
    """
    import wave
    mime = {"audio/x-wav": "audio/wav", "audio/mp3": "audio/mpeg", "image/jpg": "image/jpeg"}.get(mime_type, mime_type)
    _require(isinstance(raw, bytes) and 0 < len(raw) <= MAX_FILE_BYTES, "course_material_bytes_invalid")
    _require(isinstance(mime, str), "course_material_mime_invalid")
    _require(expected_sha256 is None or _sha(raw) == expected_sha256, "course_material_sha_mismatch")
    _require(expected_bytes is None or len(raw) == expected_bytes, "course_material_size_mismatch")
    try:
        if mime in {"text/plain", "text/markdown", "text/html", "text/csv", "application/json", "image/svg+xml"}:
            text = raw.decode("utf8")
            _require("\x00" not in text, "course_material_text_invalid")
            suffix = {"text/markdown": ".md", "text/html": ".html", "text/csv": ".csv",
                      "application/json": ".json", "image/svg+xml": ".svg"}.get(mime, ".txt")
            _check_source_text(raw, suffix)
            if mime == "text/csv":
                import csv
                from io import StringIO
                try:
                    rows = csv.reader(StringIO(text, newline=""), strict=True)
                    headings = next(rows, [])
                    for row in rows:
                        _check_public(dict(zip(headings, row)))
                except csv.Error as error:
                    raise CourseArchiveError("course_material_csv_invalid") from error
            if mime == "application/json":
                _check_public(json.loads(text))
            if mime == "image/svg+xml":
                import xml.etree.ElementTree as etree
                _require(etree.fromstring(text).tag.rsplit("}", 1)[-1] == "svg", "course_material_svg_invalid")
        elif mime in {"image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"}:
            from PIL import Image
            with Image.open(BytesIO(raw)) as image:
                expected = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP",
                            "image/gif": "GIF", "image/avif": "AVIF"}[mime]
                _require(image.format == expected, "course_material_image_mismatch")
                image.verify()
        elif mime == "application/pdf":
            _require(raw.startswith(b"%PDF-") and b"%%EOF" in raw[-4096:], "course_material_pdf_invalid")
        elif mime in {
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }:
            required = {"application/vnd.openxmlformats-officedocument.presentationml.presentation": "ppt/presentation.xml",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "word/document.xml",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xl/workbook.xml"}[mime]
            with zipfile.ZipFile(BytesIO(raw)) as archive:
                members = archive.infolist()
                _require(len(members) <= MAX_FILES and sum(item.file_size for item in members) <= MAX_FILE_BYTES,
                         "course_material_office_limit")
                _require({"[Content_Types].xml", required} <= set(archive.namelist())
                         and archive.testzip() is None, "course_material_office_invalid")
        elif mime == "audio/wav":
            with wave.open(BytesIO(raw), "rb") as audio:
                _require(audio.getnchannels() > 0 and audio.getframerate() > 0 and audio.getnframes() > 0,
                         "course_material_audio_invalid")
                _require(len(audio.readframes(audio.getnframes())) == audio.getnframes() * audio.getnchannels() * audio.getsampwidth(),
                         "course_material_audio_invalid")
        elif mime == "audio/mpeg":
            _require(raw.startswith(b"ID3") or (len(raw) > 2 and raw[0] == 255 and raw[1] & 224 == 224),
                     "course_material_audio_invalid")
        elif mime == "audio/aac":
            offset, frames = 0, 0
            if raw.startswith(b"ID3"):
                _require(len(raw) >= 10 and all(value < 128 for value in raw[6:10]),
                         "course_material_audio_invalid")
                size = sum(value << shift for value, shift in zip(raw[6:10], (21, 14, 7, 0)))
                offset = 10 + size + (10 if raw[5] & 16 else 0)
            # Uploaded .aac streams use ADTS framing. Check every complete
            # frame so a magic prefix or a truncated last packet cannot pass.
            while offset < len(raw):
                frame = raw[offset:offset + 7]
                _require(len(frame) == 7 and frame[0] == 255 and frame[1] & 246 == 240
                         and (frame[2] >> 2) & 15 < 13, "course_material_audio_invalid")
                header = 7 if frame[1] & 1 else 9
                size = ((frame[3] & 3) << 11) | (frame[4] << 3) | (frame[5] >> 5)
                _require(size > header and offset + size <= len(raw), "course_material_audio_invalid")
                offset += size
                frames += 1
            _require(frames > 0, "course_material_audio_invalid")
        elif mime in {"audio/ogg", "video/ogg"}:
            _require(raw.startswith(b"OggS"), "course_material_audio_invalid")
        elif mime in {"audio/mp4", "video/mp4"}:
            _require(len(raw) > 12 and raw[4:8] == b"ftyp", "course_material_video_invalid")
        elif mime == "video/quicktime":
            offset, movie, media = 0, False, False
            while offset < len(raw):
                _require(offset + 8 <= len(raw), "course_material_video_invalid")
                size = int.from_bytes(raw[offset:offset + 4], "big")
                kind, header = raw[offset + 4:offset + 8], 8
                if size == 1:
                    _require(offset + 16 <= len(raw), "course_material_video_invalid")
                    size, header = int.from_bytes(raw[offset + 8:offset + 16], "big"), 16
                elif size == 0:
                    size = len(raw) - offset
                _require(size >= header and offset + size <= len(raw)
                         and all(32 <= value <= 126 for value in kind), "course_material_video_invalid")
                payload = raw[offset + header:offset + size]
                if kind == b"ftyp":
                    _require(len(payload) >= 8 and len(payload) % 4 == 0
                             and b"qt  " in [payload[:4], *[payload[i:i + 4] for i in range(8, len(payload), 4)]],
                             "course_material_video_invalid")
                if kind == b"moov":
                    movie = len(payload) >= 8
                elif kind == b"mdat":
                    media = len(payload) > 0
                offset += size
            _require(movie and media, "course_material_video_invalid")
        elif mime in {"audio/webm", "video/webm"}:
            _require(raw.startswith(b"\x1a\x45\xdf\xa3"), "course_material_video_invalid")
        else:
            raise CourseArchiveError("course_material_format_unsupported")
    except CourseArchiveError:
        raise
    except (ValueError, OSError, SyntaxError, EOFError, zipfile.BadZipFile, wave.Error) as error:
        raise CourseArchiveError("course_material_format_invalid") from error
    return mime


@dataclass
class ArchiveSnapshot:
    """A source adapter must bind these artifacts to one verified course release."""
    identity: dict
    metadata: dict
    classroom: dict
    documents: dict[str, object] = field(default_factory=dict)
    # Repository-relative exact roots, established by the source adapter.
    source_roots: list[Path] = field(default_factory=list)
    source_files: list[Path] = field(default_factory=list)
    material_sources: dict[str, dict] = field(default_factory=dict)
    material_bindings: list[dict] = field(default_factory=list)
    operator_repair_bindings: list[dict] = field(default_factory=list)
    private_source_files: list[Path] = field(default_factory=list)
    media: list[dict] = field(default_factory=list)
    recovered_aliases: list[dict] = field(default_factory=list)
    missing_sources: list[dict] = field(default_factory=list)
    status: str = "published"


class CourseArchiveExporter:
    def __init__(self, *, project_root=None, media_store=None, native_document_loader=None,
                 standard_asset_resolver=None, material_inventory_loader=None):
        self.root = Path(project_root or ROOT).resolve()
        self.native_root = self.root / "openmaic-runtime/.runtime/OpenMAIC"
        self.media_store = media_store or CourseMediaObjectStore(project_root=self.root)
        self.native_document_loader = native_document_loader or self._native_document
        self._workbench_index = None
        self._workbench_unavailable = []
        self._catalog_file_cache = {}
        self.standard_asset_resolver = standard_asset_resolver or self._standard_assets
        self.material_inventory_loader = material_inventory_loader or self._material_inventory

    def _material_inventory(self, request):
        """One read-only producer lookup; no application/schema initialization."""
        helper = self.root / "openmaic-runtime/scripts/course-material-inventory.mjs"
        _require(helper.is_file(), "course_material_inventory_unavailable")
        result = subprocess.run(["node", str(helper)], input=json.dumps(request), text=True,
            capture_output=True, timeout=60)
        _require(result.returncode == 0, "course_material_inventory_failed")
        try:
            value = json.loads(result.stdout)
        except ValueError as error:
            raise CourseArchiveError("course_material_inventory_invalid") from error
        return value

    def _add_course_materials(self, snapshot, *, stage_id, session_id=None, source_digest=None):
        _require(isinstance(stage_id, str) and _ID.fullmatch(stage_id), "course_material_stage_invalid")
        request = {"stageId": stage_id}
        if session_id is not None:
            _require(isinstance(session_id, str) and _ID.fullmatch(session_id), "course_material_session_invalid")
            request["sessionId"] = session_id
            request["bindingKind"] = "native_event" if source_digest is not None else "frozen_authoring"
        if source_digest is not None:
            request["sourceDigest"] = source_digest
        if any(item["request"] == request for item in snapshot.material_bindings):
            return
        value = self.material_inventory_loader(request)
        _require(isinstance(value, dict) and value.get("schemaVersion") == "mira.course-material-inventory.v1"
                 and isinstance(value.get("materials"), list) and len(value["materials"]) <= 12288,
                 "course_material_inventory_invalid")
        _require(value.get("dependencySha256") == _sha(releases.canonical(value["materials"]).encode()),
                 "course_material_inventory_digest_mismatch")
        additions = {}
        for item in value["materials"]:
            _require(isinstance(item, dict) and isinstance(item.get("sourcePath"), str)
                     and item["sourcePath"].startswith("openmaic-runtime/.runtime/OpenMAIC/data/materials/")
                     and isinstance(item.get("mimeType"), str) and isinstance(item.get("displayName"), str),
                     "course_material_inventory_invalid")
            _check_public(item)
            path = self._source_path(item["sourcePath"])
            _safe_relative(item["sourcePath"])
            existing = snapshot.material_sources.get(item["sourcePath"])
            _require(existing is None or existing == item, "course_material_identity_conflict")
            _require(item["sourcePath"] not in additions, "course_material_inventory_duplicate")
            additions[item["sourcePath"]] = item
        snapshot.material_bindings.append({"request": request, "dependencySha256": value["dependencySha256"]})
        snapshot.material_sources.update(additions)
        for source in additions:
            path = self._source_path(source)
            if path not in snapshot.source_files:
                snapshot.source_files.append(path)

    def _binary_original_mime(self, source):
        """A named HTTP response is a PDF only with exact retained evidence."""
        if source.name == "BUILD_ID":
            _require(course_stat(source).st_size <= 128, "original_build_id_invalid")
            _check_source_text(course_bytes(source), "", source_path=source)
            return "text/plain"
        if source.name == "SHA256SUMS":
            _check_source_text(course_bytes(source), "", source_path=source)
            return "text/plain"
        if source.suffix.lower() != ".bin":
            return None
        metadata = self._source_path(source.parent / "metadata.json")
        _require(course_exists(metadata) and course_stat(metadata).st_size <= 64 * 1024,
                 "original_response_evidence_missing")
        records = json.loads(course_bytes(metadata))
        _check_public(records)
        _require(isinstance(records, list), "original_response_evidence_invalid")
        matches = [item for item in records if isinstance(item, dict) and isinstance(item.get("scheme"), str)
            and item.get("scheme") + "-original-response.bin" == source.name]
        _require(len(matches) == 1, "original_response_evidence_invalid")
        record = matches[0]
        _require(record.get("contentType") == "application/pdf" and record.get("startsPDF") is True
            and record.get("bytes") == course_stat(source).st_size and record.get("sha256") == _hash_file(source),
            "original_response_integrity_mismatch")
        with BytesIO(course_bytes(source)) as stream:
            header = stream.read(16)
            stream.seek(max(0, course_stat(source).st_size - 4096))
            tail = stream.read()
        _require(header.startswith(b"%PDF-") and b"%%EOF" in tail, "original_response_format_invalid")
        return "application/pdf"

    def _standard_assets(self, document, *, staging_root):
        """Use the Native DSL's pure enumeration and exact authority resolver."""
        helper = self.root / "openmaic-runtime/scripts/course-archive-assets.mjs"
        if not course_exists(helper):
            return {"entries": [], "unresolved": [{"ref": "native-standard-assets",
                "reason": "standard_asset_resolver_unavailable"}]}
        request = {"snapshot": document, "stageId": document["stage"]["id"], "stagingRoot": str(staging_root)}
        config = self.media_store.config or CourseStorageConfig.from_env()
        if config.mode == "registry":
            from repositories.course_storage_repository import storage_id_for
            store = CourseFileStore(config=config, project_root=self.root)
            storage_id = storage_id_for(config.endpoint, config.bucket, config.region)
            files = []
            stages = set(re.findall(r"/api/classroom-media/([A-Za-z0-9_-]+)/media/", json.dumps(document)))
            for stage in sorted(stages):
                prefix = ("openmaic-runtime/.runtime/OpenMAIC/data/classrooms/" + stage
                          + ("/artifact" if stage.startswith("omclass_") else "") + "/media")
                paths = set(store.repository.paths_under(prefix, storage_id))
                # A newly generated stage has not been archived yet. Include
                # only its exact owned directory; registered paths still take
                # their remote version and never a stale local shadow.
                for source in course_glob(self.root / prefix):
                    source = self._source_path(source)
                    if course_exists(source):
                        paths.add(source.relative_to(self.root).as_posix())
                _require(len(paths) <= 512, "registered_media_directory_limit")
                for path in sorted(paths):
                    entry = store.repository.resolve(path, storage_id)
                    if entry is not None:
                        files.append({"path": path, **{k: entry[k] for k in ("sha256", "byteSize", "mimeType")}})
                    else:
                        source = self._source_path(self.root / path)
                        files.append({"path": path, "sha256": _hash_file(source),
                            "byteSize": course_stat(source).st_size, "mimeType": _media_mime(source.name)})
            _require(len(files) <= 512, "registered_media_directory_limit")
            request["registryFiles"] = files
        result = subprocess.run(["node", str(helper)],
            input=json.dumps(request, ensure_ascii=False),
            text=True, capture_output=True, timeout=90)
        if result.returncode:
            return {"entries": [], "unresolved": [{"ref": "native-standard-assets",
                "reason": "standard_asset_resolution_failed"}]}
        value = json.loads(result.stdout)
        _require(value.get("schemaVersion") == "mira.course-archive.assets.v1"
                 and isinstance(value.get("entries"), list) and isinstance(value.get("unresolved"), list),
                 "standard_asset_resolver_contract_invalid")
        return value

    def _retained_review_assets(self, snapshot):
        """Index exact review-asset receipts inside this course's owned jobs."""
        from PIL import Image
        assets, ambiguous = {}, set()
        edition = snapshot.metadata.get("editionId")
        if not isinstance(edition, str) or not _ID.fullmatch(edition):
            return assets
        edition_root = self.root / "output/textbook-operator-lessons" / edition
        review_root = edition_root / "review-assets"
        for root in set(snapshot.source_roots):
            try:
                root = self._source_path(root)
                if not root.name.startswith("teaching-") or not root.is_relative_to(edition_root):
                    continue
                job = root / "authoring-job"
                frozen_path, draft = self._source_path(job / "frozen.json"), self._source_path(job / "draft.json")
                frozen = json.loads(course_bytes(frozen_path))
                binding = frozen.get("binding", {})
                _require(binding.get("editionId") == edition and binding.get("nodeId") == root.parent.name
                    and root.name == "teaching-" + str(frozen.get("teachingRevision"))
                    and _hash_file(draft) == frozen.get("draftSha256"), "review_asset_course_unbound")
                for receipt in course_glob(root, "*.json", recursive=True):
                    if not {"asset-receipts", "asset-source-receipts"}.intersection(receipt.parts):
                        continue
                    try:
                        receipt = self._source_path(receipt)
                        _require(course_stat(receipt).st_size <= 1024 * 1024, "review_asset_receipt_invalid")
                        receipt_raw = course_bytes(receipt); value = json.loads(receipt_raw)
                        if value.get("schemaVersion") != "mira.textbook.review-asset-source-receipt.v1":
                            continue
                        ref, checksum = value.get("reviewUrl"), value.get("sourceFileSha256")
                        _require(isinstance(ref, str) and ref.startswith("/review-assets/")
                            and re.fullmatch(r"[a-f0-9]{64}", str(checksum)), "review_asset_receipt_invalid")
                        _safe_relative(ref.removeprefix("/"))
                        source = self._source_path(value["sourceFilePath"])
                        _require(source.is_relative_to(review_root) and source.suffix.lower() == ".png"
                            and ref == "/review-assets/" + source.relative_to(review_root).as_posix()
                            and course_exists(source) and 0 < course_stat(source).st_size <= 32 * 1024 * 1024,
                            "review_asset_source_unbound")
                        raw = course_bytes(source)
                        _require(_sha(raw) == checksum, "review_asset_source_hash_mismatch")
                        with Image.open(BytesIO(raw)) as image:
                            _require(image.format == "PNG", "review_asset_not_png")
                            image.verify()
                        item = {"raw": raw, "sha256": checksum, "byteSize": len(raw), "mimeType": "image/png",
                            "sourceReceipt": {"archivePath": "原稿/" + receipt.relative_to(self.root).as_posix(),
                                              "sha256": _sha(receipt_raw)}}
                        old = assets.get(ref)
                        if old is not None and old["sha256"] != checksum:
                            ambiguous.add(ref)
                            assets.pop(ref, None)
                        if ref not in ambiguous:
                            assets[ref] = item
                    except (CourseArchiveError, OSError, ValueError, KeyError, TypeError, AttributeError):
                        continue
            except (CourseArchiveError, OSError, ValueError, KeyError, TypeError, AttributeError):
                continue
        return assets

    def _recover_review_assets(self, result, sources, *, staging_root):
        """Resolve only the helper's missing controlled refs into private copies."""
        reason = "controlled_public_asset_missing_or_invalid"
        eligible = {item.get("ref") for item in result.get("unresolved", []) if item.get("reason") == reason}
        recovered, entries = set(), []
        for entry in result.get("entries", []):
            ref = entry.get("ref")
            if entry.get("status") == "unresolved" and ref in eligible and ref in sources:
                item = sources[ref]
                staging_root.mkdir(mode=0o700, parents=True, exist_ok=True)
                path = staging_root / ("review-" + item["sha256"] + ".png")
                if not path.exists():
                    _require(not path.is_symlink(), "review_asset_private_copy_invalid")
                    self._write_private(path, item["raw"])
                _require(not path.is_symlink() and course_stat(path).st_size == item["byteSize"]
                    and _hash_file(path) == item["sha256"], "review_asset_private_copy_invalid")
                entry = {**entry, "status": "resolved", "sourcePath": str(path),
                    **{k: item[k] for k in ("sha256", "byteSize", "mimeType", "sourceReceipt")}}
                entry.pop("reason", None); recovered.add(ref)
            entries.append(entry)
        return {**result, "entries": entries, "unresolved": [item for item in result.get("unresolved", [])
            if not (item.get("ref") in recovered and item.get("reason") == reason)]}

    def list_courses(self, conn, *, include_saved=False):
        """List identities without generation, session or DB writes.

        Completed missing-quiz repairs additionally bind their fixed evidence
        so a previously delivered archive can receive the new originals.
        """
        result, published_previews = [], set()
        for key in releases._current_keys(conn, None):
            row = conn.execute("SELECT b.content_key,b.course_id,b.course_version,b.input_json,"
                "JSON_UNQUOTE(JSON_EXTRACT(b.review_json,'$.release.sha256')) AS release_sha256,"
                "b.updated_at AS build_updated_at,c.updated_at AS course_updated_at,"
                "c.title,c.subject,c.grade_code FROM learning_textbook_course_builds b "
                "JOIN learning_courses c ON c.id=b.course_id AND c.version=b.course_version "
                "WHERE b.content_key=?", (key,)).fetchone()
            frozen = releases.parsed(row["input_json"])
            if frozen.get("previewKey"):
                published_previews.add(frozen["previewKey"])
            preview = (conn.execute("SELECT updated_at,result_json,input_json FROM learning_textbook_course_previews WHERE preview_key=?",
                (frozen["previewKey"],)).fetchone() if frozen.get("previewKey") else None)
            # Preserve the previous revision for unaffected completed archives.
            revision = {"buildUpdatedAt": row["build_updated_at"],
                "courseUpdatedAt": row["course_updated_at"], "frozenSha256": _sha(row["input_json"].encode()),
                "releaseSha256": row["release_sha256"],
                "preview": {k: preview[k] for k in ("updated_at", "result_json")} if preview else None}
            repair_revision = self._operator_repair_revision(releases.parsed(preview.get("input_json") or "{}") if preview else {})
            if repair_revision is not None:
                revision["operatorRepairEvidenceSha256"] = repair_revision
            source_revision = _sha(_json(revision))
            result.append({"courseId": row["course_id"], "courseVersion": row["course_version"],
                "contentKey": key, "title": row["title"], "subject": row["subject"],
                "gradeCode": row["grade_code"], "status": "published", "sourceKind": "textbook_release",
                "sourceDigest": row["release_sha256"], "releaseSha256": row["release_sha256"],
                "archiveSourceRevision": source_revision})
        for course in releases._other_published_courses(conn):
            authorities = releases._formal_authorities(conn, course)
            _require(len(authorities) == 1, "formal_publication_binding_missing_or_ambiguous")
            digest = authorities[0]["publication_receipt_hash"]
            revision = conn.execute("SELECT MAX(r.updated_at) AS runtime_updated_at,MAX(a.updated_at) AS audio_updated_at,"
                "MAX(receipt.updated_at) AS receipt_updated_at FROM learning_openmaic_runtime_classrooms r "
                "JOIN learning_formal_qwen_audio_jobs a ON a.runtime_classroom_id=r.id "
                "JOIN learning_curriculum_classroom_item_receipts receipt ON receipt.runtime_classroom_id=r.id "
                "WHERE r.course_id=? AND r.course_version=?", (course["courseId"], course["courseVersion"])).fetchone()
            course_revision = conn.execute("SELECT updated_at FROM learning_courses WHERE id=? AND version=?",
                (course["courseId"], course["courseVersion"])).fetchone()
            result.append({**course, "contentKey": None, "status": "published", "sourceKind": "formal_release",
                           "sourceDigest": digest, "releaseSha256": digest,
                           "archiveSourceRevision": _sha(_json({"authority": dict(authorities[0]),
                               "updates": dict(revision), "course": dict(course_revision)}))})
        if include_saved:
            rows = conn.execute("SELECT preview_key,classroom_id,classroom_sha256,status,input_json,result_json,updated_at "
                "FROM learning_textbook_course_previews WHERE classroom_json IS NOT NULL "
                "AND status IN ('preview_ready','review_required') ORDER BY preview_key").fetchall()
            for row in rows:
                if row["preview_key"] in published_previews:
                    continue
                frozen = releases.parsed(row["input_json"])
                revision = {"classroomSha256": row["classroom_sha256"],
                    "status": row["status"], "updatedAt": row["updated_at"], "input": row["input_json"],
                    "result": row["result_json"]}
                repair_revision = self._operator_repair_revision(frozen)
                if repair_revision is not None:
                    revision["operatorRepairEvidenceSha256"] = repair_revision
                result.append({"courseId": "textbook-preview:" + row["preview_key"],
                    "courseVersion": "saved-" + row["classroom_sha256"][:16], "contentKey": None,
                    "previewKey": row["preview_key"], "classroomId": row["classroom_id"],
                    "sourceDigest": row["classroom_sha256"], "title": frozen.get("lessonTitle", "已保存课件"),
                    "subject": frozen.get("subject"), "gradeCode": frozen.get("gradeCode"),
                    "status": "generated_saved", "reviewStatus": row["status"], "sourceKind": "textbook_preview",
                    "archiveSourceRevision": _sha(_json(revision))})
        return result

    def export_saved_preview(self, conn, *, preview_key, staging_root, release=None):
        """Export a saved/review preview as such, never infer a publication."""
        snapshot, digest = self._saved_preview_snapshot(conn, preview_key)
        return self.export_snapshot(snapshot, staging_root=staging_root, release=release,
            source_kind="textbook_preview", source_digest=digest)

    def _saved_preview_snapshot(self, conn, preview_key):
        _require(isinstance(preview_key, str) and re.fullmatch(r"[a-f0-9]{64}", preview_key),
                 "preview_identity_invalid")
        row = conn.execute("SELECT * FROM learning_textbook_course_previews WHERE preview_key=?",
                           (preview_key,)).fetchone()
        _require(row and row["status"] in {"preview_ready", "review_required"} and row["classroom_json"],
                 "saved_preview_not_found")
        from content.textbook_catalog import digest
        room = releases.parsed(row["classroom_json"])
        _require(digest(room) == row["classroom_sha256"], "preview_original_hash_mismatch")
        frozen = releases.parsed(row["input_json"])
        course = {"subject": frozen["subject"], "grade_code": frozen["gradeCode"]}
        revision = conn.execute("SELECT * FROM learning_textbook_revisions WHERE edition_id=? AND revision_id=?",
            (row["edition_id"], row["revision_id"])).fetchone()
        manifest = releases.parsed(revision["manifest_json"]) if revision else None
        if revision:
            _require(digest(manifest) == revision["manifest_sha256"], "manifest_hash_mismatch")
        snapshot = ArchiveSnapshot(identity={"courseId": "textbook-preview:" + preview_key,
            "courseVersion": "saved-" + row["classroom_sha256"][:16], "contentKey": None,
            "classroomId": row["classroom_id"], "releaseSha256": None},
            metadata={"title": room.get("stage", {}).get("name") or frozen.get("lessonTitle", "已保存课件"),
                "reviewStatus": row["status"], **releases.release_metadata(course, manifest)},
            classroom=room, documents={"数据库/原始预览记录.json": dict(row),
                "原始课堂.json": row["classroom_json"], "冻结创作请求.json": row["input_json"]},
            status="generated_saved")
        if revision:
            snapshot.documents["数据库/教材目录记录.json"] = dict(revision)
        else:
            snapshot.missing_sources.append({"kind": "textbook_manifest", "reason": "bound_manifest_missing"})
        self._textbook_sources(snapshot, frozen, {"textbookBinding": {
            "editionId": row["edition_id"], "nodeId": row["node_id"], "teachingRevision": "saved"}})
        self._add_native_sources(snapshot, row["classroom_id"])
        self._collect_snapshot_media(snapshot, audio_receipts=releases.parsed(row.get("result_json") or "{}").get("audioReceipts", []))
        return snapshot, row["classroom_sha256"]

    def _owned_source_files(self, snapshot):
        files = set(snapshot.source_files)
        for root in snapshot.source_roots:
            root = self._source_path(root)
            _require(course_is_dir(root), "owned_source_root_missing")
            for parent, directories, names in os.walk(root, followlinks=False):
                for name in directories[:]:
                    candidate = Path(parent) / name
                    if _private_runtime_exclusion(candidate):
                        files.add(candidate)
                        directories.remove(name)
                        continue
                    _require(not candidate.is_symlink(), "source_symlink_rejected")
                files.update(Path(parent) / name for name in names)
            # A published parent may have no remaining local directory. Its
            # exact registered original paths still belong to this scope.
            for path in course_glob(root, "*", recursive=True):
                excluded = next((parent for parent in reversed((path, *path.parents))
                    if parent.is_relative_to(root) and _private_runtime_exclusion(parent)), None)
                if excluded is not None:
                    files.add(excluded)
                elif (_credential_file(path) or path.name == ".DS_Store"
                      or path.suffix.lower() in {".lock", ".pid", ".tmp", ".part"}):
                    # Local authoring control can coexist with registered
                    # originals. Retain its omission identity without asking
                    # the remote registry to normalize a forbidden secret path.
                    files.add(path)
                elif course_exists(path):
                    files.add(path)
        return files

    def preflight_course(self, conn, *, course_id, course_version, content_key=None, file_cache=None):
        """Validate all DB metadata and original formats without writing a ZIP.

        Media byte delivery and Native asset resolution still run at export;
        this read-only preflight catches source format/credential issues before
        a large batch allocates staging space. file_cache is per invocation.
        """
        if course_id.startswith("textbook-preview:"):
            snapshot, _ = self._saved_preview_snapshot(conn, course_id.removeprefix("textbook-preview:"))
        else:
            snapshot = self._published_snapshot(conn, course_id, course_version, content_key)
        _require(snapshot.identity["courseId"] == course_id
                 and snapshot.identity["courseVersion"] == course_version, "preflight_identity_mismatch")
        for value in (snapshot.identity, snapshot.metadata, snapshot.classroom, *snapshot.documents.values()):
            _check_public(value)
        counts, failures, excluded, total = {}, [], 0, 0
        sources = self._owned_source_files(snapshot)
        file_cache = file_cache if file_cache is not None else {}
        for source in sorted(sources):
            if _private_runtime_exclusion(source):
                excluded += 1
                continue
            source = self._source_path(source)
            relative = source.relative_to(self.root).as_posix()
            suffix = source.suffix.lower()
            if _credential_file(source) or source.name == ".DS_Store" or suffix in {".lock", ".pid", ".tmp", ".part"}:
                excluded += 1
                continue
            counts[suffix or "<no-extension>"] = counts.get(suffix or "<no-extension>", 0) + 1
            material = snapshot.material_sources.get(relative)
            if material is None and not _supported_source_file(source):
                failures.append({"sourceIdentity": relative, "reason": "original_requires_safe_format_adapter"})
                continue
            info = course_stat(source)
            total += info.st_size
            _require(course_exists(source) and info.st_size <= MAX_FILE_BYTES, "source_file_unavailable_or_oversized")
            identity = (str(source), info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns,
                        releases.canonical(material) if material is not None else None)
            if identity not in file_cache:
                try:
                    if material is not None:
                        validate_material_bytes(course_bytes(source), material["mimeType"],
                            expected_sha256=material.get("sha256"), expected_bytes=material.get("byteSize"))
                    else:
                        self._binary_original_mime(source)
                    if material is None and (_original_suffix(source) == ".json" or _source_text_file(source)):
                        _inspect_original(course_bytes(source), source)
                    file_cache[identity] = None
                except (CourseArchiveError, UnicodeDecodeError, json.JSONDecodeError) as error:
                    file_cache[identity] = str(error) if isinstance(error, CourseArchiveError) else "invalid_original_text_or_json"
            if file_cache[identity]:
                failures.append({"sourceIdentity": relative, "reason": file_cache[identity]})
        return {"courseId": course_id, "courseVersion": course_version,
            "validation": "metadata_and_original_source_formats", "readyForArchive": not failures and not snapshot.missing_sources,
            "sourceFileCount": len(sources), "sourceBytes": total, "extensionCounts": counts,
            "excludedFileCount": excluded, "missingSources": snapshot.missing_sources, "failures": failures}

    def export_native_snapshot(self, snapshot: dict, *, source_kind: str, source_digest: str,
                               staging_root, meta: dict, authoring_binding: dict | None = None):
        """Public event-worker entry point for one immutable saved Native document.

        source_digest is the canonical JSON hash, or the exact UTF-8 sourceRaw
        hash when that original serialization is supplied in meta. No caller
        cookies, database configuration or student session material is accepted.
        """
        _require(isinstance(snapshot, dict) and isinstance(snapshot.get("stage"), dict)
                 and isinstance(snapshot.get("scenes"), list) and snapshot["scenes"],
                 "native_snapshot_shape_invalid")
        _check_public(snapshot)
        _require(isinstance(meta, dict) and all(isinstance(meta.get(k), str) and meta[k]
                 for k in ("courseId", "courseVersion", "title", "subject", "generatedAt")),
                 "native_snapshot_metadata_missing")
        raw = meta.get("sourceRaw")
        if raw is not None:
            _require(isinstance(raw, str) and json.loads(raw) == snapshot
                     and _sha(raw.encode("utf8")) == source_digest, "native_snapshot_source_digest_mismatch")
        else:
            raw = self._native_canonical(snapshot)
            _require(_sha(raw.encode("utf8")) == source_digest,
                     "native_snapshot_source_digest_mismatch")
        stage_id = snapshot["stage"].get("id")
        _require(isinstance(stage_id, str) and _ID.fullmatch(stage_id), "native_stage_identity_invalid")
        identity = {"courseId": meta["courseId"], "courseVersion": meta["courseVersion"],
                    "contentKey": None, "classroomId": stage_id, "releaseSha256": None}
        subject = meta["subject"]
        metadata = {k: meta[k] for k in ("title", "gradeCode", "gradeLabel", "volumeCode", "volumeLabel", "editionLabel",
            "editionId", "schoolSystem", "storageEditionLabel", "storageGradeLabel") if k in meta}
        metadata.update(subjectCode=subject, subjectName=releases.SUBJECT_NAMES.get(subject, "课程" if subject == "course" else subject),
                        generatedAt=meta["generatedAt"])
        metadata["sourceSerialization"] = "exact-capture" if meta.get("sourceRaw") is not None else "producer-canonical-json-verified"
        # Caller/stage labels alone do not establish a textbook binding. Only
        # the matched frozen job and exact local catalog proof below may do so.
        metadata["storageEditionLabel"] = "未绑定教材（历史课件）"
        bound = ArchiveSnapshot(identity=identity, metadata=metadata, classroom=snapshot,
            documents={"Native终态快照.json": raw}, status="generated_saved")
        self._native_authoring_sources(bound, authoring_binding, source_digest=source_digest)
        self._collect_snapshot_media(bound)
        release = {**identity, **({"storageDirectory": meta["storageDirectory"]} if meta.get("storageDirectory") else {})}
        return self.export_snapshot(bound, source_kind=source_kind, source_digest=source_digest,
            staging_root=staging_root, release=release, meta={k: meta[k] for k in ("exportedAt",) if k in meta})

    def export_legacy_classroom(self, classroom_id, *, staging_root, meta=None):
        """Archive one exact legacy whole classroom, including retired versions.

        No publication or student-access inference is made. The calling
        operator supplies any independently established lifecycle metadata.
        """
        _require(isinstance(classroom_id, str) and _ID.fullmatch(classroom_id),
                 "native_stage_identity_invalid")
        directory = self.native_root / "data/classrooms"
        path = (directory / classroom_id / "artifact/classroom.json" if classroom_id.startswith("omclass_")
                else directory / (classroom_id + ".json"))
        path = self._source_path(path)
        _require(course_exists(path) and course_stat(path).st_size <= MAX_FILE_BYTES, "legacy_classroom_source_missing")
        raw = course_bytes(path)
        room = json.loads(raw)
        _require(isinstance(room, dict) and room.get("stage", {}).get("id") == classroom_id
                 and isinstance(room.get("scenes"), list) and room["scenes"], "legacy_classroom_identity_mismatch")
        _check_public(room)
        meta = meta or {}
        _check_public(meta)
        title = room["stage"].get("name") or classroom_id
        subject = meta.get("subject") or room["stage"].get("subject") or "course"
        metadata = {k: meta[k] for k in ("gradeCode", "gradeLabel", "editionLabel", "volumeLabel", "lifecycleStatus", "retired",
            "editionId", "schoolSystem", "storageEditionLabel", "storageGradeLabel") if k in meta}
        if not metadata.get("editionId"):
            metadata["storageEditionLabel"] = "未绑定教材（历史课件）"
        metadata.update(title=title, subjectCode=subject,
                        subjectName=releases.SUBJECT_NAMES.get(subject, "课程" if subject == "course" else subject))
        snapshot = ArchiveSnapshot(identity={"courseId": "native-legacy:" + classroom_id,
            "courseVersion": "saved-original", "contentKey": None,
            "classroomId": classroom_id, "releaseSha256": None}, metadata=metadata,
            classroom=room, documents={"原始课堂.json": raw.decode("utf8")},
            source_files=[path], status="generated_saved")
        if course_is_dir(directory / classroom_id):
            snapshot.source_roots.append(directory / classroom_id)
        self._collect_snapshot_media(snapshot)
        return self.export_snapshot(snapshot, staging_root=staging_root,
            source_kind="native_legacy_file", source_digest=_sha(raw),
            meta={k: meta[k] for k in ("exportedAt",) if k in meta})

    def _collect_snapshot_media(self, bound, *, audio_receipts=None):
        media_pattern = re.compile(r"/api/classroom-media/([A-Za-z0-9_-]+)/(audio|media)/([A-Za-z0-9_.-]+)")
        paths = sorted({m.group(0): m for m in media_pattern.finditer(releases.canonical(bound.classroom))}.values(),
                       key=lambda m: m.group(0))
        manifest = None
        for match in paths:
            _require(".." not in match[3], "native_snapshot_media_path_invalid")
            relative = "openmaic-runtime/.runtime/OpenMAIC/data/classrooms/" + match[1] + (
                "/artifact/" if match[1].startswith("omclass_") else "/") + match[2] + "/" + match[3]
            path = self._source_path(relative)
            if course_exists(path):
                entry = {"sha256": _hash_file(path), "byteSize": course_stat(path).st_size,
                    "mimeType": _media_mime(path.name)}
            else:
                if manifest is None:
                    config = self.media_store.config or CourseStorageConfig.from_env()
                    manifest = {} if config.mode in {"local", "registry"} else self.media_store._manifest(config)
                entry = manifest.get(relative)
                if entry is None and match[2] == "media":
                    recovered = self._retained_material_alias(bound, match)
                    if recovered is not None:
                        media, alias, evidence = recovered
                        bound.media.append(media)
                        bound.recovered_aliases.append(alias)
                        bound.source_files.extend(evidence)
                        continue
                if entry is None and match[2] == "audio" and match[3].endswith(".wav"):
                    recovered = self._native_audio_original(match, audio_receipts=audio_receipts)
                    if recovered is not None:
                        entry, job_path, asset_path = recovered
                        bound.source_files.extend((job_path, asset_path))
                        bound.media.append({"path": match[0], "sourcePath": asset_path.relative_to(self.root).as_posix(),
                            "archiveSourcePath": relative,
                            **{k: entry[k] for k in ("sha256", "byteSize", "mimeType")}})
                        continue
                    recovered = self._retained_audio_alias(bound, match)
                    if recovered is not None:
                        media, alias, evidence = recovered
                        bound.media.append(media)
                        bound.recovered_aliases.append(alias)
                        bound.source_files.extend(evidence)
                        continue
                if entry is None:
                    bound.missing_sources.append({"kind": "native_media", "sourceIdentity": relative,
                                                  "reason": "saved_media_source_missing"})
                    continue
            bound.media.append({"path": match[0], "sourcePath": relative,
                                **{k: entry[k] for k in ("sha256", "byteSize", "mimeType")}})

    def _retained_material_alias(self, bound, match):
        """Recover an owned historical typo only from its exact upload proof.

        Filename hash resemblance never authorizes bytes. A frozen job, saved
        stage, upload intent/receipt and material manifest must agree before a
        derived archive sidecar can map the unchanged original reference.
        """
        named = re.fullmatch(r"material-(mat_[A-Za-z0-9_-]+)-([a-f0-9]{64})\.png", match[3])
        if not named or bound.classroom.get("stage", {}).get("id") != match[1]:
            return None
        material_id = named[1]
        candidates = []
        for root in set(bound.source_roots):
            if not root.name.startswith("teaching-"):
                continue
            job = root / "authoring-job"
            attachments = job / "page-assets-v1"
            if not course_exists(attachments / "manifest.json"):
                continue
            try:
                paths = [self._source_path(p) for p in (job / "frozen.json", job / "draft.json", job / "state.json", attachments / "manifest.json")]
                _require(all(course_exists(p) and course_stat(p).st_size <= 4 * 1024 * 1024 for p in paths), "material_alias_evidence_invalid")
                frozen, draft, state, manifest = [json.loads(course_bytes(p)) for p in paths]
                binding = frozen.get("binding", {})
                _require(all(binding.get(k) for k in ("editionId", "nodeId"))
                    and root.name == "teaching-" + str(frozen.get("teachingRevision"))
                    and _hash_file(paths[1]) == frozen.get("draftSha256")
                    and any(item.get("stageId") == match[1] for item in state.get("savedStages", []) if isinstance(item, dict)),
                    "material_alias_stage_unbound")
                _require(manifest.get("schemaVersion") == "mira.operator.frozen-material-attachments.v1"
                    and manifest.get("baseDraftSha256") == frozen["draftSha256"]
                    and manifest.get("basePayloadSha256") == frozen.get("payloadSha256")
                    and manifest.get("sha256") == _sha(releases.canonical({k: v for k, v in manifest.items() if k != "sha256"}).encode()),
                    "material_alias_manifest_invalid")
                for receipt_path in course_glob(attachments, "*-receipt.json"):
                    receipt_path = self._source_path(receipt_path)
                    _require(course_stat(receipt_path).st_size <= 64 * 1024, "material_alias_evidence_invalid")
                    receipt = json.loads(course_bytes(receipt_path))
                    material = receipt.get("response", {}).get("material", {})
                    if material.get("materialId") != material_id:
                        continue
                    intent_path = self._source_path(receipt_path.with_name(receipt_path.name.removesuffix("-receipt.json") + "-intent.json"))
                    _require(course_exists(intent_path) and course_stat(intent_path).st_size <= 64 * 1024, "material_alias_evidence_invalid")
                    intent_raw = course_bytes(intent_path)
                    intent = json.loads(intent_raw)
                    checksum, size = intent.get("sourceSha256"), intent.get("byteSize")
                    _require(receipt.get("intentSha256") == _sha(intent_raw)
                        and intent.get("sessionId") and intent["sessionId"] == state.get("sessionId")
                        and re.fullmatch(r"[a-f0-9]{64}", str(checksum))
                        and type(size) is int and 0 < size <= 32 * 1024 * 1024
                        and material.get("bytes") == size and material.get("mime") == "image/png",
                        "material_alias_intent_invalid")
                    records = [item for item in manifest.get("assets", []) if isinstance(item, dict) and item.get("assetKey") == intent.get("assetKey")]
                    _require(len(records) == 1 and records[0].get("sha256") == checksum
                        and records[0].get("bytes") == size and records[0].get("mimeType") == "image/png",
                        "material_alias_asset_invalid")
                    source = self._source_path(records[0]["sourcePath"])
                    _require(source.is_relative_to(root) and course_exists(source) and course_stat(source).st_size == size
                        and _hash_file(source) == checksum, "material_alias_source_invalid")
                    with BytesIO(course_bytes(source)) as stream:
                        _require(stream.read(8) == b"\x89PNG\r\n\x1a\n", "material_alias_source_invalid")
                    correct = "openmaic-runtime/.runtime/OpenMAIC/data/classrooms/" + match[1] + "/media/material-" + material_id + "-" + checksum + ".png"
                    evidence = [paths[0], paths[3], intent_path, receipt_path]
                    alias = {"originalReference": match[0], "materialId": material_id,
                        "archivePath": "媒体/" + correct, "sha256": checksum, "byteSize": size, "mimeType": "image/png",
                        "recoveryReason": "historical_material_alias_from_verified_upload_receipt",
                        "evidence": [p.relative_to(self.root).as_posix() for p in evidence]}
                    media = {"path": match[0], "sourcePath": source.relative_to(self.root).as_posix(),
                        "archiveSourcePath": correct, "sha256": checksum, "byteSize": size, "mimeType": "image/png"}
                    candidates.append((media, alias, evidence))
            except (CourseArchiveError, OSError, ValueError, KeyError, TypeError, AttributeError):
                continue
        return candidates[0] if len(candidates) == 1 else None

    def _retained_audio_alias(self, bound, match):
        """Map an old role-game filename through its exact inherited receipt.

        The generated HTML stays unchanged. This is deliberately limited to
        the five existing role cues: a filename, matching hash or nearby stage
        alone never authorizes another classroom's recording.
        """
        if not re.fullmatch(r"(?:speaker-(?:teal|coral)|cue-(?:me|you|he))\.wav", match[3]):
            return None
        from content.textbook_catalog import digest
        from core.errors import ApiError
        from services.textbook_operator_revision_service import load_inheritance
        from services.textbook_preview_audio import core_content

        candidates = []
        for root in set(bound.source_roots):
            try:
                root = self._source_path(root)
                if root != self.native_root / "data/classrooms" / match[1]:
                    continue
                row = bound.documents.get("数据库/原始预览记录.json")
                _require(isinstance(row, dict) and row.get("classroom_id") == match[1]
                    and row.get("status") in {"preview_ready", "review_required"}, "audio_alias_preview_unbound")
                frozen, room = releases.parsed(row["input_json"]), releases.parsed(row["classroom_json"])
                _require(room.get("stage", {}).get("id") == match[1]
                    and digest(room) == row.get("classroom_sha256"), "audio_alias_preview_changed")
                folder = self._source_path(root / "textbook-preview-audio")
                archive = self._source_path(folder / "operator-parent")
                # Preflight every path before the read-only producer validator
                # opens it; its generic loader otherwise resolves symlinks.
                prepared_path = self._source_path(archive / "prepared.json")
                _require(course_exists(prepared_path) and course_stat(prepared_path).st_size <= 4 * 1024**2,
                    "audio_alias_preparation_invalid")
                prepared = json.loads(course_bytes(prepared_path))
                prepared_files = prepared.get("files")
                _require(isinstance(prepared_files, dict) and 0 < len(prepared_files) <= 2048,
                    "audio_alias_preparation_invalid")
                for name, checksum in prepared_files.items():
                    _safe_relative(name)
                    source = self._source_path(archive / name)
                    _require(source.is_relative_to(archive) and course_exists(source)
                        and course_stat(source).st_size <= MAX_FILE_BYTES
                        and re.fullmatch(r"[a-f0-9]{64}", str(checksum)), "audio_alias_preparation_invalid")
                    if not name.startswith(("audio/", "images/")):
                        _require(_hash_file(source) == checksum, "audio_alias_preparation_changed")
                plan_path, proof_path = [self._source_path(p) for p in (folder / "plan.json", archive / "provenance.json")]
                _require(all(course_exists(p) and course_stat(p).st_size <= 4 * 1024**2 for p in (plan_path, proof_path))
                    and not course_is_dir(folder / "parent-audio-restorations"), "audio_alias_proof_invalid")
                plan = json.loads(course_bytes(plan_path))
                context = load_inheritance(folder, plan, frozen=frozen)
                _require(context and context["archive"] == archive
                    and context["provenance"].get("targetClassroomId") == match[1]
                    and context["provenance"].get("targetPreviewKey") == row.get("preview_key")
                    and plan.get("previewKey") == row.get("preview_key")
                    and core_content(context["candidate"]["classroom"]) == core_content(room),
                    "audio_alias_inheritance_unbound")
                parent, candidate = context["parent"], context["candidate"]
                action_id = "review_" + match[3].removesuffix(".wav")
                actions = [(scene, action) for scene in bound.classroom["scenes"]
                    for action in scene.get("actions", []) if action.get("type") == "speech"
                    and action.get("id") == action_id
                    and f"/api/classroom-media/{match[1]}/audio/" in scene.get("content", {}).get("html", "")]
                _require(len(actions) == 1, "audio_alias_scene_unbound")
                scene, action = actions[0]
                segments = [s for s in candidate["inheritedSegments"]
                    if (s.get("sceneId"), s.get("actionId")) == (scene["id"], action_id)]
                entries = [e for e in parent["audit"]["segments"]
                    if (e.get("sceneId"), e.get("actionId")) == (scene["id"], action_id)]
                _require(len(segments) == len(entries) == 1, "audio_alias_segment_ambiguous")
                segment, entry = segments[0], entries[0]
                request, checksum = segment["ttsRequestId"], segment["audioSha256"]
                _require(re.fullmatch(r"tbprev_[a-f0-9]{64}", request)
                    and re.fullmatch(r"[a-f0-9]{64}", checksum)
                    and action.get("audioId") == request
                    and digest(entry) == segment["asrEntrySha256"]
                    and entry.get("ttsRequestId") == request and entry.get("audioSha256") == checksum
                    and _sha(action.get("text", "").strip().encode()) == segment["textSha256"],
                    "audio_alias_segment_changed")
                target_actions = [a for s in room["scenes"] if s.get("id") == scene["id"]
                    for a in s.get("actions", []) if a.get("type") == "speech" and a.get("id") == action_id]
                _require(len(target_actions) == 1 and target_actions[0].get("audioId") == request
                    and target_actions[0].get("text") == action.get("text"), "audio_alias_target_changed")
                receipts = [r for r in parent["receipts"] if r.get("requestId") == request]
                target_receipts = [r for r in releases.parsed(row["result_json"]).get("audioReceipts", [])
                    if r.get("requestId") == request]
                _require(len(receipts) == len(target_receipts) == 1
                    and digest(receipts[0]) == segment["ttsReceiptSha256"]
                    and all(r.get("status") == "succeeded" and r.get("audioSha256") == checksum
                        and r.get("mimeType") == "audio/wav" for r in (*receipts, *target_receipts)),
                    "audio_alias_receipt_invalid")
                job_path = self._source_path(self.native_root / "data/formal-audio/jobs/tts" / (_sha(request.encode()) + ".json"))
                _require(course_exists(job_path) and course_stat(job_path).st_size <= 1024**2, "audio_alias_job_missing")
                job = json.loads(course_bytes(job_path))
                size = job.get("sizeBytes")
                _require(job.get("requestId") == request and job.get("classroomId") == parent["preview"]["classroom_id"]
                    and job.get("state") == "succeeded" and job.get("kind") == "tts"
                    and job.get("mimeType") == "audio/wav" and job.get("audioSha256") == checksum
                    and type(size) is int and 0 < size <= 32 * 1024**2, "audio_alias_job_invalid")
                source = self._source_path(archive / "audio" / (request + ".wav"))
                _require(prepared_files.get("audio/" + request + ".wav") == checksum
                    and course_stat(source).st_size == size and _hash_file(source) == checksum, "audio_alias_bytes_changed")
                names = ("prepared.json", "parent.json", "candidate.json", "input.json", "source.json",
                    "source-plan.json", "source-receipts.json", "source-audit.json", "provenance.json",
                    "audio/" + request + ".wav", "asr/" + segment["asrRequestId"] + ".json")
                evidence = [self._source_path(archive / name) for name in names] + [plan_path, job_path]
                hashes = {p.relative_to(self.root).as_posix(): _hash_file(p) for p in evidence}
                correct = f"openmaic-runtime/.runtime/OpenMAIC/data/classrooms/{match[1]}/audio/{request}.wav"
                alias = {"originalReference": match[0], "archivePath": "媒体/" + correct,
                    "sha256": checksum, "byteSize": size, "mimeType": "audio/wav",
                    "sceneId": scene["id"], "actionId": action_id, "ttsRequestId": request,
                    "recoveryReason": "historical_audio_alias_from_verified_inherited_receipt",
                    "evidence": list(hashes), "evidenceSha256": hashes}
                media = {"path": match[0], "sourcePath": source.relative_to(self.root).as_posix(),
                    "archiveSourcePath": correct, "sha256": checksum, "byteSize": size, "mimeType": "audio/wav"}
                candidates.append((media, alias, evidence))
            except (CourseArchiveError, ApiError, OSError, ValueError, KeyError, TypeError, AttributeError):
                continue
        return candidates[0] if len(candidates) == 1 else None

    def _native_audio_original(self, match, *, audio_receipts=None):
        """Recover an exact old alias from its retained, successful paid receipt.

        No provider API is called. The request owns one hashed job record and
        that record names one bounded local asset. A different encoding or a
        coincidentally similar narration can never satisfy this byte contract.
        """
        request_id = match[3].removesuffix(".wav")
        if not re.fullmatch(r"[A-Za-z0-9_-]+", request_id):
            return None
        audio_root = self.native_root / "data/formal-audio"
        job_path = audio_root / "jobs/tts" / (_sha(request_id.encode("utf8")) + ".json")
        if not course_exists(job_path):
            return None
        job_path = self._source_path(job_path)
        job = json.loads(course_bytes(job_path))
        if not (job.get("requestId") == request_id and job.get("classroomId") == match[1]
                and job.get("state") == "succeeded" and job.get("kind") == "tts"
                and re.fullmatch(r"[a-f0-9]{64}", str(job.get("audioSha256", "")))
                and isinstance(job.get("assetFileName"), str)
                and re.fullmatch(r"[A-Za-z0-9_-]+\.wav", job["assetFileName"])
                and type(job.get("sizeBytes")) is int and 0 < job["sizeBytes"] <= 32 * 1024 * 1024
                and job.get("mimeType") == "audio/wav"):
            return None
        if audio_receipts is not None:
            receipts = [r for r in audio_receipts if r.get("requestId") == request_id]
            if not (len(receipts) == 1 and receipts[0].get("status") == "succeeded"
                    and receipts[0].get("audioSha256") == job["audioSha256"]
                    and receipts[0].get("mimeType") == "audio/wav"):
                return None
        asset = self._source_path(audio_root / "assets" / job["assetFileName"])
        if not (course_exists(asset) and course_stat(asset).st_size == job["sizeBytes"]
                and _hash_file(asset) == job["audioSha256"]):
            return None
        return {"sha256": job["audioSha256"], "byteSize": job["sizeBytes"], "mimeType": "audio/wav"}, job_path, asset

    @staticmethod
    def _native_canonical(snapshot):
        # Use the producer's JavaScript number and UTF-16 key serialization.
        # Python JSON differs for 1e-7, integral floats and astral object keys.
        code = r"""let s='';process.stdin.setEncoding('utf8');process.stdin.on('data',v=>s+=v);process.stdin.on('end',()=>{const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,sort(v)])):x;process.stdout.write(JSON.stringify(sort(JSON.parse(s))));});"""
        result = subprocess.run(["node", "-e", code], input=releases.canonical(snapshot),
                                text=True, capture_output=True, timeout=15)
        _require(result.returncode == 0 and isinstance(json.loads(result.stdout), dict),
                 "native_snapshot_digest_unavailable")
        return result.stdout

    @classmethod
    def _native_digest(cls, snapshot):
        return _sha(cls._native_canonical(snapshot).encode("utf8"))

    def export_course(self, conn, *, course_id, course_version, staging_root,
                      content_key=None, release=None, source_adapter=None):
        """Read an already-published authority, then export; no commit or upload.

        release may be the existing dated inventory entry: storageDirectory is
        preserved exactly. The caller owns a READ ONLY consistent DB snapshot.
        Future saved-but-unpublished adapters use status='generated_saved' and
        explicitly state which review/publication artifacts are not applicable.
        """
        _require(all(isinstance(x, str) and x and len(x) <= 255 for x in
                     (course_id, course_version)), "course_identity_invalid")
        if source_adapter is None and course_id.startswith("textbook-preview:"):
            snapshot, source_digest = self._saved_preview_snapshot(
                conn, course_id.removeprefix("textbook-preview:"))
            _require(snapshot.identity.get("courseId") == course_id
                     and snapshot.identity.get("courseVersion") == course_version,
                     "saved_preview_version_mismatch")
            return self.export_snapshot(snapshot, staging_root=staging_root, release=release,
                source_kind="textbook_preview", source_digest=source_digest)
        snapshot = (source_adapter(conn, course_id=course_id, course_version=course_version,
                                   content_key=content_key) if source_adapter else
                    self._published_snapshot(conn, course_id, course_version, content_key))
        _require(isinstance(snapshot, ArchiveSnapshot)
                 and snapshot.identity.get("courseId") == course_id
                 and snapshot.identity.get("courseVersion") == course_version,
                 "source_adapter_identity_mismatch")
        if release is None and snapshot.status == "published":
            release = self._dated_release(snapshot.identity)
        source = ({"source_kind": "textbook_release" if snapshot.identity.get("contentKey") else "formal_release",
                   "source_digest": snapshot.identity["releaseSha256"]} if snapshot.status == "published" else {})
        return self.export_snapshot(snapshot, staging_root=staging_root, release=release, **source)

    def _dated_release(self, identity):
        """Reuse an existing frozen name; verified new releases derive a name."""
        config = self.media_store.config or CourseStorageConfig.from_env()
        if config.mode == "registry":
            from repositories.course_storage_repository import storage_id_for
            store = CourseFileStore(config=config, project_root=self.root)
            storage_id = storage_id_for(config.endpoint, config.bucket, config.region)
            scopes = store.repository.find_scopes(storage_id=storage_id,
                course_id=identity["courseId"], course_version=identity["courseVersion"])
            if not scopes:
                return None
            matching = [s for s in scopes if s["metadata"].get("sourceDigest") == identity.get("releaseSha256")]
            _require(bool(matching), "published_storage_directory_not_bound")
            directories = set()
            for scope in matching:
                directory = scope["metadata"].get("storageDirectory")
                if directory is not None:
                    _safe_relative(directory)
                    directories.add(directory)
            _require(len(directories) == 1, "published_storage_directory_not_bound")
            return {**identity, "storageDirectory": directories.pop()}
        source = Path(config.manifest_path) if config.manifest_path else self.root / "backend/data/course-storage/active-manifest.json"
        if not course_exists(source):
            _require(config.mode == "local", "published_storage_directory_manifest_missing")
            return None
        _require(not source.is_symlink() and course_stat(source).st_size <= 64 * 1024 * 1024,
                 "published_storage_directory_manifest_invalid")
        try:
            # A new course may be absent; an invalid active manifest may not be
            # mistaken for that case. Reuse the media adapter's validation.
            CourseMediaObjectStore._manifest(replace(config, manifest_path=str(source)))
            manifest = json.loads(course_bytes(source))
        except (OSError, ValueError, TypeError):
            raise CourseArchiveError("published_storage_directory_manifest_invalid") from None
        entries = manifest.get("releases", [])
        _require(isinstance(entries, list) and all(isinstance(r, dict)
            and all(isinstance(r.get(k), str) and r[k] for k in ("courseId", "courseVersion", "releaseSha256"))
            and re.fullmatch(r"[a-f0-9]{64}", r["releaseSha256"])
            for r in entries), "published_storage_directory_manifest_invalid")
        matching = [r for r in entries if all(r.get(k) == identity.get(k) for k in ("courseId", "courseVersion"))]
        if not matching:
            # export_course reaches this only after its published source adapter
            # has verified the release. No publication gate is bypassed here.
            return None
        _require(len(matching) == 1 and matching[0]["releaseSha256"] == identity.get("releaseSha256")
                 and all(k not in matching[0] or matching[0][k] == identity.get(k) for k in ("classroomId", "contentKey"))
                 and isinstance(matching[0].get("storageDirectory"), str) and matching[0]["storageDirectory"].strip(),
                 "published_storage_directory_not_bound")
        return matching[0]

    def _published_snapshot(self, conn, course_id, course_version, content_key):
        rows = conn.execute("SELECT content_key FROM learning_textbook_course_builds "
            "WHERE course_id=? AND course_version=? AND status='published'",
            (course_id, course_version)).fetchall()
        if content_key:
            rows = [row for row in rows if row["content_key"] == content_key]
            _require(len(rows) == 1, "published_content_key_not_found")
        if rows:
            _require(len(rows) == 1, "published_course_binding_ambiguous")
            return self._textbook_snapshot(conn, rows[0]["content_key"])
        _require(content_key is None, "published_content_key_not_found")
        return self._formal_snapshot(conn, course_id, course_version)

    @staticmethod
    def _validate_light_release(frozen):
        _require("previewKey" not in frozen, "light_release_preview_conflict")
        light = frozen.get("coursewareLight")
        _require(isinstance(light, dict) and set(light) == {
            "schemaVersion", "source", "gates", "confirmation", "evidence"}
            and light.get("schemaVersion") in {
                "mira.courseware.light-release.v1", "mira.courseware.light-release.v2",
                "mira.courseware.light-release.v3", ADJUDICATED_LIGHT_SCHEMA},
            "light_release_schema_invalid")
        source = light.get("source")
        _require(isinstance(source, dict) and set(source) == {"stageId", "bodySha256"}
            and isinstance(source.get("stageId"), str) and _ID.fullmatch(source["stageId"])
            and isinstance(source.get("bodySha256"), str)
            and re.fullmatch(r"[a-f0-9]{64}", source["bodySha256"]), "light_release_source_invalid")
        _require(isinstance(light.get("gates"), dict), "light_release_gates_invalid")
        confirmation = light.get("confirmation")
        _require(isinstance(confirmation, dict) and set(confirmation) == {
            "userQuote", "confirmedAt", "confirmedBy"}
            and isinstance(confirmation.get("userQuote"), str)
            and isinstance(confirmation.get("confirmedAt"), str)
            and confirmation.get("confirmedBy") == "owner", "light_release_confirmation_invalid")
        evidence = light.get("evidence")
        evidence_keys = {"notesSha256", "briefSha256", "receiptSha256", "verificationSha256"}
        if light["schemaVersion"] in {
                "mira.courseware.light-release.v2", "mira.courseware.light-release.v3", ADJUDICATED_LIGHT_SCHEMA}:
            evidence_keys.add("playReceiptSha256")
        if light["schemaVersion"] == "mira.courseware.light-release.v3":
            evidence_keys.add("waiverSha256")
        elif light["schemaVersion"] == ADJUDICATED_LIGHT_SCHEMA:
            evidence_keys.update(OWNER_DECISION_EVIDENCE_KEYS)
        _require(isinstance(evidence, dict) and set(evidence) == evidence_keys
            and all(isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}", value)
                    for value in evidence.values()), "light_release_evidence_invalid")
        if light["schemaVersion"] == ADJUDICATED_LIGHT_SCHEMA:
            try:
                validate_frozen_owner_adjudication(frozen)
            except (KeyError, TypeError, ValueError) as exc:
                raise CourseArchiveError("light_release_owner_decisions_invalid") from exc

    def _textbook_snapshot(self, conn, key):
        build, course, release, manifest = releases._validated_release(conn, key)
        # A review whose audio evidence was split out (migration 105) is packed whole, byte
        # for byte as it was stored before the split. A package then never depends on the
        # evidence table, and re-exporting such a course leaves every file digest unchanged.
        build = {**build, "review_json": restore_review_text(build["review_json"])}
        frozen = releases.parsed(build["input_json"])
        documents = {"数据库/课程记录.json": dict(course), "数据库/教材构建记录.json": dict(build),
                     "教材目录.json": manifest, "冻结发布请求.json": build["input_json"],
                     "审核与发布记录.json": build["review_json"], "发布记录.json": release}
        snapshot = ArchiveSnapshot(
            identity={"courseId": course["id"], "courseVersion": course["version"],
                      "contentKey": key, "classroomId": release["classroomId"],
                      "releaseSha256": release["sha256"]},
            metadata={"title": course["title"], **releases.release_metadata(course, manifest)},
            classroom=release["classroom"], documents=documents,
            media=releases.delivery_media(release))
        preview_key = frozen.get("previewKey")
        if "coursewareLight" in frozen:
            self._validate_light_release(frozen)
        elif preview_key:
            preview = conn.execute("SELECT * FROM learning_textbook_course_previews WHERE preview_key=?",
                                   (preview_key,)).fetchone()
            if not preview:
                snapshot.missing_sources.append({"kind": "preview", "reason": "bound_preview_missing"})
            else:
                original = releases.parsed(preview["classroom_json"])
                from content.textbook_catalog import digest
                _require(digest(original) == preview["classroom_sha256"] == frozen["sourceSha256"],
                         "preview_original_hash_mismatch")
                documents["数据库/原始预览记录.json"] = dict(preview)
                documents["原始课堂.json"] = preview["classroom_json"]
                original_input = releases.parsed(preview["input_json"])
                self._textbook_sources(snapshot, original_input, frozen)
                stage_id = preview["classroom_id"]
                self._add_native_sources(snapshot, stage_id)
        else:
            # Private batch activities are owned by their exact frozen task ID
            # and hash, not by an output directory name alone.
            task_id = frozen.get("taskId")
            candidates = []
            if isinstance(task_id, str) and re.fullmatch(r"[a-f0-9]{64}", task_id):
                for path in course_glob(self.root / "output", "**/" + task_id + "/input.json"):
                    if path.is_symlink():
                        continue
                    original = json.loads(course_bytes(path))
                    if (original.get("taskId") == task_id and original.get("inputSha256") == frozen.get("sourceInputSha256")):
                        candidates.append(path.parent)
            if candidates:
                # Prepared and compiled copies with the same frozen input hash
                # are independently owned originals, not conflicting authority.
                snapshot.source_roots.extend(candidates)
            else:
                snapshot.missing_sources.append({"kind": "authoring", "reason": "exact_batch_source_missing_or_ambiguous"})
        return snapshot

    def _textbook_sources(self, snapshot, original_input, frozen):
        binding = frozen["textbookBinding"]
        authoring = original_input.get("authoring", {})
        session, stage = authoring.get("sessionId"), authoring.get("stageId")
        if session and stage:
            self._add_course_materials(snapshot, stage_id=stage, session_id=session)
            self._add_operator_repairs(snapshot, session, stage)
        if isinstance(session, str) and isinstance(stage, str) and _ID.fullmatch(stage):
            # Complete-scene review is immutable evidence owned by this frozen
            # authoring session and stage, separate from exported classroom data.
            review_root = self.native_root / "data/textbook-current-review-revisions" / _sha(session.encode()) / stage
            if course_is_dir(review_root):
                snapshot.source_roots.append(review_root)
        review_path = original_input.get("sourceScope", {}).get("localReviewPath")
        if review_path:
            path = self._source_path(review_path)
            # This exact stored source-review reference owns its sources dir;
            # the adjacent job needs an independent frozen binding check.
            if course_exists(path):
                snapshot.source_roots.append(path.parent)
            else:
                snapshot.missing_sources.append({"kind": "source_review", "reason": "bound_source_review_missing"})
            teaching = path.parent.parent
            job = teaching / "authoring-job"
            job_frozen = job / "frozen.json"
            if course_exists(job_frozen):
                value = json.loads(course_bytes(job_frozen))
                b = value.get("binding", {})
                _require(b.get("editionId") == binding["editionId"]
                         and b.get("nodeId") == binding["nodeId"]
                         and teaching.name == "teaching-" + str(value.get("teachingRevision")),
                         "authoring_original_binding_mismatch")
                # A later publication revision keeps its original authoring
                # version. Own exactly that frozen teaching directory, including
                # its attachments and repair receipts, never sibling versions.
                snapshot.source_roots.append(teaching)
                self._add_authoring_stage(snapshot, original_input)
                return
        stage_id = original_input.get("authoring", {}).get("stageId")
        if stage_id:
            matches = []
            for job, job_frozen, state in self._workbench_jobs():
                b = job_frozen.get("binding", {})
                if (b.get("editionId") == binding["editionId"]
                        and b.get("nodeId") == binding["nodeId"]
                        and any(s.get("stageId") == stage_id for s in state.get("savedStages", []))):
                    matches.append(job.parent)
            self._require_unavailable_jobs_unowned(stage_id)
            snapshot.source_roots.extend(matches)
            self._add_authoring_stage(snapshot, original_input)
        # Legacy native imports have their request/page plan in the raw frozen
        # preview input and their saved classroom in Native JSON/PG. A workbench
        # job that never existed is not manufactured as an expected artifact.

    def _workbench_jobs(self, *, refresh=False, session_id=None):
        if refresh:
            self._workbench_index = None
        if self._workbench_index is None:
            index, unavailable = [], []
            for path in course_glob(self.root / "output", "**/authoring-job/frozen.json"):
                path = self._source_path(path)
                try:
                    job = self._workbench_job(path, session_id=session_id)
                except CourseFileStorageError:
                    # Storage cannot return this job's registered originals
                    # (for example its backing archive object was deleted).
                    # Set it aside instead of failing every other saved
                    # classroom; callers still refuse a stage it may own.
                    unavailable.append((path.parent, self._workbench_state(path.parent)))
                    continue
                if job is not None:
                    index.append(job)
            self._workbench_index, self._workbench_unavailable = index, unavailable
        return self._workbench_index

    def _workbench_job(self, path, *, session_id=None):
        value = json.loads(course_bytes(path))
        draft = path.parent / "draft.json"
        state = path.parent / "state.json"
        if not course_exists(state):
            return None
        state_value = json.loads(course_bytes(self._source_path(state)))
        valid = course_exists(draft)
        if valid:
            raw = course_bytes(self._source_path(draft))
            draft_value = json.loads(raw)
            valid = (_sha(raw) == value.get("draftSha256")
                and path.parent.parent.name == "teaching-" + str(value.get("teachingRevision"))
                and (not value.get("draftCanonicalSha256") or _sha(releases.canonical(draft_value).encode()) == value["draftCanonicalSha256"])
                and (not value.get("requestSha256") or _sha(draft_value.get("request", "").encode()) == value["requestSha256"]))
        if session_id and state_value.get("sessionId") == session_id:
            _require(valid, "native_authoring_original_integrity_mismatch")
        return (path.parent, value, state_value) if valid else None

    def _workbench_state(self, job):
        """Ownership evidence of a set-aside job: {} without state, None if unreadable."""
        state = job / "state.json"
        try:
            if not course_exists(state):
                return {}
            value = json.loads(course_bytes(self._source_path(state)))
        except (CourseFileStorageError, CourseArchiveError, OSError, ValueError):
            return None
        return value if isinstance(value, dict) else None

    def _require_unavailable_jobs_unowned(self, stage_id, session_id=None):
        """Refuse a stage that a set-aside (unreadable) workbench job may own.

        The same ownership rule as the readable scan applies: an authoring
        binding matches its session, otherwise the saved stage list. Missing
        or malformed ownership evidence counts as a possible owner.
        """
        for _, state in getattr(self, "_workbench_unavailable", ()):
            saved = state.get("savedStages", []) if isinstance(state, dict) else None
            if not isinstance(saved, list):
                owner = True
            elif session_id:
                owner = state.get("sessionId") == session_id
            else:
                owner = any(isinstance(item, dict) and item.get("stageId") == stage_id for item in saved)
            _require(not owner, "native_authoring_original_unavailable")

    def _native_authoring_sources(self, snapshot, binding, *, source_digest=None):
        """Bind private control identity to exact frozen originals, never export it."""
        session_id = None
        if binding is not None:
            _require(isinstance(binding, dict) and set(binding) == {"sessionId"}
                     and isinstance(binding["sessionId"], str)
                     and 0 < len(binding["sessionId"]) <= 255
                     and _ID.fullmatch(binding["sessionId"]), "native_authoring_binding_invalid")
            session_id = binding["sessionId"]
        stage_id = snapshot.identity["classroomId"]
        def matches(jobs):
            return [(job, frozen, state) for job, frozen, state in jobs
                if (state.get("sessionId") == session_id if session_id else
                    any(item.get("stageId") == stage_id for item in state.get("savedStages", []) if isinstance(item, dict)))]
        jobs = self._workbench_jobs(refresh=bool(session_id), session_id=session_id)
        owned = matches(jobs)
        if not owned and not session_id:
            owned = matches(self._workbench_jobs(refresh=True))
        self._require_unavailable_jobs_unowned(stage_id, session_id)
        repair_sessions = {session_id} if session_id else {state.get("sessionId") for _, _, state in owned}
        for repair_session in sorted(s for s in repair_sessions if isinstance(s, str)):
            self._add_operator_repairs(snapshot, repair_session, stage_id)
        self._add_course_materials(snapshot, stage_id=stage_id, session_id=session_id,
                                   source_digest=source_digest)
        # No Backend job means this was authored directly in Native. Its
        # captured outline/scenes are its originals; do not invent a missing job.
        if not owned:
            return
        _require(len({_sha(_json(frozen)) for _, frozen, _ in owned}) == 1,
                 "native_authoring_binding_ambiguous")
        for job, frozen, _ in owned:
            snapshot.source_roots.append(job.parent)
            # Mutable authoring-session control is not the frozen lesson. Keep
            # it local and explain its omission without publishing its values.
            snapshot.private_source_files.append(job / "state.json")
            self._native_textbook_metadata(snapshot, frozen)

    _OPERATOR_REPAIRS = {
        "textbook-missing-locked-quiz-repairs": "missing-locked-quiz",
        "textbook-rejected-quiz-locked-question-reviews": "rejected-quiz-locked-question-review",
        "textbook-saved-scene-repairs": "saved-scene-html-repair",
    }

    def _repair_receipts(self, session, stage, directory):
        _require(isinstance(session, str) and 0 < len(session) <= 255 and _ID.fullmatch(session)
                 and isinstance(stage, str) and 0 < len(stage) <= 255 and stage not in {".", ".."}
                 and _ID.fullmatch(stage),
                 "operator_repair_identity_invalid")
        root = self.native_root / "data" / directory / _sha(session.encode()) / stage
        paths = sorted(course_glob(root, "*/receipt.json"))
        _require(len(paths) <= 256, "operator_repair_count_exceeded")
        return [self._source_path(p) for p in paths]

    def _operator_repair_revision(self, original_input):
        """Only the new missing-quiz schema invalidates an old completed job.

        Other existing courses retain their exact previous catalog revision;
        their next normal export still collects all supported repair evidence.
        """
        authoring = original_input.get("authoring", {})
        session, stage = authoring.get("sessionId"), authoring.get("stageId")
        if not session or not stage:
            return None
        receipts = self._repair_receipts(session, stage, "textbook-missing-locked-quiz-repairs")
        if not receipts:
            return None
        evidence = self._operator_repair_inventory(session, stage)
        return _sha(_json(evidence))

    def _operator_repair_inventory(self, session, stage):
        """Capture completed exact-session evidence, including immutable originals.

        Enumerate three precise prefixes, never the Native data tree. Registered
        files use the same remote-first readers as every other course original.
        No receipt means an unfinished intent and is deliberately not selected.
        """
        receipts = [(directory, p) for directory in self._OPERATOR_REPAIRS
                    for p in self._repair_receipts(session, stage, directory)]
        files = {}
        # The textbook producer sorts Unicode code points and renders object
        # members itself (JSON.stringify alone reorders numeric-looking keys).
        def digest(parsed):
            code = r"""let s='';process.stdin.setEncoding('utf8');process.stdin.on('data',v=>s+=v);process.stdin.on('end',()=>{const cmp=(a,b)=>{a=Array.from(a,c=>c.codePointAt(0));b=Array.from(b,c=>c.codePointAt(0));for(let i=0;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return a[i]-b[i];return a.length-b.length;};const c=x=>Array.isArray(x)?'['+x.map(c).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort(cmp).map(k=>JSON.stringify(k)+':'+c(x[k])).join(',')+'}':JSON.stringify(x);process.stdout.write(c(JSON.parse(s)));});"""
            result = subprocess.run(["node", "-e", code], input=releases.canonical(parsed),
                                    text=True, capture_output=True, timeout=15)
            _require(result.returncode == 0, "operator_repair_digest_unavailable")
            return _sha(result.stdout.encode())

        def read(path, *, checksum=None, limit=64 * 1024 * 1024):
            path = self._source_path(path)
            _require(course_exists(path) and 0 < course_stat(path).st_size <= limit,
                     "operator_repair_source_missing_or_oversized")
            raw = course_bytes(path)
            _require(0 < len(raw) <= limit and (checksum is None or _sha(raw) == checksum),
                     "operator_repair_source_hash_mismatch")
            files[path.relative_to(self.root).as_posix()] = _sha(raw)
            return raw

        def parse(raw):
            _require(isinstance(raw, (bytes, str)), "operator_repair_json_invalid")
            try:
                parsed = json.loads(raw)
            except (ValueError, UnicodeError) as error:
                raise CourseArchiveError("operator_repair_json_invalid") from error
            _require(isinstance(parsed, dict), "operator_repair_json_invalid")
            return parsed

        def value(path, *, checksum=None):
            return parse(read(path, checksum=checksum))

        def sealed(parsed):
            _require(isinstance(parsed, dict), "operator_repair_seal_invalid")
            checksum = parsed.get("sha256")
            _require(re.fullmatch(r"[a-f0-9]{64}", str(checksum))
                     and digest({k: v for k, v in parsed.items() if k != "sha256"}) == checksum,
                     "operator_repair_seal_invalid")
            return parsed

        if not receipts:
            return {"sessionId": session, "stageId": stage, "files": {}, "receipts": []}
        candidate_path = self.native_root / "data/classrooms" / stage / "textbook-authoring-candidate.json"
        candidate = sealed(value(candidate_path))
        contract = candidate.get("frozenContract", {})
        _require(isinstance(contract, dict) and contract.get("schemaVersion") == "mira.frozen-textbook-scene-authoring.v1"
                 and isinstance(contract.get("contract"), dict) and digest(contract["contract"]) == contract.get("sha256"),
                 "operator_repair_contract_invalid")
        _require(candidate.get("schemaVersion") == "mira.textbook.authoring-candidate.v1"
                 and candidate.get("sessionId") == session and candidate.get("stageId") == stage
                 and candidate.get("status") == "author_candidate"
                 and candidate.get("verification") == "static_contract_only_not_play_or_semantic_review",
                 "operator_repair_candidate_unbound")
        # The mutable current ledger establishes ownership, but is already
        # captured by the stage adapter and is not immutable repair evidence.
        files.pop(candidate_path.relative_to(self.root).as_posix())
        completed = []
        for directory, receipt_path in receipts:
            plan = sealed(value(receipt_path.parent / "intent.json"))
            receipt = sealed(value(receipt_path))
            schema = "mira.textbook." + self._OPERATOR_REPAIRS[directory]
            _require(plan.get("schemaVersion") == schema + "-plan.v1"
                     and receipt.get("schemaVersion") == schema + "-receipt.v1"
                     and receipt_path.parent.name == plan["sha256"]
                     and receipt.get("planSha256") == plan["sha256"]
                     and all(p.get("sessionId") == session and p.get("stageId") == stage for p in (plan, receipt))
                     and plan.get("contractSha256") == contract["sha256"]
                     and receipt.get("status") == "static_candidate_accepted"
                     and receipt.get("providerCalls") == 0
                     and all(p.get("verification") == "static_only_not_play_audio_or_publication" for p in (plan, receipt)),
                     "operator_repair_receipt_unbound")
            scene_sha = plan.get("sceneSha256", plan.get("revisedSceneSha256"))
            _require(all(re.fullmatch(r"[a-f0-9]{64}", str(plan.get(k))) for k in
                         ("beforeDocumentSha256", "afterDocumentSha256", "beforeCandidateSha256", "afterCandidateSha256"))
                     and re.fullmatch(r"[a-f0-9]{64}", str(scene_sha))
                     and receipt.get("sceneId") == plan.get("sceneId")
                     and receipt.get("sceneSha256") == scene_sha
                     and receipt.get("documentSha256") == plan["afterDocumentSha256"]
                     and receipt.get("candidateSha256") == plan["afterCandidateSha256"],
                     "operator_repair_result_mismatch")
            inputs = plan.get("input", {})
            _require(isinstance(inputs, dict) and isinstance(inputs.get("jobDir"), str), "operator_repair_input_invalid")
            job = self._source_path(inputs.get("jobDir", ""))
            _require(job.is_relative_to(self.root / "output") and job.name == "authoring-job"
                     and job.parent.name.startswith("teaching-"), "operator_repair_job_unbound")
            frozen = value(job / "frozen.json")
            _require(frozen.get("sceneContract") == contract, "operator_repair_job_unbound")

            def original(field, checksum_field):
                _require(isinstance(inputs.get(field), str), "operator_repair_original_unbound")
                path = self._source_path(inputs.get(field, ""))
                checksum = inputs.get(checksum_field)
                _require(path.is_relative_to(job.parent) and re.fullmatch(r"[a-f0-9]{64}", str(checksum)),
                         "operator_repair_original_unbound")
                return read(path, checksum=checksum)

            if directory == "textbook-missing-locked-quiz-repairs":
                before = value(receipt_path.parent / "original-document.json")
                ledger = sealed(value(receipt_path.parent / "original-candidate.json"))
                _require(digest(before) == plan["beforeDocumentSha256"]
                         and before.get("stage", {}).get("id") == stage
                         and ledger["sha256"] == plan["beforeCandidateSha256"]
                         and ledger.get("sessionId") == session and ledger.get("stageId") == stage
                         and ledger.get("frozenContract") == contract
                         and inputs.get("stageId") == stage
                         and inputs.get("expectedCurrentDocumentSha256") == plan["beforeDocumentSha256"]
                         and inputs.get("expectedCurrentCandidateSha256") == plan["beforeCandidateSha256"]
                         and plan.get("assetProvenance") == receipt.get("assetProvenance") == "operator_deterministic_png",
                         "operator_repair_original_mismatch")
                assets = inputs.get("assets")
                _require(isinstance(assets, list) and len(assets) <= 128, "operator_repair_assets_invalid")
                from PIL import Image
                for asset in assets:
                    _require(isinstance(asset, dict) and re.fullmatch(r"[a-f0-9]{64}", str(asset.get("sha256")))
                             and isinstance(asset.get("src"), str)
                             and re.fullmatch(r"/api/classroom-media/" + re.escape(stage) + r"/media/[A-Za-z0-9_.-]+\.png", asset["src"]),
                             "operator_repair_assets_invalid")
                    raw = read(receipt_path.parent / (asset["sha256"] + ".png"), checksum=asset["sha256"], limit=32 * 1024 * 1024)
                    validate_material_bytes(raw, "image/png")
                    try:
                        with Image.open(BytesIO(raw)) as image:
                            _require(type(asset.get("width")) is int and type(asset.get("height")) is int
                                     and image.size == (asset["width"], asset["height"])
                                     and image.width * image.height <= 40_000_000, "operator_repair_asset_dimensions_invalid")
                            image.load()
                    except OSError as error:
                        raise CourseArchiveError("operator_repair_asset_decode_invalid") from error
            elif directory == "textbook-rejected-quiz-locked-question-reviews":
                _require(isinstance(inputs.get("archivePath"), str), "operator_repair_rejection_unbound")
                archive = self._source_path(inputs.get("archivePath", ""))
                checksum = inputs.get("archiveSha256")
                expected = self.native_root / "data/textbook-rejected-scenes" / _sha(session.encode()) / stage / (str(checksum) + ".json")
                _require(re.fullmatch(r"[a-f0-9]{64}", str(checksum))
                         and archive == expected and receipt.get("archiveSha256") == checksum,
                         "operator_repair_rejection_unbound")
                rejected = value(archive, checksum=checksum)
                old_scene = parse(rejected.get("sceneCanonicalJson", "null"))
                new_scene = parse(original("revisedScenePath", "revisedSceneSha256"))
                review = sealed(plan.get("lockedQuestionReview", {}))
                _require(rejected.get("schemaVersion") == "mira.textbook.rejected-scene.v1"
                         and rejected.get("sessionId") == session and rejected.get("stageId") == stage
                         and rejected.get("contractSha256") == contract["sha256"]
                         and digest(old_scene) == rejected.get("sceneSha256") == plan.get("archiveSceneSha256")
                         and digest(new_scene) == scene_sha
                         and new_scene.get("id") == old_scene.get("id") == plan.get("sceneId")
                         and new_scene.get("stageId") == old_scene.get("stageId") == stage
                         and review["sha256"] == receipt.get("lockedQuestionReviewSha256")
                         and review.get("frozenContractSha256") == contract["sha256"]
                         and review.get("originalSceneSha256") == plan["archiveSceneSha256"]
                         and review.get("revisedSceneSha256") == scene_sha,
                         "operator_repair_rejection_mismatch")
            else:
                old_scene = value(receipt_path.parent / "original-scene.json")
                external = parse(original("originalScenePath", "originalSceneFileSha256"))
                try:
                    html = original("revisedHtmlPath", "revisedHtmlSha256").decode("utf8")
                except UnicodeError as error:
                    raise CourseArchiveError("operator_repair_html_invalid") from error
                _require(old_scene == external and digest(old_scene) == plan.get("originalSceneSha256")
                         and old_scene.get("id") == plan.get("sceneId") and old_scene.get("stageId") == stage
                         and old_scene.get("type") == "interactive" and old_scene.get("content", {}).get("type") == "interactive"
                         and inputs.get("stageId") == stage and inputs.get("sceneId") == plan["sceneId"]
                         and receipt.get("originalSceneFileSha256") == inputs["originalSceneFileSha256"]
                         and receipt.get("originalSceneSha256") == plan["originalSceneSha256"],
                         "operator_repair_original_mismatch")
                revised = {**old_scene, "content": {**old_scene["content"], "html": html}}
                _require(digest(revised) == scene_sha, "operator_repair_result_mismatch")
            completed.append({"sourcePath": receipt_path.relative_to(self.root).as_posix(), "sha256": receipt["sha256"]})
        return {"sessionId": session, "stageId": stage, "files": dict(sorted(files.items())), "receipts": completed}

    def _add_operator_repairs(self, snapshot, session, stage):
        evidence = self._operator_repair_inventory(session, stage)
        if not evidence["receipts"]:
            return
        snapshot.operator_repair_bindings.append(evidence)
        for source in evidence["files"]:
            path = self._source_path(source)
            if path not in snapshot.source_files:
                snapshot.source_files.append(path)

    def _native_textbook_metadata(self, snapshot, frozen):
        """Project names only from the exact catalog frozen for this job."""
        binding = frozen.get("binding", {})
        keys = ("editionId", "revisionId", "gradeCode", "subject", "volume", "schoolSystem")
        catalog_check = frozen.get("catalogCheck")
        checksum = catalog_check.get("manifestSha256") if isinstance(catalog_check, dict) else None
        if (not isinstance(binding, dict) or not all(isinstance(binding.get(k), str) and binding[k] for k in keys)
                or not re.fullmatch(r"[a-f0-9]{64}", str(checksum))):
            return
        expected = tuple(binding[k] for k in keys)
        root = self.root / "backend/content/textbooks"
        matches = []
        for candidate in course_glob(root, "*.json", recursive=True):
            try:
                path = self._source_path(candidate)
                info = course_stat(path)
                if not course_exists(path) or info.st_size > 4 * 1024 * 1024:
                    continue
                identity = (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)
                cached = self._catalog_file_cache.get(path)
                if cached is None or cached[0] != identity:
                    value = json.loads(course_bytes(path))
                    record = None
                    if isinstance(value, dict) and value.get("schemaVersion") == "mira.learning.textbook-manifest.v1":
                        record = (_sha(releases.canonical(value).encode()), tuple(value.get(k) for k in keys))
                    self._catalog_file_cache[path] = (identity, record)
                else:
                    record = cached[1]
                if record == (checksum, expected):
                    # Re-read the matching original, rather than retaining all
                    # catalog JSON bodies in a long-running worker's memory.
                    value = json.loads(course_bytes(path))
                    if (_sha(releases.canonical(value).encode()) == checksum
                            and tuple(value.get(k) for k in keys) == expected):
                        matches.append((path, value))
            except (CourseArchiveError, OSError, ValueError, TypeError):
                continue
        if not matches:
            return
        # Equivalent local copies are the same frozen manifest. Prefer its
        # revisions location, while never substituting a newer revision.
        path, manifest = min(matches, key=lambda item: (not item[0].is_relative_to(root / "revisions"), str(item[0])))
        metadata = releases.release_metadata({"subject": binding["subject"], "grade_code": binding["gradeCode"]}, manifest)
        snapshot.metadata.update(metadata, revisionId=binding["revisionId"], textbookManifestSha256=checksum)
        snapshot.source_files.append(path)

    def _add_authoring_stage(self, snapshot, original_input):
        stage_id = original_input.get("authoring", {}).get("stageId")
        if stage_id and stage_id != snapshot.identity["classroomId"]:
            directory = self.native_root / "data/classrooms"
            _require(_ID.fullmatch(stage_id), "native_stage_identity_invalid")
            if course_exists(directory / (stage_id + ".json")):
                snapshot.source_files.append(directory / (stage_id + ".json"))
            if course_is_dir(directory / stage_id):
                snapshot.source_roots.append(directory / stage_id)

    def _add_native_sources(self, snapshot, stage_id):
        _require(isinstance(stage_id, str) and _ID.fullmatch(stage_id), "native_stage_identity_invalid")
        directory = self.native_root / "data/classrooms"
        path = directory / (stage_id + ".json")
        if course_exists(path):
            snapshot.source_files.append(path)
        # Audio plans/audits and source receipts are scoped to exactly this
        # stage. Media absent after migration are supplied from the release.
        if course_is_dir(directory / stage_id):
            snapshot.source_roots.append(directory / stage_id)
        document = self.native_document_loader(stage_id)
        if document is not None:
            _require(document.get("stage", {}).get("id") == stage_id,
                     "native_document_identity_mismatch")
            snapshot.documents["原稿/Native数据库课堂.json"] = document
        self._add_course_materials(snapshot, stage_id=stage_id)

    def _formal_snapshot(self, conn, course_id, course_version):
        course = conn.execute("SELECT * FROM learning_courses WHERE id=? AND version=?",
                              (course_id, course_version)).fetchone()
        _require(course and course["status"] == "published" and course["quality_status"] == "released"
                 and course["retired_at"] is None, "published_course_not_found")
        public_course = {"courseId": course_id, "courseVersion": course_version,
            "title": course["title"], "subjectCode": course["subject"],
            "gradeCode": course["grade_code"], "publishedAt": course["published_at"]}
        release = releases._formal_release(conn, public_course, self.root / "backend/data/learning-media")
        authority = releases._formal_authorities(conn, public_course)[0]
        classroom_id = release["classroomId"]
        directory = self.native_root / "data/classrooms"
        path = (directory / classroom_id / "artifact/classroom.json" if classroom_id.startswith("omclass_")
                else directory / (classroom_id + ".json"))
        raw = course_bytes(path)
        snapshot = ArchiveSnapshot(identity={k: release[k] for k in
            ("courseId", "courseVersion", "contentKey", "classroomId", "releaseSha256")},
            metadata={"title": course["title"], **releases.release_metadata(course)},
            classroom=json.loads(raw), media=release["media"], source_files=[path],
            documents={"数据库/课程记录.json": dict(course), "发布记录.json": release,
                       "审核权威记录.json": dict(authority), "原始课堂.json": raw.decode("utf8")})
        queries = {
            "发布回执": ("learning_curriculum_classroom_item_receipts", "course_id=? AND course_version=?", (course_id, course_version)),
            "课包绑定": ("learning_course_lesson_package_bindings", "course_id=? AND course_version=?", (course_id, course_version)),
            "课包": ("learning_lesson_packages", "course_id=? AND course_version=?", (course_id, course_version)),
            "运行课堂记录": ("learning_openmaic_runtime_classrooms", "course_id=? AND course_version=?", (course_id, course_version)),
            "配音审核任务": ("learning_formal_qwen_audio_jobs", "build_item_id=?", (authority["build_item_id"],)),
        }
        loaded = {}
        for name, (table, where, params) in queries.items():
            rows = [dict(r) for r in conn.execute(f"SELECT * FROM {table} WHERE {where}", params).fetchall()]
            loaded[name] = rows
            snapshot.documents[f"数据库/{name}.json"] = rows
        snapshot.documents["数据库/配音逐段审核.json"] = [dict(r) for r in releases._formal_audio_rows(conn, authority["build_item_id"])]
        for package in loaded["课包"]:
            for table, name, where, params in (
                ("learning_lesson_package_private", "课包私有教案", "package_id=? AND package_version=?", (package["id"], package["version"])),
                ("learning_classroom_source_artifacts", "生成原稿", "id=?", (package["source_artifact_id"],)),
            ):
                rows = [dict(r) for r in conn.execute(f"SELECT * FROM {table} WHERE {where}", params).fetchall()]
                _require(len(rows) == 1, "formal_source_record_missing")
                snapshot.documents[f"数据库/{name}-{_safe_name(package['id'])}-{package['version']}.json"] = rows
        for runtime in loaded["运行课堂记录"]:
            job_id = runtime.get("upstream_job_id")
            if job_id and _ID.fullmatch(job_id):
                job = self.native_root / "data/classroom-jobs" / (job_id + ".json")
                if course_exists(job):
                    value = json.loads(course_bytes(job))
                    _require(value.get("classroomId", value.get("result", {}).get("classroomId")) in
                             (None, classroom_id), "formal_job_identity_mismatch")
                    snapshot.source_files.append(job)
                else:
                    snapshot.missing_sources.append({"kind": "native_job", "reason": "bound_native_job_missing"})
        self._add_native_sources(snapshot, classroom_id)
        return snapshot

    def _source_path(self, value):
        path = Path(value)
        path = path if path.is_absolute() else self.root / path
        _require(not path.is_symlink() and path.resolve().is_relative_to(self.root)
                 and path.resolve() == path.absolute(), "source_path_outside_repository_or_linked")
        return path

    def _native_document(self, stage_id):
        """Read raw PG JSONB without store construction/schema writes/owner cookies."""
        url = os.environ.get("MIRA_OPENMAIC_AGENT_DATABASE_URL")
        if not url:
            return None
        code = r"""const {Client}=require(process.argv[1]);let s='';process.stdin.on('data',v=>s+=v);process.stdin.on('end',async()=>{let x=JSON.parse(s),c=new Client({connectionString:x.url});try{await c.connect();await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');let a=await c.query('SELECT data FROM document_stages WHERE id=$1',[x.stage]);let b=await c.query('SELECT data FROM document_scenes WHERE stage_id=$1 ORDER BY scene_order,id',[x.stage]);let o=await c.query('SELECT data FROM document_outlines WHERE stage_id=$1',[x.stage]);await c.query('ROLLBACK');console.log(JSON.stringify(a.rows.length?{stage:a.rows[0].data,scenes:b.rows.map(r=>r.data),...(o.rows.length?{outline:o.rows[0].data}:{})}:null));}catch(e){process.exitCode=1;}finally{await c.end();}});"""
        result = subprocess.run(["node", "-e", code, str(self.native_root / "node_modules/pg")],
            input=json.dumps({"url": url, "stage": stage_id}), text=True,
            capture_output=True, timeout=30)
        _require(result.returncode == 0, "native_readonly_document_unavailable")
        return json.loads(result.stdout)

    def export_snapshot(self, snapshot, *, staging_root, release=None,
                        source_kind=None, source_digest=None, meta=None):
        """Archive a bound terminal snapshot supplied by an event/outbox adapter.

        Native workers supply their already-captured JSON and exact owned roots;
        this API never enumerates agent sessions or dispatches work. A source
        digest identifies the immutable capture, independently of release hash.
        """
        if source_kind is not None:
            _require(isinstance(source_kind, str) and _ID.fullmatch(source_kind), "source_kind_invalid")
            _require(isinstance(source_digest, str) and re.fullmatch(r"[a-f0-9]{64}", source_digest),
                     "source_digest_invalid")
        meta = meta or {}
        _check_public(meta)
        _require(snapshot.status in {"published", "generated_saved"}, "archive_status_invalid")
        _check_public(snapshot.identity)
        _check_public(snapshot.metadata)
        release = release or {}
        if release:
            _require(all(release.get(k) == snapshot.identity.get(k) for k in
                         ("courseId", "courseVersion", "releaseSha256")), "dated_release_identity_mismatch")
        object_directory = release.get("storageDirectory")
        if not object_directory:
            date = release.get("uploadDate") or datetime.now(timezone.utc).strftime("%Y-%m-%d")
            _require(re.fullmatch(r"\d{4}-\d{2}-\d{2}", date), "upload_date_invalid")
            storage_edition = snapshot.metadata.get("storageEditionLabel")
            edition = storage_edition or snapshot.metadata.get("editionLabel") or (
                "非教材课程" if snapshot.status == "published" and snapshot.identity.get("contentKey") is None else "未绑定教材（历史课件）")
            volume = snapshot.metadata.get("volumeLabel")
            if not storage_edition and volume and volume not in edition:
                edition += "-" + volume
            object_directory = "/".join((_storage_name(snapshot.metadata.get("subjectName") or "课程"),
                _storage_name(edition), _storage_name(snapshot.metadata.get("storageGradeLabel") or snapshot.metadata.get("gradeLabel") or "未标注年级"),
                date, _storage_name(snapshot.metadata["title"])))
        _safe_relative(object_directory)
        _require(len(object_directory.split("/")) == 5
                 and re.fullmatch(r"\d{4}-\d{2}-\d{2}", object_directory.split("/")[3]),
                 "storage_directory_invalid")
        staging_root = self._staging_root(staging_root)
        archive_id = _sha(_json({"identity": snapshot.identity, "status": snapshot.status,
                                "sourceKind": source_kind, "sourceDigest": source_digest}))[:24]
        exported_at = meta.get("exportedAt") or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
        _require(isinstance(exported_at, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z", exported_at),
                 "export_time_invalid")
        archive_version = exported_at.replace("T", " ").replace(":", "-").removesuffix("Z")
        target = staging_root / (archive_id + "-" + uuid.uuid4().hex[:8])
        target.mkdir(mode=0o700)
        payload = target / "课程资料"
        payload.mkdir(mode=0o700)
        files, omissions, missing, total = [], [], list(snapshot.missing_sources), 0
        all_media = {item["path"]: item for item in snapshot.media}
        queued_sources = set(snapshot.source_files)
        document_assets, resolved_assets = set(), {}
        retained_review_sources = None
        recovered_aliases = {item["originalReference"]: item for item in snapshot.recovered_aliases}

        def ensure_document_assets(value):
            nonlocal retained_review_sources
            if not (isinstance(value, dict) and isinstance(value.get("stage"), dict)
                    and isinstance(value["stage"].get("id"), str)
                    and isinstance(value.get("scenes"), list) and value["scenes"]):
                return
            identity = _sha(_json(value))
            if identity in document_assets:
                return
            document_assets.add(identity)
            asset_root = target / "asset-sources"
            result = self.standard_asset_resolver(value, staging_root=asset_root)
            if any(item.get("reason") == "controlled_public_asset_missing_or_invalid" for item in result.get("unresolved", [])):
                if retained_review_sources is None:
                    retained_review_sources = self._retained_review_assets(snapshot)
                result = self._recover_review_assets(result, retained_review_sources, staging_root=asset_root)
            reported_refs = {str(entry.get("ref", "unknown")) for entry in result.get("unresolved", [])}
            for entry in result.get("unresolved", []):
                missing.append({"kind": "native_asset", "sourceIdentity": entry.get("ref", "unknown"),
                                "reason": entry.get("reason", "standard_asset_unresolved")})
            for entry in result.get("entries", []):
                status = entry.get("status")
                _require(status in {"inline", "already_collected", "resolved", "unresolved"},
                         "standard_asset_status_invalid")
                if status == "unresolved" and entry.get("ref") not in reported_refs:
                    missing.append({"kind": "native_asset", "sourceIdentity": entry.get("ref", "unknown"),
                                    "reason": entry.get("reason", "standard_asset_unresolved")})
                    reported_refs.add(entry.get("ref"))
                if status != "resolved":
                    continue
                path = Path(entry["sourcePath"])
                _require(not path.is_symlink() and path.resolve() == path
                         and path.is_relative_to(asset_root.resolve()) and course_exists(path)
                         and course_stat(path).st_size == entry["byteSize"] <= MAX_FILE_BYTES
                         and _hash_file(path) == entry["sha256"], "standard_asset_bytes_mismatch")
                previous = resolved_assets.get(entry["ref"])
                _require(previous is None or previous == entry["sha256"], "standard_asset_identity_conflict")
                if previous is not None:
                    continue
                resolved_assets[entry["ref"]] = entry["sha256"]
                extension = mimetypes.guess_extension(entry["mimeType"]) or ".bin"
                kind = {"image": "图片", "background": "背景", "poster": "封面", "audio": "音频", "video": "视频"}.get(entry.get("kind"), "素材")
                raw = course_bytes(path)
                _require(len(raw) == entry["byteSize"] and _sha(raw) == entry["sha256"],
                         "standard_asset_bytes_changed")
                add(f"Native素材/{kind}-{len(resolved_assets):03d}{extension}", raw=raw,
                    kind="native_standard_asset", identity=entry["ref"], mime=entry["mimeType"],
                    source_receipt=entry.get("sourceReceipt"))
            # The DSL evolves. A new allocatedAssetId field or a dynamically
            # referenced HTML asset must not silently disappear just because
            # an older enumeration does not yet visit that structural slot.
            allocated = set(re.findall(r"\bast_[A-Za-z0-9_-]+\b", releases.canonical(value)))
            enumerated = set()
            for entry in result.get("entries", []):
                enumerated.update(re.findall(r"\bast_[A-Za-z0-9_-]+\b", str(entry.get("ref", ""))))
            for ref in sorted(allocated - enumerated):
                missing.append({"kind": "native_asset", "sourceIdentity": ref,
                                "reason": "allocated_asset_reference_not_enumerated"})
            # Standard asset references and concrete classroom URLs can coexist
            # in the same original. Account for the latter independently of
            # the DSL enumeration, including HTML-embedded activity media.
            collected_refs = [entry.get("mappedRef") or entry.get("ref")
                for entry in result.get("entries", []) if entry.get("status") == "already_collected"]
            # The controlled Native resolver can expand a stage-owned BASE
            # directory into exact full references. This derived scan input is
            # never written back into the frozen/original classroom document.
            scan_document = {**value, "_miraArchiveReferencedMedia": collected_refs}
            extra = ArchiveSnapshot(identity=snapshot.identity, metadata=snapshot.metadata, classroom=scan_document,
                source_roots=list(snapshot.source_roots), documents=snapshot.documents,
                material_sources=dict(snapshot.material_sources))
            self._collect_snapshot_media(extra)
            for proof in result.get("entries", []):
                if proof.get("status") != "already_collected" or "registrySourcePath" not in proof:
                    continue
                matched = [item for item in extra.media if item.get("sourcePath") == proof["registrySourcePath"]]
                _require(len(matched) == 1 and all(matched[0].get(k) == proof.get(k)
                    for k in ("sha256", "byteSize", "mimeType")), "registered_media_directory_changed")
            missing.extend(extra.missing_sources)
            queued_sources.update(extra.source_files)
            for alias in extra.recovered_aliases:
                old = recovered_aliases.get(alias["originalReference"])
                _require(old is None or old == alias, "material_alias_identity_conflict")
                recovered_aliases[alias["originalReference"]] = alias
            for item in extra.media:
                old = all_media.get(item["path"])
                _require(old is None or all(old[k] == item[k] for k in ("sha256", "byteSize", "mimeType")),
                         "original_media_identity_conflict")
                if old is None:
                    all_media[item["path"]] = item

        def add(relative, *, raw=None, source=None, kind, identity, original=True, mime=None, source_receipt=None, material=None):
            nonlocal total
            _safe_relative(relative)
            _require(not any(item["archivePath"] == relative for item in files), "duplicate_archive_path")
            _require(len(files) < MAX_FILES, "archive_file_count_exceeded")
            if source is not None:
                source = self._source_path(source)
                _require(course_exists(source) and course_stat(source).st_size <= MAX_FILE_BYTES, "source_file_unavailable_or_oversized")
                before = course_stat(source)
                raw = course_bytes(source)
                after = course_stat(source)
                _require(len(raw) == before.st_size and all(getattr(before, key) == getattr(after, key)
                    for key in ("st_dev", "st_ino", "st_size", "st_mtime_ns", "st_ctime_ns")), "source_file_changed")
            _require(isinstance(raw, bytes) and len(raw) <= MAX_FILE_BYTES, "archive_file_oversized")
            suffix = _original_suffix(Path(relative))
            format_name = relative if Path(relative).suffix.lower() == suffix else str(Path(relative).with_suffix(""))
            original_format = None
            if material is not None:
                mime = validate_material_bytes(raw, material["mimeType"],
                    expected_sha256=material.get("sha256"), expected_bytes=material.get("byteSize"))
                original_format = "course-material"
            elif suffix == ".json":
                value, structured = _inspect_original(raw, Path(relative))
                if structured:
                    ensure_document_assets(value)
                else:
                    original_format, mime = "raw-text-log", "text/plain"
            elif _source_text_file(Path(relative)):
                _check_source_text(raw, suffix, source_path=Path(relative))
            total += len(raw)
            _require(total <= MAX_ARCHIVE_BYTES, "archive_byte_limit_exceeded")
            path = payload / relative
            _require_private_space(payload, len(raw))
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            with path.open("xb") as stream:
                os.chmod(path, 0o600)
                stream.write(raw)
            files.append({"archivePath": relative, "sourceKind": kind, "sourceIdentity": identity,
                "sha256": _sha(raw), "byteSize": len(raw),
                "mimeType": mime or mimetypes.guess_type(format_name)[0] or "application/octet-stream",
                "original": original, **({"originalFormat": original_format} if original_format else {})})
            if source_receipt is not None:
                files[-1]["sourceReceipt"] = source_receipt
            if material is not None:
                files[-1].update({"sourcePath": material["sourcePath"], "displayName": material["displayName"],
                    **({"originalName": material["originalName"]} if material.get("originalName") else {})})

        try:
            add("classroom.json", raw=_json(snapshot.classroom), kind="classroom",
                identity=snapshot.identity["classroomId"], original=False)
            for relative, value in snapshot.documents.items():
                raw = value.encode("utf8") if isinstance(value, str) else _json(value)
                add(relative, raw=raw, kind="database_snapshot", identity=relative,
                    original=isinstance(value, str))
                # Preserve the exact DB JSON field strings as separate originals;
                # the row export itself is a derived representation of the row.
                rows = value if isinstance(value, list) else [value]
                for i, row in enumerate(rows):
                    if isinstance(row, dict):
                        for key, val in row.items():
                            if key.endswith("_json") and isinstance(val, str) and val.strip():
                                add(f"数据库原字段/{Path(relative).stem}/{i:03d}-{_safe_name(key)}.json",
                                    raw=val.encode("utf8"), kind="database_json_original",
                                    identity=f"{relative}:{i}:{key}")
            for i, scene in enumerate(snapshot.classroom.get("scenes", []), 1):
                html = scene.get("content", {}).get("html")
                if isinstance(html, str):
                    add(f"互动页面/{i:03d}-{_safe_name(scene.get('id', str(i)))}.html",
                        raw=html.encode("utf8"), kind="extracted_scene_html",
                        identity=scene.get("id", str(i)), original=False, mime="text/html")
            sources = queued_sources
            sources.update(self._owned_source_files(snapshot))
            processed_sources = set()
            while sources - processed_sources:
                source = sorted(sources - processed_sources)[0]
                processed_sources.add(source)
                relative = source.relative_to(self.root)
                if source in snapshot.private_source_files:
                    omissions.append({"sourceIdentity": relative.as_posix(), "reason": "private_authoring_runtime_control"})
                    continue
                exclusion = _private_runtime_exclusion(relative)
                if exclusion:
                    omissions.append({"sourceIdentity": relative.as_posix(), "reason": exclusion})
                    continue
                if _credential_file(relative):
                    omissions.append({"sourceIdentity": relative.as_posix(), "reason": "credential_or_runtime_file_excluded"})
                    continue
                material = snapshot.material_sources.get(relative.as_posix())
                if material is None and not _supported_source_file(source):
                    if source.name == ".DS_Store" or source.suffix.lower() in {".lock", ".pid", ".tmp", ".part"}:
                        omissions.append({"sourceIdentity": relative.as_posix(), "reason": "runtime_file_excluded"})
                    else:
                        missing.append({"kind": "unclassified_original", "sourceIdentity": relative.as_posix(),
                                        "reason": "original_requires_safe_format_adapter"})
                    continue
                try:
                    add("原稿/" + relative.as_posix(), source=source, kind="owned_original_file",
                        identity=relative.as_posix(), mime=None if material is not None else self._binary_original_mime(source),
                        material=material)
                except CourseArchiveError as error:
                    if str(error) != "credential_or_student_data_in_artifact":
                        raise
                    missing.append({"kind": "unsafe_original", "sourceIdentity": relative.as_posix(),
                                    "reason": "credential_or_student_data_in_artifact"})
            archived_media = {}
            for item in all_media.values():
                archive_path = "媒体/" + _safe_relative(item.get("archiveSourcePath", item.get("sourcePath") or "openmaic-runtime/.runtime/OpenMAIC/data/classrooms/" + item["path"].removeprefix("/api/classroom-media/")))
                media_identity = tuple(item[k] for k in ("sha256", "byteSize", "mimeType"))
                if archive_path in archived_media:
                    _require(archived_media[archive_path] == media_identity, "recovered_media_archive_conflict")
                    continue
                archived_media[archive_path] = media_identity
                source = item.get("sourcePath") or "openmaic-runtime/.runtime/OpenMAIC/data/classrooms/" + item["path"].removeprefix("/api/classroom-media/")
                source_path = self._source_path(source)
                raw = self.media_store.read(source_path, expected_sha256=item["sha256"], expected_bytes=item["byteSize"])
                if raw is None:
                    _require(course_exists(source_path), "published_media_source_missing")
                    raw = course_bytes(source_path)
                _require(len(raw) == item["byteSize"] and _sha(raw) == item["sha256"], "published_media_hash_mismatch")
                # Retain logical source paths inside ZIP so restored original
                # classroom links have an explicit path-to-file mapping.
                add(archive_path, raw=raw, kind="referenced_media",
                    identity=item["path"], mime=item["mimeType"])
            archived_files = {item["archivePath"]: item for item in files}
            for alias in recovered_aliases.values():
                for relative in alias.get("evidence", []):
                    archived = archived_files.get("原稿/" + relative)
                    if archived is None or (relative in alias.get("evidenceSha256", {})
                            and archived["sha256"] != alias["evidenceSha256"][relative]):
                        missing.append({"kind": "native_asset", "sourceIdentity": alias["originalReference"],
                            "reason": "media_alias_evidence_not_archived"})
            for item in files:
                receipt = item.get("sourceReceipt")
                if receipt and archived_files.get(receipt["archivePath"], {}).get("sha256") != receipt["sha256"]:
                    missing.append({"kind": "native_asset", "sourceIdentity": item["sourceIdentity"],
                                    "reason": "review_asset_receipt_not_archived"})
            # Material rows can gain extraction derivatives while an authoring
            # session finishes. Never publish an archive marked complete after
            # its captured dependency set changed underneath it.
            for binding in snapshot.material_bindings:
                current = self.material_inventory_loader(binding["request"])
                _require(isinstance(current, dict) and current.get("dependencySha256") == binding["dependencySha256"],
                         "course_material_dependencies_changed")
            for binding in snapshot.operator_repair_bindings:
                _require(self._operator_repair_inventory(binding["sessionId"], binding["stageId"]) == binding,
                         "operator_repair_dependencies_changed")
            metadata = {"schemaVersion": SCHEMA, **snapshot.identity, **snapshot.metadata,
                "status": snapshot.status, "archiveFormat": "mira-course-archive-zip-v1",
                "objectDirectory": object_directory, "exportedAt": exported_at,
                "archiveVersion": archive_version,
                **({"sourceKind": source_kind, "sourceDigest": source_digest} if source_kind else {})}
            add("metadata.json", raw=_json(metadata), kind="archive_metadata", identity=archive_id, original=False)
            complete = not missing
            manifest = {"schemaVersion": SCHEMA, "archiveId": archive_id,
                "identity": snapshot.identity, "status": snapshot.status, "complete": complete,
                "missingSources": missing, "excludedFiles": omissions, "files": files,
                "recoveredAliases": list(recovered_aliases.values()),
                "totals": {"fileCount": len(files), "byteSize": total}}
            manifest_path = payload / "manifest.json"
            self._write_private(manifest_path, _json(manifest))
            title = _safe_name(snapshot.metadata["title"])
            zip_path = target / (title + "-完整课程资料包.zip")
            zip_inputs = [p for p in sorted(course_glob(payload, "*", recursive=True)) if course_exists(p)]
            # zlib compressBound plus local/central ZIP headers, UTF-8 names,
            # ZIP64 extras and end records. Incompressible media still fits.
            zip_upper_bound = 98
            for path in zip_inputs:
                size = course_stat(path).st_size
                zip_upper_bound += size + (size >> 12) + (size >> 14) + (size >> 25) + 13
                zip_upper_bound += 128 + 2 * len(path.relative_to(payload).as_posix().encode("utf8"))
            _require_private_space(target, zip_upper_bound, phase="zip")
            with zipfile.ZipFile(zip_path, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6,
                                 allowZip64=True) as archive:
                for path in zip_inputs:
                    archive.write(path, path.relative_to(payload).as_posix())
            zip_path.chmod(0o600)
            self._verify_zip(zip_path, manifest)
            public = []
            if complete:
                for path, suffix in ((payload / "classroom.json", "课堂结构.json"),
                    (manifest_path, "归档清单.json"), (payload / "metadata.json", "课程资料.json"),
                    (zip_path, "完整课件.zip")):
                    extension = Path(suffix).suffix
                    named = title + "-" + suffix.removesuffix(extension) + "-" + archive_version + extension
                    public.append({"localPath": str(path), "relativePath": object_directory + "/" + named,
                        "sha256": _hash_file(path), "byteSize": course_stat(path).st_size,
                        "mimeType": "application/zip" if path == zip_path else "application/json"})
            result = {"schemaVersion": SCHEMA, **snapshot.identity, "archiveId": archive_id,
                "status": snapshot.status, "complete": complete, "missingSources": missing,
                "stagingDirectory": str(target), "manifestPath": str(manifest_path),
                "indexPath": str(target / "index.json"), "objectDirectory": object_directory,
                "archiveVersion": archive_version, "exportedAt": exported_at,
                **({"sourceKind": source_kind, "sourceDigest": source_digest} if source_kind else {}),
                "zip": {"path": str(zip_path), "sha256": _hash_file(zip_path), "byteSize": course_stat(zip_path).st_size},
                "totals": manifest["totals"], "generatedPublicFiles": public}
            self._write_private(Path(result["indexPath"]), _json(result))
            return result
        except BaseException:
            # A failed/partial archive is not an upload candidate. The private
            # staging directory remains for the caller's explicit diagnostics.
            raise

    def _staging_root(self, value):
        path = Path(value)
        _require(path.is_absolute() and not path.is_symlink(),
                 "staging_root_invalid")
        path = path.resolve()
        allowed = [self.root / "backend/data/course-storage/archives"]
        if os.environ.get("MIRA_TASK_TMPDIR"):
            allowed.append(Path(os.environ["MIRA_TASK_TMPDIR"]).resolve())
        _require(any(path == root or path.is_relative_to(root) for root in allowed),
                 "staging_root_must_be_private_archive_or_task_directory")
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        path.chmod(0o700)
        return path

    @staticmethod
    def _write_private(path, raw):
        _require_private_space(path.parent, len(raw))
        with path.open("xb") as stream:
            os.chmod(path, 0o600)
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())

    @staticmethod
    def _verify_zip(path, manifest):
        with zipfile.ZipFile(path) as archive:
            _require(archive.testzip() is None, "archive_zip_corrupt")
            _require(set(archive.namelist()) == {f["archivePath"] for f in manifest["files"]} | {"manifest.json"},
                     "archive_zip_file_set_mismatch")
            for entry in manifest["files"]:
                checksum, size = hashlib.sha256(), 0
                with archive.open(entry["archivePath"]) as stream:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                        checksum.update(chunk)
                        size += len(chunk)
                _require(size == entry["byteSize"] and checksum.hexdigest() == entry["sha256"],
                         "archive_zip_original_hash_mismatch")
