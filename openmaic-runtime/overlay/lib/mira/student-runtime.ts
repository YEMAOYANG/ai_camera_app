import {
  MIRA_SAMPLE_TEACHER_AVATAR,
  MIRA_SAMPLE_TEACHER_ID,
} from '@/lib/mira/sample-teacher-identity';

export const MIRA_STUDENT_RUNTIME_QUERY_KEY = 'mira';
export const MIRA_STUDENT_RUNTIME_QUERY_VALUE = '1';
export const MIRA_STUDENT_AUTO_PLAY_DEFAULT = true;
const MIRA_STUDENT_AUDIO_START_STORAGE_PREFIX = 'mira:student-audio-start:v1';

type MiraStudentAudioStartStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const MIRA_STUDENT_CHROME_POLICY = Object.freeze({
  enforced: true,
  policyVersion: 'mira-student-chrome.v6',
  marker: 'mira=1',
  locale: 'zh-CN',
  theme: 'light',
  autoPlayDefault: MIRA_STUDENT_AUTO_PLAY_DEFAULT,
  autoPlayPersistence: 'student-session',
  audioStartPersistence: 'classroom-tab-session',
  manualAutoPlayToggleEnabled: true,
  asrEnabled: true,
  asrPersistence: 'student-session',
  manualAsrToggleEnabled: false,
  operatorAsrPreferencePreserved: true,
  operatorChromePreserved: true,
  headerControlsHidden: true,
  exportsHidden: true,
  teacherIdentity: Object.freeze({
    agentId: MIRA_SAMPLE_TEACHER_ID,
    avatar: MIRA_SAMPLE_TEACHER_AVATAR,
  }),
});

export function getMiraStudentAudioStartStorageKey(classroomId: string): string {
  return `${MIRA_STUDENT_AUDIO_START_STORAGE_PREFIX}:${encodeURIComponent(classroomId.trim())}`;
}

export function readMiraStudentAudioStartAccepted(
  storage: MiraStudentAudioStartStorage,
  classroomId: string,
): boolean {
  if (!classroomId.trim()) return false;
  try {
    return storage.getItem(getMiraStudentAudioStartStorageKey(classroomId)) === 'accepted';
  } catch {
    return false;
  }
}

export function rememberMiraStudentAudioStartAccepted(
  storage: MiraStudentAudioStartStorage,
  classroomId: string,
): void {
  if (!classroomId.trim()) return;
  try {
    storage.setItem(getMiraStudentAudioStartStorageKey(classroomId), 'accepted');
  } catch {
    // A blocked sessionStorage must not prevent the explicit play gesture.
  }
}

export const MIRA_STUDENT_CLASSROOM_METADATA = Object.freeze({
  title: 'Mira 学习课堂',
  description: 'Mira 学生互动学习课堂',
  robots: { index: false, follow: false },
  icons: {
    icon: '/mira-classroom-icon.svg',
    shortcut: '/mira-classroom-icon.svg',
    apple: '/mira-classroom-icon.svg',
  },
});

export type MiraStudentChromePolicy = typeof MIRA_STUDENT_CHROME_POLICY;

export function getMiraEffectiveAutoPlayLecture({
  studentMode,
  studentAutoPlayLecture,
  operatorAutoPlayLecture,
}: {
  readonly studentMode: boolean;
  readonly studentAutoPlayLecture: boolean;
  readonly operatorAutoPlayLecture: boolean;
}): boolean {
  return studentMode ? studentAutoPlayLecture : operatorAutoPlayLecture;
}

export function shouldAutoStartMiraStudentSelectedScene({
  studentMode,
  autoPlayLecture,
  audioStartAccepted,
  targetIsPlayableScene,
  continueOperatorPlayback = false,
}: {
  readonly studentMode: boolean;
  readonly autoPlayLecture: boolean;
  readonly audioStartAccepted: boolean;
  readonly targetIsPlayableScene: boolean;
  readonly continueOperatorPlayback?: boolean;
}): boolean {
  return targetIsPlayableScene && (studentMode
    ? autoPlayLecture && audioStartAccepted
    : continueOperatorPlayback);
}

/** Browsers require a direct user gesture before a classroom can reliably play audio. */
export function shouldShowMiraStudentStartGate({
  nativeActivity = false,
  selfNarratedActivity = false,
  studentMode,
  lectureStarted,
  resumeStatus,
  hasScene,
}: {
  nativeActivity?: boolean;
  selfNarratedActivity?: boolean;
  readonly studentMode: boolean;
  readonly lectureStarted: boolean;
  readonly resumeStatus: 'checking' | 'fresh' | 'resumed';
  readonly hasScene: boolean;
}): boolean {
  // Native and released self-narrated activities have direct-gesture controls and no
  // lecture engine; a lecture-start overlay would permanently block them.
  return !nativeActivity && !selfNarratedActivity && studentMode && hasScene && resumeStatus === 'fresh' && !lectureStarted;
}

export function getMiraEffectiveAsrEnabled({
  studentMode,
  operatorAsrEnabled,
}: {
  readonly studentMode: boolean;
  readonly operatorAsrEnabled: boolean;
}): boolean {
  return studentMode || operatorAsrEnabled;
}

/** Student chrome is enabled only for the exact `mira=1` marker. */
export function isMiraStudentRuntimeSearch(search: string): boolean {
  const values = new URLSearchParams(search).getAll(MIRA_STUDENT_RUNTIME_QUERY_KEY);
  return values.length === 1 && values[0] === MIRA_STUDENT_RUNTIME_QUERY_VALUE;
}

/** Server-component equivalent of the exact client-side query check. */
export function isMiraStudentRuntimeParam(value: string | string[] | undefined): boolean {
  return typeof value === 'string' && value === MIRA_STUDENT_RUNTIME_QUERY_VALUE;
}

export function getMiraStudentChromeRuntimePolicy(): MiraStudentChromePolicy {
  return MIRA_STUDENT_CHROME_POLICY;
}
