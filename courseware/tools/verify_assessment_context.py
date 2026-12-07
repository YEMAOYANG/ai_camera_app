"""Teaching-only descriptions of picture assessments derived from the current lesson."""
from hashlib import sha256
from pathlib import Path
import re

FIELD = 'teachingAssessmentContext'
PROMPT = Path(__file__).parent / 'prompts/verify_teaching_assessment_context.v1.md'
VERSION = 1
MAX_PICTURES = 24
MAX_PICTURE_BYTES = 16 * 1024**2
PICTURE = re.compile(r'/api/classroom-media/[\w-]+/media/[\w-]*?([a-f0-9]{64})\.(png|jpg|jpeg|webp)')
GOAL = re.compile(r'goal-[1-9][0-9]*|keyPoint|difficultPoint')
IDENTIFIER = re.compile(r'[A-Za-z0-9_-]{1,128}')


def policy(goal):
    if not isinstance(goal, str) or not GOAL.fullmatch(goal):
        raise ValueError('Invalid teaching assessment goal')
    return {'version': VERSION, 'goalId': goal}


def evidence_goal(evidence):
    if FIELD not in evidence:
        return None
    value = evidence[FIELD]
    if (not isinstance(value, dict) or type(value.get('version')) is not int
            or value != policy(value.get('goalId'))):
        raise ValueError('Invalid teaching assessment evidence policy')
    return value['goalId']


def enrich(items, body, solve_items, goal):
    goal_policy = policy(goal)
    selected = next((item for item in items if item['id'] == goal), None)
    if selected is None:
        raise ValueError('Unknown teaching assessment goal')
    assessed = {item['id']: item for item in solve_items}
    questions, attachments, unique = [], [], set()
    for number, scene in enumerate(body['scenes'], 1):
        if scene['type'] != 'quiz':
            continue
        for question in scene['content']['questions']:
            item = assessed[question['id']]
            if not IDENTIFIER.fullmatch(scene['id']) or not IDENTIFIER.fullmatch(item['id']):
                raise ValueError('Teaching assessment needs exact quiz and question identifiers')
            pictures = []
            for role, visual in item['visuals']:
                if visual.get('kind') != 'image':
                    continue
                src = visual.get('src', '')
                match = PICTURE.fullmatch(src)
                if match is None:
                    raise ValueError('Teaching assessment requires content-addressed original pictures')
                name = src.rsplit('/', 1)[1]
                purpose = f"assessment:{scene['id']}:{item['id']}:{role}"
                pictures.append({'role': role, 'pictureReference': purpose, 'sha256': match[1]})
                attachments.append((purpose, visual))
                unique.add(name)
            if pictures:
                questions.append({'sceneId': scene['id'], 'sceneNumber': number, 'questionId': item['id'],
                    'question': item['question'], 'options': item['options'], 'pictures': pictures})
    if not questions or len(unique) > MAX_PICTURES or len(attachments) > 2 * MAX_PICTURES:
        raise ValueError('Teaching assessment exceeds its original-picture scope or budget')
    selected[FIELD] = {**goal_policy, 'scope': 'authored_assessment_only', 'questions': questions}
    selected['visuals'] = [*selected['visuals'], *attachments]


def check_files(items, images):
    attached = {}
    for item in items:
        context = item.get(FIELD)
        if context is None:
            continue
        indices = {picture['for']: picture['attachment'] for picture in item['pictures'] if 'attachment' in picture}
        for question in context['questions']:
            for picture in question['pictures']:
                path = Path(images[indices[picture['pictureReference']] - 1])
                attached[path] = picture['sha256']
    total = 0
    for path, expected in attached.items():
        total += path.stat().st_size
        if total > MAX_PICTURE_BYTES:
            raise ValueError('Teaching assessment picture bytes exceed the budget')
        if sha256(path.read_bytes()).hexdigest() != expected:
            raise ValueError('Teaching assessment picture differs from the current body SHA')
