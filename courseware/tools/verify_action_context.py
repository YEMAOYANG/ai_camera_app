"""Version-one, frozen-action provenance for independent speech review.

This extracts authored commands, not observed execution or a teaching verdict.
Engine fingerprints are optional provenance, never an admission gate. Keep v1
stable for evidence replay; a new extraction policy needs a new version.
"""
from copy import deepcopy
from hashlib import sha256


SCHEMA = 'mira.courseware.speech-action-context.v1'
# An exact historical embedded engine artifact, independent of today's kit.
_ENGINE_START = b'\nK.FONT="\'PingFang SC\',\'Hiragino Sans GB\''
_ENGINE_BYTES = 20248
_ENGINE_SHA = '516547761c8c698675dd1b4893a32cafbe58870e622658e5b0a581cd483a8f6a'


def extract(scene, speech_ordinal):
    html = scene.get('content', {}).get('html')
    encoded = html.encode('utf-8') if isinstance(html, str) else b''
    start = encoded.find(_ENGINE_START)
    recognized = start >= 0 and sha256(encoded[start:start + _ENGINE_BYTES]).hexdigest() == _ENGINE_SHA
    commands = [{'actionOrdinal': ordinal, 'action': deepcopy(action)}
                for ordinal, action in enumerate(scene.get('actions', []), 1)
                if action.get('type') == 'widget_setState']
    neighbors = [{'actionOrdinal': ordinal, 'id': action.get('id'), 'text': action.get('text')}
                 for ordinal, action in enumerate(scene.get('actions', []), 1)
                 if action.get('type') == 'speech' and ordinal != speech_ordinal]
    before = [item for item in neighbors if item['actionOrdinal'] < speech_ordinal]
    after = [item for item in neighbors if item['actionOrdinal'] > speech_ordinal]
    content = scene.get('content', {})
    return {'schemaVersion': SCHEMA, 'sceneId': scene.get('id'), 'sceneType': scene.get('type'),
            'speechActionOrdinal': speech_ordinal, 'widgetCommands': commands,
            'contentType': content.get('type'), 'hasInteractiveHtml': isinstance(html, str) and bool(html),
            'hasWidgetStateCommands': bool(commands),
            'quizQuestionIds': [item.get('id') for item in content.get('questions', [])]
                               if scene.get('type') == 'quiz' else [],
            'neighborSpeech': before[-1:] + after[:1],
            'htmlSha256': sha256(encoded).hexdigest() if isinstance(html, str) else None,
            'engineArtifact': {'status': 'known_embedded_bytes' if recognized else 'unrecognized',
                               'sha256': _ENGINE_SHA if recognized else None},
            'executionStatus': 'not_observed', 'timeBasis': 'authored_action_order_only'}
