'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useTheme } from '@/lib/hooks/use-theme';
import { MotionConfig } from 'motion/react';
import { supportedLocales, type Locale } from '@/lib/i18n';
import {
  MIRA_STUDENT_AUTO_PLAY_DEFAULT,
  readMiraStudentAudioStartAccepted,
  rememberMiraStudentAudioStartAccepted,
} from '@/lib/mira/student-runtime';
import {
  createMiraStudentRuntimeEventClient,
  type MiraStudentRuntimeEventClient,
} from '@/lib/mira/student-runtime-events';

const MiraStudentRuntimeContext = createContext(false);
const MiraStudentParentOriginsContext = createContext<readonly string[]>([]);
export const useMiraStudentParentOrigins = () => useContext(MiraStudentParentOriginsContext);
const MiraStudentRuntimeEventContext = createContext<MiraStudentRuntimeEventClient | null>(null);

export interface MiraStudentAutoPlayRuntime {
  readonly autoPlayLecture: boolean;
  readonly autoPlayLectureRef: MutableRefObject<boolean>;
  readonly setAutoPlayLecture: (enabled: boolean) => void;
  /**
   * True after the browser-gesture audio gate has been accepted for this
   * classroom in the current tab session. It lives above the playback chrome
   * and survives a full refresh so a resumed lesson is not presented as new.
   */
  readonly audioStartAccepted: boolean;
  readonly acceptAudioStart: () => void;
}

const MiraStudentAutoPlayRuntimeContext = createContext<MiraStudentAutoPlayRuntime | null>(null);

function MiraStudentAutoPlaySession({
  studentMode,
  classroomId,
  children,
}: {
  readonly studentMode: boolean;
  readonly classroomId: string;
  readonly children: ReactNode;
}) {
  const [autoPlayLecture, setAutoPlayLectureState] = useState(MIRA_STUDENT_AUTO_PLAY_DEFAULT);
  const autoPlayLectureRef = useRef(MIRA_STUDENT_AUTO_PLAY_DEFAULT);
  const [audioStartAccepted, setAudioStartAccepted] = useState(() =>
    studentMode && typeof window !== 'undefined'
      ? readMiraStudentAudioStartAccepted(window.sessionStorage, classroomId)
      : false,
  );
  const setAutoPlayLecture = useCallback((enabled: boolean) => {
    autoPlayLectureRef.current = enabled;
    setAutoPlayLectureState(enabled);
  }, []);
  const acceptAudioStart = useCallback(() => {
    setAudioStartAccepted(true);
    if (studentMode && typeof window !== 'undefined') {
      rememberMiraStudentAudioStartAccepted(window.sessionStorage, classroomId);
    }
  }, [classroomId, studentMode]);
  const autoPlayRuntime = useMemo<MiraStudentAutoPlayRuntime | null>(
    () =>
      studentMode
        ? {
            autoPlayLecture,
            autoPlayLectureRef,
            setAutoPlayLecture,
            audioStartAccepted,
            acceptAudioStart,
          }
        : null,
    [acceptAudioStart, audioStartAccepted, autoPlayLecture, setAutoPlayLecture, studentMode],
  );

  return (
    <MiraStudentAutoPlayRuntimeContext.Provider value={autoPlayRuntime}>
      {children}
    </MiraStudentAutoPlayRuntimeContext.Provider>
  );
}

type StoredTheme = 'light' | 'dark' | 'system';

function applyStudentDocumentPreferences() {
  const root = document.documentElement;
  root.lang = 'zh-CN';
  root.classList.remove('dark');
  root.style.colorScheme = 'light';
  root.setAttribute('data-mira-student-theme', 'storybook');
}

function MiraStudentPreferences({ onReady }: { readonly onReady: () => void }) {
  const { locale, setRuntimeLocale } = useI18n();
  const { theme, setRuntimeTheme } = useTheme();

  // Snapshot the operator preferences before applying the classroom-only
  // override. Runtime setters leave storage untouched; cleanup restores the
  // provider state so client-side operator navigation cannot inherit student
  // presentation settings either.
  useLayoutEffect(() => {
    let rawTheme: string | null = null;
    let rawLocale: string | null = null;
    try {
      rawTheme = localStorage.getItem('theme');
      rawLocale = localStorage.getItem('locale');
    } catch {
      // Storage may be unavailable; the in-memory provider values still give
      // us a safe operator fallback for cleanup.
    }
    const previousTheme: StoredTheme =
      rawTheme === 'light' || rawTheme === 'dark' || rawTheme === 'system' ? rawTheme : theme;
    const previousLocale: Locale = supportedLocales.some((item) => item.code === rawLocale)
      ? (rawLocale as Locale)
      : locale;
    const root = document.documentElement;
    const previousDocument = {
      lang: root.lang,
      dark: root.classList.contains('dark'),
      colorScheme: root.style.colorScheme,
      studentTheme: root.getAttribute('data-mira-student-theme'),
    };

    applyStudentDocumentPreferences();
    onReady();

    return () => {
      setRuntimeLocale(previousLocale);
      setRuntimeTheme(previousTheme);
      root.lang = previousDocument.lang;
      root.classList.toggle('dark', previousDocument.dark);
      root.style.colorScheme = previousDocument.colorScheme;
      if (previousDocument.studentTheme === null) root.removeAttribute('data-mira-student-theme');
      else root.setAttribute('data-mira-student-theme', previousDocument.studentTheme);
    };
    // This is deliberately mount-only: rerunning it after the override changes
    // theme/locale would replace the operator snapshot with student values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (locale !== 'zh-CN') setRuntimeLocale('zh-CN');
    if (theme !== 'light') setRuntimeTheme('light');

    applyStudentDocumentPreferences();
  }, [locale, setRuntimeLocale, setRuntimeTheme, theme]);

  return null;
}

export function MiraStudentRuntimeProvider({
  parentOrigins = [],
  studentMode,
  classroomId,
  entry,
  children,
}: {
  readonly studentMode: boolean;
  readonly classroomId: string;
  readonly entry?: string;
  readonly parentOrigins?: readonly string[];
  readonly children: ReactNode;
}) {
  const [preferencesReady, setPreferencesReady] = useState(!studentMode);
  const markPreferencesReady = useCallback(() => setPreferencesReady(true), []);
  const runtimeEvents = useMemo(
    () =>
      studentMode && typeof window !== 'undefined'
        ? createMiraStudentRuntimeEventClient({ classroomId, entry })
        : null,
    [classroomId, entry, studentMode],
  );

  useEffect(() => {
    // Published textbooks read their starting position with the page directory.
    if (!runtimeEvents || /^tbpub_[a-f0-9]{24}$/.test(classroomId)) return;
    void runtimeEvents.resume().catch((error) => {
      console.error('[Mira Runtime] Failed to resume authoritative event stream', error);
    });
  }, [classroomId, runtimeEvents]);

  return (
    <MiraStudentParentOriginsContext.Provider value={parentOrigins}>
    <MiraStudentRuntimeContext.Provider value={studentMode}>
      <MiraStudentRuntimeEventContext.Provider value={runtimeEvents}>
        <MiraStudentAutoPlaySession
          key={studentMode ? `student:${classroomId}` : 'operator'}
          studentMode={studentMode}
          classroomId={classroomId}
        >
          {studentMode && <MiraStudentPreferences onReady={markPreferencesReady} />}
          {studentMode && !preferencesReady ? (
            <div
              data-mira-chrome="loading"
              className="flex h-screen items-center justify-center bg-slate-50 text-slate-600"
            >
              课程加载中…
            </div>
          ) : studentMode ? (
            <MotionConfig reducedMotion="user">{children}</MotionConfig>
          ) : (
            children
          )}
        </MiraStudentAutoPlaySession>
      </MiraStudentRuntimeEventContext.Provider>
    </MiraStudentRuntimeContext.Provider>
    </MiraStudentParentOriginsContext.Provider>
  );
}

export function useMiraStudentRuntime(): boolean {
  return useContext(MiraStudentRuntimeContext);
}

export function useMiraStudentAutoPlayRuntime(): MiraStudentAutoPlayRuntime | null {
  return useContext(MiraStudentAutoPlayRuntimeContext);
}

export function useMiraStudentRuntimeEvents(): MiraStudentRuntimeEventClient | null {
  return useContext(MiraStudentRuntimeEventContext);
}
