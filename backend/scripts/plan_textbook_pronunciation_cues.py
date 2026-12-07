"""Print a sealed, offline pronunciation cue plan for an exact textbook lesson."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from content.textbook_catalog import digest
from content.textbook_pinyin_pronunciation import (
    _FIVE_FOUR_AOE_LESSON_BINDING, _FIVE_FOUR_IUU_LESSON_BINDING,
    provider_body, provider_pronunciation, select_policy,
)
from core.errors import ApiError


SCHEMA = 'mira.operator.textbook-pronunciation-cue-plan.v1'
IDENTIFIER = re.compile(r'[a-z0-9][a-z0-9-]{0,79}')
BINDING_FIELDS = ('editionId', 'alignmentRevisionId', 'nodeId', 'gradeCode', 'subject')
LESSON_CUES = {
    _FIVE_FOUR_AOE_LESSON_BINDING: (
        ('a', 'ɑ', ('ā', 'á', 'ǎ', 'à')),
        ('o', 'o', ('ō', 'ó', 'ǒ', 'ò')),
        ('e', 'e', ('ē', 'é', 'ě', 'è')),
    ),
    _FIVE_FOUR_IUU_LESSON_BINDING: (
        ('i', 'i', ('ī', 'í', 'ǐ', 'ì')),
        ('u', 'u', ('ū', 'ú', 'ǔ', 'ù')),
        ('umlaut-u', 'ü', ('ǖ', 'ǘ', 'ǚ', 'ǜ')),
    ),
}


def build_plan(binding, *, teaching_revision, lesson_sha256):
    """Seal cue semantics and exact provider bodies without preparing a dispatch."""
    if not isinstance(binding, dict) or set(binding) != set(BINDING_FIELDS):
        raise ValueError('Expected the exact five-field textbook binding')
    if any(not isinstance(binding[field], str) for field in BINDING_FIELDS):
        raise ValueError('Textbook binding fields must be strings')
    rows = LESSON_CUES.get(tuple(binding[field] for field in BINDING_FIELDS))
    if rows is None:
        raise ValueError('No offline cue list for this exact textbook lesson')
    if not isinstance(teaching_revision, str) or not IDENTIFIER.fullmatch(teaching_revision):
        raise ValueError('Expected a teaching revision identifier')
    if not isinstance(lesson_sha256, str) or not re.fullmatch(r'[0-9a-f]{64}', lesson_sha256):
        raise ValueError('Expected the exact authored lesson SHA-256')

    policy = select_policy(binding)
    version = policy['policyVersion']
    requests = {}
    cues = []
    for vowel, natural, tones in rows:
        for tone, symbol in enumerate((natural, *tones)):
            source_text = symbol
            body = provider_body(source_text, policy_version=version)
            profile = provider_pronunciation(source_text, policy_version=version)
            request_sha = profile['providerBodySha256']
            requests.setdefault(request_sha, {
                'providerBodySha256': request_sha,
                'ssmlSha256': profile['ssmlSha256'],
                'body': body,
            })
            cues.append({
                'id': f'{vowel}-tone-{tone}' if tone else f'{vowel}-natural',
                'symbol': symbol,
                'kind': 'tone' if tone else 'natural',
                'tone': tone or None,
                'registeredPhoneme': policy['symbols'][symbol]['ph'],
                'pronunciationProfile': profile,
            })

    plan = {
        'schemaVersion': SCHEMA,
        'status': 'prepared-not-dispatched',
        'binding': dict(binding),
        'teachingRevision': teaching_revision,
        'lessonSha256': lesson_sha256,
        'policyVersion': version,
        'policySha256': digest(policy),
        'provider': policy['providerId'],
        'model': policy['modelId'],
        'voice': policy['voiceId'],
        'endpointPath': policy['endpointPath'],
        'cues': cues,
        'requestsByProviderBodySha256': requests,
        'uniqueRequestBodyCount': len(requests),
        'formalUseAllowed': False,
        'requiredReview': 'native-speaker listening on every exact final clip plus child playback',
    }
    return {**plan, 'planSha256': digest(plan)}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for field in ('edition-id', 'alignment-revision-id', 'node-id', 'grade-code', 'subject',
                  'teaching-revision', 'lesson'):
        parser.add_argument(f'--{field}', required=True)
    args = parser.parse_args(argv)
    binding = dict(zip(BINDING_FIELDS, (
        args.edition_id, args.alignment_revision_id, args.node_id, args.grade_code, args.subject)))
    try:
        lesson_sha = hashlib.sha256(Path(args.lesson).read_bytes()).hexdigest()
        plan = build_plan(binding, teaching_revision=args.teaching_revision, lesson_sha256=lesson_sha)
    except (OSError, ValueError, ApiError) as error:
        parser.exit(2, f'Could not plan pronunciation cues: {error}\n')
    print(json.dumps(plan, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
