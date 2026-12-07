"""Reuse a teacher's recorded lesson line as a replayable game cue."""
import json
import re
from hashlib import sha256

from backend.content.textbook_interactive_narration import (
    AUDIO_SCRIPT, CUE_SCHEMA, CUE_SCRIPT, IDENTITY, bind_interactive_audio,
    interactive_cues, without_audio_helper,
)


_OPEN = f'<script type="application/json" id="{CUE_SCRIPT}" data-courseware-reused-audio>'
_MANIFEST = re.compile(re.escape(_OPEN) + r'([^<]*)</script>')
LOCAL_CUE_POLICY = 'scene-or-teaching-v2'


def _speech(body):
    return {line['id']: (scene['id'], line)
            for scene in body['scenes'] if scene['type'] != 'quiz'
            for line in scene.get('actions', []) if line['type'] == 'speech'}


def _line(scene, speech, action_id, *, allow_local=False):
    source = speech.get(action_id) if isinstance(action_id, str) else None
    if not source or (source[0] == scene['id'] and not allow_local):
        raise ValueError('game audio must reference speech from another teaching scene')
    line = source[1]
    if any(action['type'] == 'speech' and action is not line and action['text'].strip() == line['text'].strip()
           for action in scene.get('actions', [])):
        raise ValueError('game audio must not duplicate a speech in the same scene')
    return line


def compile_cues(body, requests, teacher_ids, *, versions=None):
    if not requests:
        return
    speech = _speech(body)
    for scene in body['scenes']:
        if scene['id'] not in requests:
            continue
        references = requests[scene['id']]
        version = (versions or {}).get(scene['id'], 1)
        if type(version) is not int or version not in (1, 2):
            raise ValueError('gameAudioVersion must be 1 or 2')
        html = scene['content']['html']
        if interactive_cues(html) or AUDIO_SCRIPT in html:
            raise ValueError('game audio must use the generated narration manifest and player')
        if not isinstance(references, dict) or not 1 <= len(references) <= 120:
            raise ValueError('gameAudio must map cue ids to teacher action ids')
        cues = []
        for cue_id, action_id in references.items():
            if (not isinstance(cue_id, str) or not IDENTITY.fullmatch(cue_id)
                    or not isinstance(action_id, str) or action_id not in teacher_ids):
                raise ValueError('game audio must reference a recorded teacher line')
            line = _line(scene, speech, action_id, allow_local=version == 2)
            cues.append({'id': cue_id, 'text': line['text'].strip(), 'speechId': action_id})
        manifest = {'schemaVersion': CUE_SCHEMA, 'cues': cues}
        if version == 2:
            manifest['recordingPolicy'] = LOCAL_CUE_POLICY
        payload = json.dumps(manifest, ensure_ascii=False,
                             separators=(',', ':')).replace('<', r'\u003c')
        scene['content']['html'] = html.replace('</head>', _OPEN + payload + '</script></head>', 1)


def _recordings(body):
    speech = None
    for scene in body.get('scenes', []):
        content = scene.get('content', {})
        html = content.get('html', '')
        if scene.get('type') != 'interactive' or not isinstance(html, str) or _OPEN not in html:
            continue
        manifests = _MANIFEST.findall(html)
        if len(manifests) != 1:
            raise ValueError('invalid game audio manifest')
        if speech is None:
            speech = _speech(body)
        parsed = interactive_cues(html)
        manifest = json.loads(manifests[0])
        policy = manifest.get('recordingPolicy')
        if policy is not None and policy != LOCAL_CUE_POLICY:
            raise ValueError('unsupported game audio recording policy')
        cues = manifest['cues']
        if len(cues) != len(parsed):
            raise ValueError('invalid game audio manifest')
        urls = {}
        for cue, validated in zip(cues, parsed):
            line = _line(scene, speech, cue.get('speechId'), allow_local=policy == LOCAL_CUE_POLICY)
            if validated['text'] != line['text'].strip():
                raise ValueError('game cue text differs from the recorded teacher line')
            urls[validated['id']] = line.get('audioUrl')
        clean = without_audio_helper(html, source_media=True)
        yield content, clean, urls


def cue_speech_references(body):
    """Validated frozen bindings, without inferring teaching quality or observed execution."""
    recordings = list(_recordings(body))  # Validate the whole inventory before returning any associations.
    if not recordings:
        return []
    scenes = body.get('scenes', [])
    sources = {}
    for number, scene in enumerate(scenes, 1):
        for ordinal, action in enumerate(scene.get('actions', []), 1):
            if action.get('type') == 'speech':
                if action.get('id') in sources:
                    raise ValueError('ambiguous game audio speech id')
                sources[action.get('id')] = (number, scene, ordinal, action)
    result = []
    for content, _clean, _urls in recordings:
        targets = [(number, scene) for number, scene in enumerate(scenes, 1) if scene.get('content') is content]
        if len(targets) != 1:
            raise ValueError('ambiguous game audio target scene')
        target_number, target = targets[0]
        manifest = json.loads(_MANIFEST.findall(content['html'])[0])
        for cue in manifest['cues']:
            number, source, ordinal, action = sources[cue['speechId']]
            result.append({'sourceSceneId': source['id'], 'sourceSceneNumber': number,
                           'sourceSceneType': source['type'], 'sourceContentType': source.get('content', {}).get('type'),
                           'speechId': action['id'], 'actionOrdinal': ordinal, 'text': action['text'],
                           'targetSceneId': target['id'], 'targetSceneNumber': target_number, 'cueId': cue['id'],
                           'recordingPolicy': manifest.get('recordingPolicy', 'teaching-v1')})
    return result


def game_only_speech_ids(body):
    """Only explicitly opted-in, same-scene v2 cues leave that scene's lecture queue."""
    if not any(json.loads(_MANIFEST.findall(content['html'])[0]).get('recordingPolicy') == LOCAL_CUE_POLICY
               for content, _clean, _urls in _recordings(body)):
        return set()  # Do not add a new identity restriction to legacy v1 gate/replay inputs.
    return {(item['sourceSceneId'], item['speechId']) for item in cue_speech_references(body)
            if item['recordingPolicy'] == LOCAL_CUE_POLICY and item['sourceSceneId'] == item['targetSceneId']}


def authoring_warnings(body):
    """Report true dual-delivery structure; legitimate teaching reuse is not a failure."""
    references = cue_speech_references(body)
    digest = sha256(json.dumps(body, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    return [dict(gate='G3', code='game_cue_spoken_on_slide', severity='warn', scene=item['sourceSceneNumber'],
                 detail=(json.dumps({**item, 'bodySha256': digest,
                                    'textSha256': sha256(item['text'].encode('utf-8')).hexdigest()},
                                   ensure_ascii=False, separators=(',', ':'))
                         + '; this source slide speaks the reused cue automatically; independently review its '
                         'relevance to that slide. Dual-purpose teaching can be valid; this is not a G7 verdict.'))
            for item in references if item['sourceSceneType'] == item['sourceContentType'] == 'slide']


def bind_recordings(body):
    for content, _clean, urls in _recordings(body):
        content['html'] = bind_interactive_audio(content['html'], urls, body['stage']['id'],
                                                source_media=True, coalesce_repeats=True)


def verify_recordings(body, *, before_voice=False):
    """Remove only exact compiler audio bindings from a pre-voice review comparison."""
    for content, clean, urls in _recordings(body):
        if before_voice and not any(urls.values()):
            expected = clean
        else:
            expected = bind_interactive_audio(content['html'], urls, body['stage']['id'], source_media=True)
        if content['html'] != expected:
            raise ValueError('game audio does not match its recorded teacher lines')
        if before_voice:
            content['html'] = clean
