from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import dataclass
from email.message import Message
from hashlib import sha256
from http.cookies import SimpleCookie
from io import StringIO
import json
import os
from pathlib import Path
import stat
from tempfile import TemporaryDirectory
from threading import Barrier
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlparse

from courseware.tools import student_acceptance_recovery as recovery
from courseware.tools import student_acceptance_state as acceptance


MESSAGE_ID = "10310637-19b2-44f6-9c26-ede111111111"
APPROVAL_REF = f"{recovery.BATCH}.{recovery.DECISIONS}.{MESSAGE_ID}"


def approval(plan):
    return {recovery.DECISIONS: {MESSAGE_ID: {
        "schemaVersion": recovery.DECISION_SCHEMA,
        "confirmedBy": "owner",
        "messageId": MESSAGE_ID,
        "userQuote": "Approve the test fixture plan including its new QA browser authorization.",
        "receivedAt": "2026-11-20T04:01:00Z",
        "scope": {
            "fixture": recovery.FIXTURE_NAME,
            "planSha256": sha256(recovery.plan_bytes(plan)).hexdigest(),
            "databaseInserts": recovery.WRITE_SET.copy(),
            "addsDedicatedQaBrowserAuthorization": True,
        },
    }}}


class ApprovalTests(unittest.TestCase):
    def setUp(self):
        self.plan = {"schemaVersion": recovery.PLAN_SCHEMA, "fixture": recovery.FIXTURE_NAME}
        self.raw = recovery.plan_bytes(self.plan)
        self.digest = sha256(self.raw).hexdigest()

    def test_requires_private_exact_plan_bytes_and_matching_owner_scope(self):
        batch = approval(self.plan)
        recovery.verify_decision(batch, APPROVAL_REF, self.digest)
        for field, value in (("planSha256", "0" * 64), ("addsDedicatedQaBrowserAuthorization", False),
                             ("fixture", "another_fixture")):
            with self.subTest(field=field):
                batch = approval(self.plan)
                batch[recovery.DECISIONS][MESSAGE_ID]["scope"][field] = value
                with self.assertRaisesRegex(recovery.RecoveryBlocked, "owner_decision_scope_mismatch"):
                    recovery.verify_decision(batch, APPROVAL_REF, self.digest)
        with TemporaryDirectory() as temporary:
            plan = Path(temporary) / "plan.json"
            plan.write_bytes(self.raw)
            plan.chmod(0o600)
            self.assertEqual(recovery.read_plan(plan, self.digest), self.plan)
            with self.assertRaisesRegex(recovery.RecoveryBlocked, "plan_sha_mismatch"):
                recovery.read_plan(plan, "0" * 64)
            plan.chmod(0o644)
            with self.assertRaisesRegex(ValueError, "must be private"):
                recovery.read_plan(plan, self.digest)

    def test_missing_decision_exits_before_reserving_a_destination_or_connecting(self):
        with TemporaryDirectory() as temporary:
            directory = Path(temporary)
            ledger = directory / "ledger.json"
            ledger.write_text(json.dumps({recovery.BATCH: {}}))
            plan = directory / "plan.json"
            plan.write_bytes(self.raw)
            plan.chmod(0o600)
            with (patch.object(recovery, "LEDGER", ledger),
                  patch.object(recovery, "configured_recovery") as configured,
                  redirect_stdout(StringIO()) as stdout, redirect_stderr(StringIO()) as stderr):
                status = recovery.main(["recover-existing", "--plan", str(plan), "--plan-sha256", self.digest,
                                        "--owner-confirmation-ref", APPROVAL_REF])
            self.assertEqual(status, 1)
            self.assertEqual(stdout.getvalue(), "")
            self.assertEqual(json.loads(stderr.getvalue())["code"], "authenticated_owner_decision_missing")
            configured.assert_not_called()
            self.assertFalse(ledger.with_suffix(".lock").exists())

    def test_refuses_auth_helper_mutation_outside_authorized_inserts(self):
        connection = Mock()
        with self.assertRaisesRegex(recovery.RecoveryBlocked, "auth_primitive_write_scope_changed"):
            recovery.RecoveryInserts(connection).execute("UPDATE student_principals SET status=?", ("active",))
        connection.execute.assert_not_called()


@dataclass(frozen=True)
class FixtureSetup:
    parent_token: str
    child_id: str
    family_id: str
    old_student_token: str
    current_books: set


@unittest.skipUnless(os.environ.get("MIRA_ACCEPTANCE_RECOVERY_TEST_DB"),
                     "explicitly supply an isolated PostgreSQL recovery test database")
class IsolatedPostgresRecoveryTest(unittest.TestCase):
    SEED = {"phone": "13800002967", "pin": "3140", "name": "验收测试孩子", "grade": "primary_1"}
    TABLES = (
        "app_settings", "children", "devices", "families", "family_members", "learning_review_runs",
        "learning_textbook_selections", "learning_textbook_selection_events", "student_pairing_codes",
        "sms_codes", "student_principals", "users", *recovery.WRITE_SET,
    )

    def setUp(self):
        self.enterContext(patch("dotenv.load_dotenv", return_value=False))
        from tests.support import fresh_test_config, validated_test_database_url

        url = validated_test_database_url(os.environ["MIRA_ACCEPTANCE_RECOVERY_TEST_DB"])
        if not urlparse(url).path.startswith("/mira_test_acceptancerecovery"):
            self.fail("Use a separate database dedicated to acceptance recovery tests")
        self.enterContext(patch.dict(os.environ, APP_DATABASE_URL=url, APP_TEST_DATABASE_URL=url, APP_ENV="test",
                                     MIRA_PROCESS_ROLE="api-passive", LEARNING_TTS_PROVIDER="voxcpm2",
                                     LEARNING_MEDIA_WORKER_ENABLED="0"))

        from app import create_app
        from core.database import Database
        from repositories.profile_repository import ProfileRepository
        from repositories.textbook_repository import TextbookRepository
        from services.formal_student_learning_access import assert_formal_student_grade_open
        from services.service_factory import auth_service, student_auth_service
        self.database = Database(url)
        self.app = create_app(fresh_test_config(DATABASE_URL=url))
        self.app.extensions["mira_formal_learning_access_checker"] = (
            lambda _conn, child: assert_formal_student_grade_open(child)
        )
        self.client = self.app.test_client()
        self.textbooks = TextbookRepository(self.database)
        self.books = set()
        self.fixture = self.create_existing_fixture()
        scratch = self.enterContext(TemporaryDirectory())
        self.destination = Path(scratch).resolve() / "student-learning-demo-v1"
        with self.app.app_context():
            self.operator = recovery.FixtureRecovery(
                database=self.database, parent=auth_service(), student=student_auth_service(),
                profile=ProfileRepository(self.database), textbooks=self.textbooks, seed=self.SEED,
                expected_books=self.books, directory=self.destination,
            )

    def create_existing_fixture(self):
        from core.security import now_ms
        from services.learning_evidence_service import digest
        from services.textbook_learning_service import school_term, textbook_context
        from tests.support import request_debug_code
        from tests.test_textbook_learning import sample

        phone = self.SEED["phone"]
        code = request_debug_code(self.client, phone)
        logged_in = self.client.post("/api/auth/sms/login", json={"phone": phone, "code": code})
        self.assertEqual(logged_in.status_code, 200)
        parent_token = logged_in.json["tokens"]["accessToken"]
        account = logged_in.json["user"]["id"]
        family = logged_in.json["family"]["id"]
        headers = {"Authorization": f"Bearer {parent_token}"}
        parent = self.client.post("/api/setup/parent-identity", headers=headers,
                                  json={"displayName": "家长", "relationship": "妈妈", "relationshipKey": "mom"})
        self.assertEqual(parent.status_code, 200)
        created = self.client.post("/api/setup/child", headers=headers, json={
            "name": self.SEED["name"], "nickname": self.SEED["name"], "gradeCode": "primary_1",
            "schoolYearStartYear": school_term()[0],
        })
        self.assertEqual(created.status_code, 200, (created.json or {}).get("error"))
        child_id = created.json["child"]["id"]
        pair = self.client.post(f"/api/v2/parent/children/{child_id}/student-access/pairing-codes",
                                headers=headers, json={"pin": self.SEED["pin"]})
        self.assertEqual(pair.status_code, 200, (pair.json or {}).get("error"))
        student = self.client.post("/api/v2/student/auth/pair", json={
            "pairingCode": pair.json["pairingCode"],
            "clientDevice": {"label": "Original test browser", "type": "browser", "platform": "web"},
        })
        self.assertEqual(student.status_code, 200, (student.json or {}).get("error"))
        now = now_ms()
        selected = set()
        with self.database.transaction() as conn:
            child = self.textbooks.child(conn, family, child_id)
            context = textbook_context(self.textbooks, conn, child)
            for term in ("upper", "lower"):
                for subject in sorted(recovery.SUBJECTS):
                    manifest = sample()
                    edition = f"isolated-{term}-{subject}"
                    manifest.update(editionId=edition, revisionId="metadata-1", subject=subject, volume=term,
                                    units=[], coverage={"status": "index_only"})
                    manifest["source"]["resourceId"] = edition
                    self.textbooks.import_revision(conn, manifest, now)
                    self.textbooks.select(conn, child=child, manifest=manifest, year=context["schoolYearStartYear"],
                                          semester=term, expected_revision=0, current_node=None, confirmed_by=account, now=now)
                    key = (edition, "metadata-1")
                    self.books.add(key)
                    if context["semester"] == term:
                        selected.add(key)
            namespace = "learning_demo_v1_pictures_" + digest([family, child_id])[:16]
            marker = json.dumps({"demoScenario": "ready", "demoNamespace": namespace})
            conn.execute("""INSERT INTO learning_review_runs (id,family_id,child_id,week_start,task_id,grade_code,
                         grade_revision,status,reminder_status,total_questions,estimated_seconds,coverage_json,policy_json,
                         created_at,updated_at) VALUES (?,?,?,'2026-11-16','recovery-fixture-task','primary_1',1,
                         'ready','none',1,1,?,'{}',?,?)""", ("qa-fixture-marker", family, child_id, marker, now, now))
        return FixtureSetup(parent_token, child_id, family, student.json["tokens"]["accessToken"], selected)

    def row_hashes(self):
        with recovery.transaction(self.database, read_only=True) as conn:
            return {table: {sha256(recovery.plan_bytes(row)).hexdigest() for row in
                            conn.execute(f"SELECT * FROM {table}").fetchall()} for table in self.TABLES}

    def test_read_only_plan_rejects_absence_non_uniqueness_and_drift(self):
        from psycopg.errors import ReadOnlySqlTransaction

        before = self.row_hashes()
        with self.assertRaises(ReadOnlySqlTransaction):
            with recovery.transaction(self.database, read_only=True) as conn:
                conn.execute("UPDATE users SET account_status='active'")
        plan = self.operator.plan()
        self.assertNotIn(self.SEED["phone"], json.dumps(plan))
        self.assertEqual(self.row_hashes(), before)
        self.assertFalse(self.destination.exists())
        with patch.dict(self.SEED, {"phone": "13800002968"}):
            with self.assertRaisesRegex(recovery.RecoveryBlocked, "original_parent_absent_or_not_unique"):
                self.operator.plan()
        # The real users table prevents duplicate phones. Simulate its count result to exercise the refusal.
        duplicate = Mock()
        duplicate.execute.return_value.fetchone.return_value = {"n": 2}
        with self.assertRaisesRegex(recovery.RecoveryBlocked, "original_parent_absent_or_not_unique"):
            self.operator._snapshot(duplicate)
        with self.database.transaction() as conn:
            conn.execute("UPDATE learning_textbook_selections SET selection_revision=selection_revision+1 WHERE child_id=?",
                         (self.fixture.child_id,))
        changed = self.row_hashes()
        with self.assertRaisesRegex(recovery.RecoveryBlocked, "fixture_plan_drifted"):
            self.operator.recover(plan, APPROVAL_REF, batch=approval(plan))
        self.assertEqual(self.row_hashes(), changed)
        self.assertFalse(self.destination.exists())

    def test_written_state_failure_rolls_back_every_auth_insert_and_leaves_no_state(self):
        before = self.row_hashes()
        plan = self.operator.plan()
        with patch.object(recovery, "browser_state", side_effect=OSError("test-state-write-failure")):
            with self.assertRaises(OSError):
                self.operator.recover(plan, APPROVAL_REF, batch=approval(plan))
        self.assertEqual(self.row_hashes(), before)
        self.assertFalse(self.destination.exists())

    def test_unconfirmed_commit_cleans_only_its_own_three_rows(self):
        from core.database import DatabaseConnection

        before = self.row_hashes()
        plan = self.operator.plan()
        original = DatabaseConnection.commit
        lost_response = True

        def commit(conn):
            nonlocal lost_response
            original(conn)
            if lost_response:
                lost_response = False
                raise OSError("synthetic commit response loss")

        with patch.object(DatabaseConnection, "commit", new=commit):
            with self.assertRaisesRegex(recovery.RecoveryBlocked, "database_commit_failed_attempt_rolled_back"):
                self.operator.recover(plan, APPROVAL_REF, batch=approval(plan))
        self.assertEqual(self.row_hashes(), before)
        self.assertFalse(self.destination.exists())

    def test_concurrent_recover_only_creates_three_rows_and_ordinary_apis_accept_them(self):
        before = self.row_hashes()
        plan = self.operator.plan()
        grant = approval(plan)
        start = Barrier(2)

        def attempt():
            start.wait(timeout=5)
            try:
                self.operator.recover(plan, APPROVAL_REF, batch=grant)
            except recovery.RecoveryBlocked as exc:
                return str(exc)
            return "recovered"

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = [executor.submit(attempt) for _ in range(2)]
            self.assertCountEqual([job.result(timeout=20) for job in outcomes],
                                  ["recovered", "fixture_destination_already_exists"])
        after = self.row_hashes()
        for table, old in before.items():
            self.assertTrue(old <= after[table], table)
            self.assertEqual(len(after[table]) - len(old), recovery.WRITE_SET.get(table, 0), table)
        for filename in recovery.STATE_FILES:
            self.assertEqual(stat.S_IMODE((self.destination / filename).stat().st_mode), 0o600)
        manifest = json.loads(acceptance.private_bytes(self.destination / "pictures.json"))
        self.assertEqual(manifest["familyId"], self.fixture.family_id)
        self.assertEqual(manifest["childId"], self.fixture.child_id)
        self.assertEqual(manifest["recovery"]["approvalRef"], APPROVAL_REF)
        parent = {"Authorization": f"Bearer {manifest['parentTokens']['accessToken']}"}
        session = self.client.get("/api/auth/session", headers=parent)
        self.assertEqual(session.status_code, 200)
        self.assertEqual(session.json["family"]["id"], self.fixture.family_id)
        child = self.client.get("/api/children/current", headers=parent)
        self.assertEqual(child.status_code, 200)
        self.assertEqual(child.json["child"]["id"], self.fixture.child_id)

        def normal_student_route(path, method, cookie):
            self.assertEqual((path, method), ("/api/auth/me", "GET"))
            cookies = SimpleCookie(cookie)
            result = self.client.get("/api/v2/student/me", headers={"Authorization": f"Bearer {cookies[acceptance.ACCESS].value}"})
            return result.status_code, Message(), result.json

        self.assertEqual(acceptance.ensure_state(self.destination, request=normal_student_route)["mode"], "existing")
        state = json.loads(acceptance.private_bytes(self.destination / "courseware-acceptance.storage.json"))
        access = next(row["value"] for row in state["cookies"] if row["name"] == acceptance.ACCESS)
        directory = self.client.get("/api/v2/student/learning/textbooks", headers={"Authorization": f"Bearer {access}"})
        self.assertEqual(directory.status_code, 200)
        self.assertEqual({(r["editionId"], r["revisionId"]) for r in directory.json["books"] if r["selected"]},
                         self.fixture.current_books)
        old = self.client.get("/api/v2/student/me", headers={"Authorization": f"Bearer {self.fixture.old_student_token}"})
        self.assertEqual(old.status_code, 200)
