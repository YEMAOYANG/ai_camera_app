"""Explicit recovery for the existing pictures acceptance fixture.

The plan reads only, and the recovery command requires a matching owner
decision in the production ledger. Neither command is used by ensure_state.
"""
from __future__ import annotations

import argparse
import ast
from contextlib import contextmanager
from datetime import datetime
import fcntl
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import stat
import sys

from courseware.tools import student_acceptance_state as acceptance
from courseware.tools.post_publish import file_lock, read_json


ROOT = acceptance.ROOT
BACKEND = ROOT / "backend"
LEDGER = ROOT / "output/courseware-production/production-run.json"
BATCH = "grade1EightBooks20261116"
DECISIONS = "ownerScopedFixtureRecoveryAuthorizations"
DECISION_SCHEMA = "mira.courseware.acceptance-recovery-owner-confirmation.v1"
PLAN_SCHEMA = "mira.courseware.acceptance-recovery-plan.v1"
FIXTURE_NAME = "student-learning-demo-v1/pictures"
STATE_FILES = ("pictures.json", "courseware-acceptance.storage.json")
WRITE_SET = {"sessions": 1, "student_trusted_devices": 1, "student_sessions": 1}
SUBJECTS = {"chinese", "english", "math", "science"}
DEVICE_LABEL = "Courseware QA browser recovery"
SCOPE_SNAPSHOT = "resume-01a1f382-latest-38-exact-node-goal-completion-disposition"


class RecoveryBlocked(ValueError):
    """A safe, printable recovery outcome, with no exception or secret data."""


class CommitOutcomeUnknown(RuntimeError):
    pass


def require(condition, code):
    if not condition:
        raise RecoveryBlocked(code)


def fixture_identity_source():
    # Read the seed's existing identity constants without importing or executing it.
    tree = ast.parse((BACKEND / "scripts/seed_learning_demo.py").read_text())
    samples = next(ast.literal_eval(n.value) for n in tree.body if isinstance(n, ast.Assign)
                   and any(isinstance(t, ast.Name) and t.id == "SAMPLES" for t in n.targets))
    create = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "create_account")
    pins = {v.value for n in ast.walk(create) if isinstance(n, ast.Dict)
            for k, v in zip(n.keys, n.values) if isinstance(k, ast.Constant) and k.value == "pin"
            and isinstance(v, ast.Constant) and isinstance(v.value, str) and re.fullmatch(r"[0-9]{4}", v.value)}
    require(len(pins) == 1 and samples["pictures"]["grade"] == "primary_1", "seed_fixture_origin_changed")
    return {**samples["pictures"], "pin": pins.pop()}


def exact_book_scope(batch):
    rows = batch["incrementalEvidenceCheckpoints"][SCOPE_SNAPSHOT]["exactNodeRows"]
    rows = [*rows, *batch["completed"].values(), *batch["externalPublishedCoverageReuse20261118"].values()]
    editions = {(r["editionId"], r["revisionId"]) for r in rows}
    require(len(editions) == 8, "original_eight_book_scope_not_available")
    return editions


@contextmanager
def transaction(database, *, read_only):
    conn = database.connect()
    try:
        isolation = "READ ONLY" if read_only else "READ WRITE"
        conn.execute(f"SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, {isolation}")
        if read_only:
            require(conn.execute("SHOW transaction_read_only").fetchone()["transaction_read_only"] == "on",
                    "database_did_not_enforce_read_only")
        yield conn
    except BaseException:
        conn.rollback()
        raise
    else:
        if read_only:
            conn.rollback()
        else:
            try:
                conn.commit()
            except Exception as exc:
                raise CommitOutcomeUnknown from exc
    finally:
        conn.close()


class RecoveryInserts:
    """Require the audited auth primitives to make exactly the planned inserts."""

    def __init__(self, conn):
        self.conn = conn
        self.counts = dict.fromkeys(WRITE_SET, 0)

    def execute(self, sql, params=()):
        statement = sql.strip()
        insert = re.match(r"INSERT\s+INTO\s+(\w+)\s*\(", statement, re.I)
        if insert:
            table = insert[1].lower()
            require(table in self.counts and self.counts[table] < WRITE_SET[table], "auth_primitive_write_scope_changed")
            result = self.conn.execute(sql, params)
            self.counts[table] += result.rowcount
            return result
        require(re.match(r"SELECT\b", statement, re.I), "auth_primitive_write_scope_changed")
        return self.conn.execute(sql, params)


class FixtureRecovery:
    def __init__(self, *, database, parent, student, profile, textbooks, seed, expected_books, directory):
        self.database = database
        self.parent = parent
        self.student = student
        self.profile = profile
        self.textbooks = textbooks
        self.seed = seed
        self.expected_books = expected_books
        self.directory = directory

    def _snapshot(self, conn, *, lock=False):
        from schemas.profile import role_capabilities_from_option
        from services.learning_evidence_service import digest
        from services.student_auth_service import MANAGE_STUDENT_ACCESS_CAPABILITY, PARENT_CAPABILITY_FALLBACKS
        from services.textbook_learning_service import textbook_context

        phone = self.seed["phone"]
        count = conn.execute("SELECT COUNT(*) AS n FROM users WHERE phone=?", (phone,)).fetchone()["n"]
        require(count == 1, "original_parent_absent_or_not_unique")
        parent = self.parent.repository.find_user_by_phone(conn, phone)
        require(parent and parent["account_status"] == "active", "original_parent_inactive")
        family_id = parent["family_id"]
        if lock:
            self.profile.lock_family(conn, family_id=family_id)
            # Serialize against normal changes to this same family, never other tenants.
            current = conn.execute("SELECT id, family_id, account_status, phone FROM users WHERE id=? FOR UPDATE",
                                   (parent["id"],)).fetchone()
            require(current and current["family_id"] == family_id and current["phone"] == phone
                    and current["account_status"] == "active", "original_parent_changed")
        require(self.parent.repository.find_family_by_id(conn, family_id), "original_family_absent")
        member = self.profile.get_family_member_by_user(conn, family_id=family_id, user_id=parent["id"])
        require(member, "original_parent_membership_missing")
        role = self.profile.get_app_option_item(conn, catalog_key="family_role", item_key=member["role"])
        capabilities = set(role_capabilities_from_option(role)) or PARENT_CAPABILITY_FALLBACKS.get(member["role"], set())
        require(MANAGE_STUDENT_ACCESS_CAPABILITY in capabilities, "original_parent_student_access_permission_changed")
        children = self.profile.list_children(conn, family_id=family_id)
        require(len(children) == 1, "original_child_absent_or_not_unique")
        child = self.textbooks.child(conn, family_id, children[0]["id"], lock=lock)
        require(child and child["grade_code"] == "primary_1" and self.seed["name"] in
                (child["name"], child["nickname"]), "original_child_identity_changed")
        child_id = child["id"]

        namespace = "learning_demo_v1_pictures_" + digest([family_id, child_id])[:16]
        markers = conn.execute(
            """SELECT coverage_json::jsonb->>'demoScenario' AS scenario, COUNT(*) AS n
               FROM learning_review_runs WHERE family_id=? AND child_id=?
               AND coverage_json::jsonb->>'demoNamespace'=?
               GROUP BY coverage_json::jsonb->>'demoScenario'""",
            (family_id, child_id, namespace),
        ).fetchall()
        scenarios = {r["scenario"] for r in markers}
        require(scenarios and scenarios <= {"completed", "paused", "ready"} and all(r["n"] == 1 for r in markers),
                "original_dedicated_fixture_marker_missing")
        principal_table = (
            "SELECT id,status,pin_hash,pin_salt,pin_iterations FROM student_principals"
            " WHERE family_id=? AND child_id=?"
        )
        principals = conn.execute(principal_table + (" FOR UPDATE" if lock else ""), (family_id, child_id)).fetchall()
        require(len(principals) == 1 and principals[0]["status"] == "active", "student_principal_not_unique_and_active")
        principal = principals[0]
        require(self.student._verify_pin(self.seed["pin"], principal), "original_fixture_pin_no_longer_matches")

        context = textbook_context(self.textbooks, conn, child)
        choices = []
        seen = set()
        for term in ("upper", "lower"):
            year = context["schoolYearStartYear"]
            effective = self.textbooks.selections(conn, child, year, term)
            require(len(effective) == 4 and {r["subject"] for r in effective} == SUBJECTS,
                    "fixture_semester_selection_changed")
            raw = conn.execute(
                """SELECT subject,edition_id,revision_id,selection_revision,current_node_id
                   FROM learning_textbook_selections WHERE family_id=? AND child_id=? AND school_year_start=?
                   AND semester=? AND grade_revision=? ORDER BY subject""",
                (family_id, child_id, year, term, context["gradeRevision"]),
            ).fetchall()
            selected = [(r["subject"], r["edition_id"], r["revision_id"]) for r in effective]
            seen.update((r[1], r[2]) for r in selected)
            choices.append({"term": term, "raw": raw, "effective": selected})
        require(seen == self.expected_books, "exact_eight_book_scope_changed")
        browser_rows = conn.execute(
            "SELECT COUNT(*) AS n FROM student_trusted_devices WHERE family_id=? AND child_id=? AND principal_id=?",
            (family_id, child_id, principal["id"]),
        ).fetchone()["n"]
        plan = {
            "schemaVersion": PLAN_SCHEMA, "fixture": FIXTURE_NAME, "grade": "primary_1",
            "seedScenarios": sorted(scenarios),
            "identitySha256": digest([parent["id"], family_id, child_id, principal["id"], namespace]),
            "selectionsSha256": digest([context, choices]),
            "selectedBooks": {"upper": 4, "lower": 4},
            "context": context, "originalPinVerified": True, "existingSoftwareBrowserRows": browser_rows,
            "parentStudentAccessCapabilityVerified": True,
            "databaseInserts": WRITE_SET,
            "newSoftwareBrowser": {"purpose": "dedicated courseware acceptance", "label": DEVICE_LABEL},
            "destinations": [{"name": name, "mode": "0600"} for name in STATE_FILES],
            "destinationDirectory": ".local_backups/student-learning-demo-v1",
            "smsRequests": 0, "paidProviderCalls": 0,
        }
        return plan, (parent, child, principal["id"])

    def plan(self):
        require(not self.directory.exists() and not self.directory.is_symlink(), "fixture_destination_already_exists")
        with transaction(self.database, read_only=True) as conn:
            return self._snapshot(conn)[0]

    def recover(self, plan, approval_ref, *, batch):
        from core.security import hash_value, new_token, now_ms

        plan_sha = sha256(plan_bytes(plan)).hexdigest()
        verify_decision(batch, approval_ref, plan_sha)
        require(plan.get("schemaVersion") == PLAN_SCHEMA and plan.get("fixture") == FIXTURE_NAME,
                "plan_schema_or_canonical_bytes_invalid")
        created = {}
        # The exclusive directory creation prevents replacing a concurrent user restore.
        # The ordinary fixture lock holds readers until both files and the rows are ready.
        with reserve_fixture(self.directory) as (write, verify_destination):
            try:
                with transaction(self.database, read_only=False) as conn:
                    fresh, (parent, child, principal_id) = self._snapshot(conn, lock=True)
                    require(fresh == plan, "fixture_plan_drifted")
                    inserts = RecoveryInserts(conn)
                    self.student._assert_formal_learning_access(inserts, child)
                    now = now_ms()
                    client = self.parent._client_device({"label": DEVICE_LABEL, "type": "browser", "platform": "web"})
                    parent_session = self.parent._new_session(now)
                    parent_hash = hash_value(parent_session.access_token)
                    self.parent.repository.create_session(
                        inserts, user_id=parent["id"], device_label=client["label"], device_type=client["type"],
                        device_model=client["model"], device_hardware=client["hardware"], platform=client["platform"],
                        os_version=client["osVersion"], app_version=client["appVersion"], access_hash=parent_hash,
                        refresh_hash=hash_value(parent_session.refresh_token),
                        access_expires_at=parent_session.access_expires_at,
                        refresh_expires_at=parent_session.refresh_expires_at, created_at=now,
                    )
                    created["sessions"] = (self.parent.repository.find_session_by_access_hash(inserts, parent_hash)["id"], parent_hash)
                    device_token = new_token("msd")
                    device_hash = hash_value(device_token)
                    device = self.student.repository.create_trusted_device(
                        inserts, principal_id=principal_id, family_id=child["family_id"], child_id=child["id"],
                        device_token_hash=device_hash, client_device=client,
                        expires_at=now+self.student.device_token_seconds*1000, now=now,
                    )
                    created["student_trusted_devices"] = (device["id"], device_hash)
                    tokens = self.student._new_session_tokens(now)
                    child_session = self.student._create_session(inserts, principal_id=principal_id, device_id=device["id"],
                                                                tokens=tokens, now=now)
                    created["student_sessions"] = (child_session["id"], hash_value(tokens["accessToken"]))
                    parent_tokens = self.parent._session_payload(inserts, parent["id"], parent_session)["tokens"]
                    require(inserts.counts == WRITE_SET, "auth_primitive_write_scope_changed")
                    write("pictures.json", {
                        "schemaVersion": "mira.local-learning-demo.v1", "sample": "pictures", "phone": self.seed["phone"],
                        "stage": "seeded", "pin": self.seed["pin"], "familyId": child["family_id"], "childId": child["id"],
                        "parentTokens": parent_tokens,
                        "recovery": {"operation": "explicit_existing_fixture_recovery", "approvalRef": approval_ref,
                                     "planSha256": plan_sha},
                    })
                    write("courseware-acceptance.storage.json", browser_state(tokens, device_token, device["expires_at"]))
                    verify_destination()
            except CommitOutcomeUnknown:
                # Reconcile only this attempt's newly generated row IDs and hashes.
                try:
                    self._remove_attempt_rows(created)
                except Exception:
                    raise RecoveryBlocked("database_commit_could_not_be_reconciled") from None
                raise RecoveryBlocked("database_commit_failed_attempt_rolled_back") from None

    def _remove_attempt_rows(self, created):
        with transaction(self.database, read_only=False) as conn:
            for table, column in (("student_sessions", "access_hash"), ("student_trusted_devices", "device_token_hash"),
                                  ("sessions", "access_hash")):
                if table in created:
                    conn.execute(f"DELETE FROM {table} WHERE id=? AND {column}=?", created[table])


def browser_state(tokens, device_token, trusted_until):
    from uuid import uuid4

    rows = (
        (acceptance.ACCESS, tokens["accessToken"], tokens["accessTokenExpiresAt"] // 1000),
        ("mira_student_refresh", tokens["refreshToken"], tokens["refreshTokenExpiresAt"] // 1000),
        ("mira_student_device", device_token, trusted_until // 1000),
        ("mira_student_browser_fingerprint", str(uuid4()), trusted_until // 1000),
    )
    assert {row[0] for row in rows} == acceptance.COOKIE_NAMES
    return {"cookies": [{"name": name, "value": value, "domain": "localhost", "path": "/", "expires": expiry,
                         "httpOnly": True, "secure": False, "sameSite": "Lax"} for name, value, expiry in rows], "origins": []}


@contextmanager
def reserve_fixture(path):
    require(path.resolve() == path and path.parent.is_dir(), "fixture_parent_missing_or_linked")
    try:
        path.mkdir(mode=0o700)
    except FileExistsError:
        raise RecoveryBlocked("fixture_destination_already_exists") from None
    directory = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    folder_inode = os.fstat(directory).st_ino
    owned = {}
    success = False

    def still_at_destination():
        return path.is_dir() and not path.is_symlink() and path.stat().st_ino == folder_inode

    def open_owned(name):
        descriptor = os.open(name, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600, dir_fd=directory)
        handle = os.fdopen(descriptor, "wb")
        os.fchmod(handle.fileno(), 0o600)
        owned[name] = os.fstat(handle.fileno()).st_ino
        return handle

    def write(name, value):
        require(name in STATE_FILES, "unexpected_state_file")
        with open_owned(name) as handle:
            handle.write(plan_bytes(value))
            handle.flush()
            os.fsync(handle.fileno())

    def verify_destination():
        require(still_at_destination(), "fixture_destination_changed_concurrently")
        for name, inode in owned.items():
            info = os.stat(name, dir_fd=directory, follow_symlinks=False)
            require(info.st_ino == inode and stat.S_IMODE(info.st_mode) == 0o600, "fixture_file_changed_concurrently")
        os.fsync(directory)

    try:
        os.fchmod(directory, 0o700)
        with open_owned("courseware-acceptance.refresh.lock") as lease:
            fcntl.flock(lease, fcntl.LOCK_EX)
            yield write, verify_destination
            success = True
    finally:
        try:
            if not success:
                for name, inode in owned.items():
                    try:
                        info = os.stat(name, dir_fd=directory, follow_symlinks=False)
                    except FileNotFoundError:
                        continue
                    if stat.S_ISREG(info.st_mode) and info.st_ino == inode:
                        os.unlink(name, dir_fd=directory)
                if still_at_destination() and not any(path.iterdir()):
                    path.rmdir()
        finally:
            os.close(directory)


def plan_bytes(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode()


def verify_decision(batch, record_ref, sha):
    prefix = f"{BATCH}.{DECISIONS}."
    require(record_ref.startswith(prefix), "owner_decision_reference_invalid")
    message_id = record_ref[len(prefix):]
    require(re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}", message_id), "owner_decision_id_invalid")
    decision = batch.get(DECISIONS, {}).get(message_id, {})
    require(decision.get("schemaVersion") == DECISION_SCHEMA and decision.get("confirmedBy") == "owner"
            and decision.get("messageId") == message_id and isinstance(decision.get("userQuote"), str)
            and bool(decision["userQuote"].strip()), "authenticated_owner_decision_missing")
    try:
        stamp = datetime.fromisoformat(decision["receivedAt"].replace("Z", "+00:00"))
    except (KeyError, AttributeError, ValueError):
        raise RecoveryBlocked("owner_decision_timestamp_missing") from None
    require(stamp.tzinfo is not None, "owner_decision_timestamp_missing_timezone")
    require(decision.get("scope") == {"fixture": FIXTURE_NAME, "planSha256": sha, "databaseInserts": WRITE_SET,
                                      "addsDedicatedQaBrowserAuthorization": True}, "owner_decision_scope_mismatch")


def read_plan(path, sha):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid() and info.st_size <= 32_768,
            "private_plan_is_not_owned_regular_file")
    raw = acceptance.private_bytes(path)
    require(re.fullmatch(r"[a-f0-9]{64}", sha) and sha256(raw).hexdigest() == sha, "plan_sha_mismatch")
    data = json.loads(raw)
    require(data.get("schemaVersion") == PLAN_SCHEMA and data.get("fixture") == FIXTURE_NAME
            and plan_bytes(data) == raw, "plan_schema_or_canonical_bytes_invalid")
    return data


def configured_recovery(batch):
    sys.path.insert(0, str(BACKEND))
    from core.config import AppConfig
    from core.database import Database
    from repositories.profile_repository import ProfileRepository
    from repositories.textbook_repository import TextbookRepository
    from services.auth_service import AuthService
    from services.formal_student_learning_access import assert_formal_student_grade_open
    from services.student_auth_service import StudentAuthService

    config = AppConfig.from_env()
    url = config.DATABASE_URL
    require(config.APP_ENV != "test" and url and os.environ.get("APP_DATABASE_URL") == url,
            "managed_application_database_not_available")
    database = Database(url)
    parent = AuthService(url, access_token_seconds=config.AUTH_ACCESS_TOKEN_SECONDS,
                         refresh_token_seconds=config.AUTH_REFRESH_TOKEN_SECONDS)
    student = StudentAuthService(
        url, parent_auth_service=parent, pepper=config.STUDENT_AUTH_PEPPER,
        access_token_seconds=config.STUDENT_ACCESS_TOKEN_SECONDS, refresh_token_seconds=config.STUDENT_REFRESH_TOKEN_SECONDS,
        device_token_seconds=config.STUDENT_DEVICE_TOKEN_SECONDS,
        formal_learning_access_checker=lambda _conn, child: assert_formal_student_grade_open(child),
    )
    return FixtureRecovery(database=database, parent=parent, student=student, profile=ProfileRepository(database),
                           textbooks=TextbookRepository(database), seed=fixture_identity_source(),
                           expected_books=exact_book_scope(batch), directory=acceptance.FIXTURE)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("recovery-plan")
    recover = commands.add_parser("recover-existing")
    recover.add_argument("--plan", required=True, type=Path)
    recover.add_argument("--plan-sha256", required=True)
    recover.add_argument("--owner-confirmation-ref", required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == "recovery-plan":
            batch = read_json(LEDGER)[BATCH]
            sys.stdout.buffer.write(plan_bytes(configured_recovery(batch).plan()))
        else:
            plan = read_plan(args.plan, args.plan_sha256)
            verify_decision(read_json(LEDGER)[BATCH], args.owner_confirmation_ref, args.plan_sha256)
            # Keep the approval record stable during the one scoped operation.
            with file_lock(LEDGER.with_suffix(".lock"), exclusive=True):
                batch = read_json(LEDGER)[BATCH]
                verify_decision(batch, args.owner_confirmation_ref, args.plan_sha256)
                configured_recovery(batch).recover(plan, args.owner_confirmation_ref, batch=batch)
            print(json.dumps({"ok": True, "operation": "existing_fixture_recovered", "planSha256": args.plan_sha256,
                              "databaseInserts": WRITE_SET}))
    except RecoveryBlocked as exc:
        print(json.dumps({"ok": False, "code": str(exc)}), file=sys.stderr)
        return 1
    except Exception:
        # Driver errors, filenames, and client payloads can contain credentials.
        print(json.dumps({"ok": False, "code": "recovery_operation_failed"}), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
