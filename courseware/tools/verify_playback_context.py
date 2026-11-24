"""V2 authored playback evidence, independent of today's renderer or game kit.

This is the frozen script and screen, never a claim that a child saw, heard or
completed it. Keep this policy stable once independent evidence has been saved.
"""
from copy import deepcopy
from html.parser import HTMLParser
from hashlib import sha256
from pathlib import PurePosixPath

from courseware.tools import game_audio
from courseware.tools.check import MEDIA_URL, strings


SCHEMA = 'mira.courseware.playback-review-context.v2'


class _Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.elements, self.words, self.hidden = [], [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.hidden += 1
        fields = {key: value for key, value in attrs
                  if key in ('id', 'alt', 'aria-label', 'title', 'src', 'data-semantic-diagram')}
        if fields:
            self.elements.append({'tag': tag, **fields})

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.hidden = max(0, self.hidden - 1)

    def handle_data(self, data):
        if not self.hidden and data.strip():
            self.words.append(data.strip())


def scenes(body):
    """Ordered lecture actions, their actual screen, and honest cue ownership."""
    references = game_audio.cue_speech_references(body)
    game_only = game_audio.game_only_speech_ids(body)
    result = []
    for number, scene in enumerate(body.get('scenes', []), 1):
        content = scene.get('content', {})
        screen = {'contentType': content.get('type')}
        if scene.get('type') == 'slide':
            screen['canvas'] = deepcopy(content.get('canvas'))
        elif scene.get('type') == 'interactive':
            document = _Document()
            document.feed(content.get('html', ''))
            screen.update(documentElements=document.elements, documentText=document.words,
                          authoredHtmlSha256=sha256(content.get('html', '').encode()).hexdigest())
        # Quiz solutions and analyses never enter speech/teaching context.
        elif scene.get('type') == 'quiz':
            screen['questionIds'] = [q.get('id') for q in content.get('questions', [])]
        visuals = []
        if scene.get('type') in ('slide', 'interactive'):
            seen = set()
            for value in strings(content):
                for match in MEDIA_URL.finditer(value):
                    src = match.group()
                    suffix = PurePosixPath(src.split('?', 1)[0]).suffix.lower()
                    if suffix in ('.png', '.jpg', '.jpeg', '.webp') and src not in seen:
                        seen.add(src)
                        visuals.append(('scene %d authored picture' % number, {'kind': 'image', 'src': src}))
            screen['pictureSources'] = [visual['src'] for _, visual in visuals]
        actions, recordings = [], []
        for ordinal, action in enumerate(scene.get('actions', []), 1):
            row = {'actionOrdinal': ordinal, 'action': deepcopy(action)}
            if (scene.get('id'), action.get('id')) in game_only:
                recordings.append(row)
            else:
                actions.append(row)
        result.append({'schemaVersion': SCHEMA, 'scene': number, 'sceneId': scene.get('id'),
                       'type': scene.get('type'), 'title': scene.get('title'),
                       'orderedLectureActions': actions, 'gameOnlyRecordings': recordings,
                       'screen': screen,
                       'cueSpeechReferences': [deepcopy(row) for row in references
                                              if row['sourceSceneId'] == scene.get('id')
                                              or row['targetSceneId'] == scene.get('id')],
                       'executionStatus': 'authored_not_observed', 'visuals': visuals})
    return result


def without_visuals(scene):
    return {key: value for key, value in scene.items() if key != 'visuals'}


def speech_context(ordered, number, action_id):
    scene = ordered[number - 1]
    previous = ordered[number - 2] if number > 1 else None
    only = any(row['action'].get('id') == action_id for row in scene['gameOnlyRecordings'])
    return {'schemaVersion': SCHEMA, 'currentScene': without_visuals(scene),
            'precedingScene': without_visuals(previous) if previous else None,
            'playbackRole': 'game-recording-only' if only else 'lecture',
            'executionStatus': 'authored_not_observed'}


def speech_visuals(ordered, number):
    return [visual for scene in ordered[max(0, number - 2):number] for visual in scene['visuals']]
