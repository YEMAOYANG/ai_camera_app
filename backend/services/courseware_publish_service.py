"""Read and publish a light lesson directory without generation or remote calls.

Layout: identity.json (editionId, revisionId, nodeId, teachingRevision, title,
objective, teacherCode, authorModels, estimatedMinutes; optional confirmation and directoryAliasNodeIds),
body.json, media/<sha256>.<ext>,
official-notes.json, brief.json, audit-receipt.json, play-receipt.json, verification.json, roster.json.
Identity authorModels lists every model that wrote pages, lines or questions;
verification.verifier.model must differ from each, case-insensitively.
estimatedMinutes is a required integer from 5 to 120. Confirmation contains
userQuote, confirmedAt (with timezone), confirmedBy='owner', authorAttestation.
An optional identity.manifest permits offline checks; otherwise the repository
supplies the registered alignment manifest. The studentActivityControls opt-in
replays local lesson source in a temporary workspace. Check and dry run leave
the package, classroom storage and database unchanged.
"""
import hashlib
import importlib.util
import json
from pathlib import Path
import time

from content import g7_owner_decisions
from content.courseware_release import build_release, require, validate_light_release
from content.textbook_catalog import (
    PERIOD_GROUP_PIN, digest, lesson_release_aliases, lesson_section_nodes, reviewed_directory_period_group,
)
from content.textbook_release import validate_release


def _checker_module():
    # Backend-only test invocations do not put the repository root on sys.path.
    path = Path(__file__).resolve().parents[2] / 'courseware/tools/check.py'
    spec = importlib.util.spec_from_file_location('mira_courseware_check', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CoursewarePublishService:
    def __init__(self, repository, *, classroom_directory, manifest=None, checker=None, clock=None):
        self.repository = repository
        self.classroom_directory = Path(classroom_directory)
        self.manifest = manifest
        check_module = _checker_module()
        self.checker = checker or check_module.check_classroom
        self.apply_g7_owner_waiver = check_module.apply_g7_owner_waiver
        self.clock = clock or (lambda: int(time.time() * 1000))

    def _inputs(self, lesson_dir, confirmation, *, restored_source_root=None):
        root = Path(lesson_dir).resolve()

        def read(name):
            path = root / name
            require(not path.is_symlink(), 'lesson_symlink')
            return json.loads(path.read_text(encoding='utf-8'))
        def read_optional(name):
            path = root / name
            if not path.exists():
                return None
            require(not path.is_symlink() and path.is_file(), 'lesson_symlink')
            return json.loads(path.read_text(encoding='utf-8'))
        identity = read('identity.json')
        manifest = self.manifest or identity.get('manifest')
        if manifest is None:
            require(self.repository is not None, 'manifest_missing')
            with self.repository.transaction() as conn:
                revision = self.repository.get_revision(conn, identity['editionId'], identity['revisionId'])
                require(revision is not None, 'manifest_missing')
                manifest = self.repository.manifest(revision)
                require(digest(manifest) == revision['manifest_sha256'], 'manifest_mismatch')
        decisions_path = root / g7_owner_decisions.FILENAME
        adjudication_requested = decisions_path.exists() or decisions_path.is_symlink()
        adjudication = None
        if adjudication_requested:
            require(not (root / 'owner-waiver.json').exists() and not (root / 'owner-waiver.json').is_symlink(),
                    'g7_owner_decisions_conflict_with_waiver')
            raw, reviewed = g7_owner_decisions.read_inputs(body=root / 'body.json', notes=root / 'official-notes.json',
                verification=root / 'verification.json', decisions=decisions_path)
        else:
            reviewed = {'body': read('body.json'), 'notes': read('official-notes.json')}
        inputs = {'identity': identity, 'manifest': manifest, 'body': reviewed['body'],
            'notes': reviewed['notes'], 'brief': read('brief.json'),
            'receipt': read('audit-receipt.json'), 'playReceipt': read('play-receipt.json'),
            'verification': reviewed['verification'] if adjudication_requested else read('verification.json'),
            'ownerWaiver': read_optional('owner-waiver.json'),
            'roster': read('roster.json'), 'confirmation': confirmation if confirmation is not None else identity.get('confirmation')}
        media_dir = root / 'media'
        require(media_dir.is_dir() and not media_dir.is_symlink(), 'media_missing')
        media = {}
        for path in sorted(media_dir.iterdir()):
            require(path.is_file() and not path.is_symlink(), 'media_invalid')
            media[path.name] = path.read_bytes()
        if adjudication_requested:
            adjudication = g7_owner_decisions.validate(raw, reviewed, identity, media_dir)
        if restored_source_root is not None:
            inputs['restoredSourceRoot'] = Path(restored_source_root)
        inputs['media'] = media
        grade = manifest.get('gradeCode', '')
        grade = int(grade.split('_')[1]) if grade.startswith('primary_') and grade.split('_')[1].isdigit() else None
        marked_voice_options = {}
        marked_path = root / 'marked-classroom-voice'
        if 'markedClassroomVoice' in identity or marked_path.exists() or marked_path.is_symlink():
            from courseware.tools import marked_classroom_voice as recorded
            require('markedClassroomVoice' in identity, 'marked_voice_evidence_unrequested')
            try:
                recorded_voice = recorded.validate_bundle(marked_path, inputs['body'], media_dir,
                    identity=identity, source_root=restored_source_root, now_ms=self.clock())
            except (OSError, ValueError, KeyError, TypeError, recorded.marked.ApiError,
                    recorded.marked.transport_tools.PronunciationProbeError):
                raise ValueError('marked_voice_evidence_invalid') from None
            require(identity['markedClassroomVoice'] == digest(recorded_voice.playback_metadata),
                    'marked_voice_evidence_identity_mismatch')
            marked_voice_options['marked_voice'] = recorded_voice
            inputs['markedVoice'] = recorded_voice.playback_metadata
        issues = self.checker(inputs['body'], media_dir, notes=inputs['notes'], roster=inputs['roster'],
            receipt=inputs['receipt'], play_receipt=inputs['playReceipt'], verification=inputs['verification'],
            grade=grade, teaching=True, require_play=True, **marked_voice_options)
        if adjudication is None:
            inputs['gateIssues'] = self.apply_g7_owner_waiver(
                issues, inputs['ownerWaiver'], inputs['body'], inputs['notes'], inputs['verification'])
        else:
            inputs['gateIssues'] = g7_owner_decisions.apply_to_issues(issues, adjudication)
            inputs['ownerAdjudication'] = adjudication
        return inputs

    def check(self, lesson_dir, *, confirmation=None, restored_source_root=None):
        inputs = None
        try:
            inputs = self._inputs(lesson_dir, confirmation, restored_source_root=restored_source_root)
            prepared = build_release(inputs)
            errors = validate_light_release(prepared, inputs['manifest'])
        except (OSError, ValueError, KeyError, TypeError) as exc:
            return {'ok': False, 'errors': [str(exc)], 'issues': inputs['gateIssues'] if inputs else []}
        return {'ok': not errors, 'errors': errors, 'issues': inputs['gateIssues'], 'prepared': prepared,
            'gates': {**prepared['frozen']['coursewareLight']['gates'], 'G8': {'passed': not errors}}}

    def _materialize(self, prepared, media):
        root = self.classroom_directory.resolve()
        classroom_id = prepared['release']['classroomId']
        for entry in prepared['frozen']['media']:
            raw = media[entry['sourceName']]
            require(hashlib.sha256(raw).hexdigest() == entry['sha256'], 'media_hash_mismatch')
            target = root / classroom_id / entry['relative']
            require(not any(p.is_symlink() for p in (target, target.parent, target.parent.parent)), 'media_conflict')
            target.parent.mkdir(parents=True, exist_ok=True)
            try:
                with target.open('xb') as stream:
                    stream.write(raw)
            except FileExistsError:
                require(target.is_file() and target.read_bytes() == raw, 'media_conflict')

    def _predecessors(self, conn, frozen):
        b = frozen['textbookBinding']
        return conn.execute("SELECT * FROM learning_textbook_course_builds WHERE edition_id=? AND revision_id=? "
            "AND node_id=? AND part_index=? AND status='published' AND content_key<>? FOR UPDATE",
            (b['editionId'], b['alignmentRevisionId'], b['nodeId'], b['partIndex'], frozen['contentKey'])).fetchall()

    @staticmethod
    def _open_sessions(conn, predecessors):
        return sum(conn.execute("SELECT COUNT(*) AS count FROM learning_sessions WHERE course_id=? "
            "AND course_version=? AND status='in_progress'", (row['course_id'], row['course_version'])).fetchone()['count']
            for row in predecessors)

    def _require_directory_ownership(self, conn, frozen, manifest):
        binding = frozen['textbookBinding']
        node_id = binding['nodeId']
        group = reviewed_directory_period_group(manifest, node_id)
        if group is not None:
            require(node_id == group['nodeIds'][0], 'directory_period_group_primary_required')
            members = group['nodeIds']
            placeholders = ','.join('?' for _ in members)
            rows = conn.execute('SELECT node_id,input_json FROM learning_textbook_course_builds '
                "WHERE edition_id=? AND part_index=1 AND status='published' "
                f'AND node_id IN ({placeholders})', (binding['editionId'], *members)).fetchall()
            for row in rows:
                identity = self.repository.parse(row['input_json']).get('identity') or {}
                require(row['node_id'] == node_id and PERIOD_GROUP_PIN in identity, 'directory_alias_conflict')
                try:
                    prior_aliases = lesson_release_aliases(manifest, node_id, identity)
                except ValueError:
                    raise ValueError('directory_alias_conflict') from None
                require(prior_aliases == tuple(members[1:]), 'directory_alias_conflict')
            return
        siblings = [node for node in lesson_section_nodes(manifest, node_id) if node != node_id]
        if not siblings:
            return
        aliases = frozen['identity'].get('directoryAliasNodeIds', [])
        placeholders = ','.join('?' for _ in siblings)
        rows = conn.execute('SELECT node_id,input_json FROM learning_textbook_course_builds '
            'WHERE edition_id=? AND revision_id=? AND part_index=1 AND status=\'published\' '
            f'AND node_id IN ({placeholders})',
            (binding['editionId'], binding['alignmentRevisionId'], *siblings)).fetchall()
        for row in rows:
            existing = self.repository.parse(row['input_json'])
            existing_aliases = (existing.get('identity') or {}).get('directoryAliasNodeIds', [])
            require(row['node_id'] not in aliases and node_id not in existing_aliases,
                    'directory_alias_conflict')

    def publish(self, lesson_dir, *, confirmation=None, apply=False):
        inputs = self._inputs(lesson_dir, confirmation)
        prepared = build_release(inputs)
        frozen, course, review = (prepared[key] for key in ('frozen', 'course', 'review'))
        result = {'ok': True, 'applied': False, 'created': False, 'contentKey': frozen['contentKey'],
            'classroomId': prepared['release']['classroomId'], 'courseId': course['id'],
            'courseVersion': course['version'], 'releaseSha256': prepared['release']['sha256'],
            'status': 'plan', 'archiveStatus': 'archive pending', 'retiredBuilds': 0, 'openSessionsOnRetiredBuilds': 0}
        require(self.repository is not None, 'repository_missing')
        if not apply:
            with self.repository.transaction() as conn:
                # Dry runs need no row locks or immutable file writes.
                b = frozen['textbookBinding']
                self._require_directory_ownership(conn, frozen, inputs['manifest'])
                rows = conn.execute("SELECT * FROM learning_textbook_course_builds WHERE edition_id=? AND revision_id=? "
                    "AND node_id=? AND part_index=? AND status='published' AND content_key<>?",
                    (b['editionId'], b['alignmentRevisionId'], b['nodeId'], b['partIndex'], frozen['contentKey'])).fetchall()
                current = self.repository.get_build(conn, frozen['contentKey'])
                if current is not None:
                    require(current['status'] != 'retired', 'build_retired')
                    if current['status'] == 'published':
                        require(self.repository.parse(current['review_json']) == review, 'review_conflict')
                result.update(retiredBuilds=len(rows), openSessionsOnRetiredBuilds=self._open_sessions(conn, rows))
            return result
        self._materialize(prepared, inputs['media'])
        with self.repository.transaction() as conn:
            b = frozen['textbookBinding']
            revision = conn.execute('SELECT * FROM learning_textbook_revisions WHERE edition_id=? '
                'AND revision_id=? AND retired_at IS NULL FOR UPDATE', (b['editionId'], b['alignmentRevisionId'])).fetchone()
            require(revision is not None and revision['manifest_sha256'] == digest(inputs['manifest'])
                    and self.repository.manifest(revision) == inputs['manifest'], 'manifest_mismatch')
            self._require_directory_ownership(conn, frozen, inputs['manifest'])
            timestamp = self.clock()
            build, _ = self.repository.reserve_build(conn, frozen, timestamp)
            require(build['status'] != 'retired', 'build_retired')
            require(build['status'] in ('prepared', 'published'), 'build_status_invalid')
            if build['status'] == 'published':
                require(self.repository.parse(build['review_json']) == review, 'review_conflict')
            old = conn.execute('SELECT * FROM learning_courses WHERE id=? AND version=? FOR UPDATE',
                (course['id'], course['version'])).fetchone()
            if old is not None:
                require(self.repository.parse(old['content_json']) == prepared['content_json']
                        and old['status'] == 'published' and old['quality_status'] == 'released'
                        and old.get('retired_at') is None and old['content_origin'] == course['content_origin'], 'course_conflict')
            else:
                require(build['status'] == 'prepared', 'course_conflict')
                conn.execute("INSERT INTO learning_courses (id,version,grade_code,subject,node_code,title,objective,status,"
                    "content_json,content_origin,quality_status,published_at,created_at,updated_at) "
                    "VALUES (?,?,?,?,?,?,?,'published',?,?,'released',?,?,?)",
                    (course['id'], course['version'], course['grade_code'], course['subject'], course['node_code'],
                     course['title'], course['objective'], course['content_json'], course['content_origin'], timestamp, timestamp, timestamp))
            created = self.repository.bind_published(conn, build, course, review, timestamp)
            saved = self.repository.get_build(conn, frozen['contentKey'])
            stored_course = conn.execute('SELECT * FROM learning_courses WHERE id=? AND version=?',
                (course['id'], course['version'])).fetchone()
            require(validate_release(saved, inputs['manifest'], stored_course) == prepared['release'], 'release_invalid')
            predecessors = self._predecessors(conn, frozen) if created else []
            sessions = self._open_sessions(conn, predecessors)
            if predecessors:
                conn.execute("UPDATE learning_textbook_course_builds SET status='retired', updated_at=? "
                    "WHERE edition_id=? AND revision_id=? AND node_id=? AND part_index=? AND status='published' AND content_key<>?",
                    (timestamp, b['editionId'], b['alignmentRevisionId'], b['nodeId'], b['partIndex'], frozen['contentKey']))
                # The archive catalog treats a published course without a published build as a formal release.
                for row in predecessors:
                    conn.execute("UPDATE learning_courses SET status='retired', quality_status='superseded', "
                        "retired_at=COALESCE(retired_at, ?), updated_at=? WHERE id=? AND version=?",
                        (timestamp, timestamp, row['course_id'], row['course_version']))
            result.update(applied=True, created=created, status='published', retiredBuilds=len(predecessors),
                openSessionsOnRetiredBuilds=sessions)
            scopes = conn.execute('SELECT content_key FROM course_storage_scopes WHERE classroom_id=?',
                (prepared['release']['classroomId'],)).fetchall()
            result['registered'] = any(row['content_key'] == frozen['contentKey'] for row in scopes)
            result['archiveStatus'] = 'registered' if result['registered'] else 'archive pending'
        return result

    def status(self, content_key=None, *, classroom_id=None):
        require(bool(content_key) != bool(classroom_id), 'status_identity_invalid')
        if content_key:
            require(len(content_key) == 64 and all(c in '0123456789abcdef' for c in content_key), 'status_identity_invalid')
        else:
            require(classroom_id.startswith('tbpub_') and len(classroom_id) == 30
                    and all(c in '0123456789abcdef' for c in classroom_id[6:]), 'status_identity_invalid')
        with self.repository.transaction() as conn:
            if content_key:
                build = self.repository.get_build(conn, content_key)
                classroom_id = 'tbpub_' + content_key[:24]
            else:
                candidates = conn.execute('SELECT * FROM learning_textbook_course_builds WHERE content_key LIKE ?',
                    (classroom_id[6:] + '%',)).fetchall()
                require(len(candidates) <= 1, 'classroom_ambiguous')
                build = candidates[0] if candidates else None
            scopes = conn.execute('SELECT storage_id,scope_key,content_key FROM course_storage_scopes WHERE classroom_id=?',
                (classroom_id,)).fetchall()
        registered = build is not None and any(s['content_key'] == build['content_key'] for s in scopes)
        return {'classroomId': classroom_id, 'contentKey': build['content_key'] if build else content_key,
            'status': build['status'] if build else 'not_found', 'registered': registered,
            'archiveStatus': 'registered' if registered else 'archive pending'}
