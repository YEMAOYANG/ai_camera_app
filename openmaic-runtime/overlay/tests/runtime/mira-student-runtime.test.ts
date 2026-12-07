import { describe, expect, it } from 'vitest';
import {
  getMiraEffectiveAsrEnabled,
  getMiraEffectiveAutoPlayLecture,
  getMiraStudentAudioStartStorageKey,
  getMiraStudentChromeRuntimePolicy,
  isMiraStudentRuntimeParam,
  isMiraStudentRuntimeSearch,
  MIRA_STUDENT_CLASSROOM_METADATA,
  readMiraStudentAudioStartAccepted,
  rememberMiraStudentAudioStartAccepted,
  shouldAutoStartMiraStudentSelectedScene,
  shouldShowMiraStudentStartGate,
} from '@/lib/mira/student-runtime';

describe('Mira student runtime marker', () => {
  it('enables student chrome only for the exact mira=1 value', () => {
    expect(isMiraStudentRuntimeSearch('?mira=1')).toBe(true);
    expect(isMiraStudentRuntimeSearch('?course=math&mira=1')).toBe(true);
    expect(isMiraStudentRuntimeSearch('mira=1')).toBe(true);

    for (const search of ['', '?mira=0', '?mira=true', '?MIRA=1', '?mira=1%20', '?mira=1&mira=0']) {
      expect(isMiraStudentRuntimeSearch(search)).toBe(false);
    }
    expect(isMiraStudentRuntimeParam('1')).toBe(true);
    expect(isMiraStudentRuntimeParam(undefined)).toBe(false);
    expect(isMiraStudentRuntimeParam(['1'])).toBe(false);
    expect(isMiraStudentRuntimeParam('0')).toBe(false);
  });

  it('publishes the exact student chrome health attestation', () => {
    expect(getMiraStudentChromeRuntimePolicy()).toEqual({
      enforced: true,
      policyVersion: 'mira-student-chrome.v6',
      marker: 'mira=1',
      locale: 'zh-CN',
      theme: 'light',
      autoPlayDefault: true,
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
      teacherIdentity: {
        agentId: 'mira-sample-teacher',
        avatar: '/avatars/teacher-2.png',
      },
    });
  });

  it('remembers the accepted audio gate only for the same classroom tab session', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };

    expect(readMiraStudentAudioStartAccepted(storage, 'classroom-1')).toBe(false);
    rememberMiraStudentAudioStartAccepted(storage, 'classroom-1');
    expect(readMiraStudentAudioStartAccepted(storage, 'classroom-1')).toBe(true);
    expect(readMiraStudentAudioStartAccepted(storage, 'classroom-2')).toBe(false);
    expect(getMiraStudentAudioStartStorageKey('classroom-1')).not.toBe(
      getMiraStudentAudioStartStorageKey('classroom-2'),
    );
  });

  it('isolates student auto-play from the persisted operator preference', () => {
    expect(
      getMiraEffectiveAutoPlayLecture({
        studentMode: true,
        studentAutoPlayLecture: false,
        operatorAutoPlayLecture: true,
      }),
    ).toBe(false);
    expect(
      getMiraEffectiveAutoPlayLecture({
        studentMode: true,
        studentAutoPlayLecture: true,
        operatorAutoPlayLecture: false,
      }),
    ).toBe(true);
    expect(
      getMiraEffectiveAutoPlayLecture({
        studentMode: false,
        studentAutoPlayLecture: false,
        operatorAutoPlayLecture: true,
      }),
    ).toBe(true);
    expect(
      getMiraEffectiveAutoPlayLecture({
        studentMode: false,
        studentAutoPlayLecture: true,
        operatorAutoPlayLecture: false,
      }),
    ).toBe(false);
  });

  it('auto-starts a manually selected lesson scene only after the student audio gate', () => {
    expect(
      shouldAutoStartMiraStudentSelectedScene({
        studentMode: true,
        autoPlayLecture: true,
        audioStartAccepted: true,
        targetIsPlayableScene: true,
      }),
    ).toBe(true);

    for (const disabled of [
      { studentMode: false },
      { autoPlayLecture: false },
      { audioStartAccepted: false },
      { targetIsPlayableScene: false },
    ]) {
      expect(
        shouldAutoStartMiraStudentSelectedScene({
          studentMode: true,
          autoPlayLecture: true,
          audioStartAccepted: true,
          targetIsPlayableScene: true,
          ...disabled,
        }),
      ).toBe(false);
    }
  });

  it('continues an already playing operator preview on manual navigation, never a paused preview or pending page', () => {
    const input = { studentMode: false, autoPlayLecture: false, audioStartAccepted: false,
      targetIsPlayableScene: true, continueOperatorPlayback: true };
    expect(shouldAutoStartMiraStudentSelectedScene(input)).toBe(true);
    expect(shouldAutoStartMiraStudentSelectedScene({ ...input, continueOperatorPlayback: false })).toBe(false);
    expect(shouldAutoStartMiraStudentSelectedScene({ ...input, targetIsPlayableScene: false })).toBe(false);
    expect(shouldAutoStartMiraStudentSelectedScene({ ...input, studentMode: true })).toBe(false);
  });

  it('requires one explicit audio-start gesture only for an unstarted student classroom', () => {
    expect(
      shouldShowMiraStudentStartGate({
        studentMode: true,
        lectureStarted: false,
        resumeStatus: 'fresh',
        hasScene: true,
        selfNarratedActivity: true,
      }),
    ).toBe(false);
    expect(
      shouldShowMiraStudentStartGate({
        studentMode: true,
        lectureStarted: false,
        resumeStatus: 'fresh',
        hasScene: true,
        nativeActivity: true,
      }),
    ).toBe(false);
    expect(
      shouldShowMiraStudentStartGate({
        studentMode: true,
        lectureStarted: false,
        resumeStatus: 'fresh',
        hasScene: true,
      }),
    ).toBe(true);
    expect(
      shouldShowMiraStudentStartGate({
        studentMode: true,
        lectureStarted: true,
        resumeStatus: 'fresh',
        hasScene: true,
      }),
    ).toBe(false);
    expect(
      shouldShowMiraStudentStartGate({
        studentMode: true,
        lectureStarted: false,
        resumeStatus: 'fresh',
        hasScene: false,
      }),
    ).toBe(false);
    expect(
      shouldShowMiraStudentStartGate({
        studentMode: false,
        lectureStarted: false,
        resumeStatus: 'fresh',
        hasScene: true,
      }),
    ).toBe(false);
    expect(
      shouldShowMiraStudentStartGate({
        studentMode: true,
        lectureStarted: false,
        resumeStatus: 'checking',
        hasScene: true,
      }),
    ).toBe(false);
    expect(
      shouldShowMiraStudentStartGate({
        studentMode: true,
        lectureStarted: false,
        resumeStatus: 'resumed',
        hasScene: true,
      }),
    ).toBe(false);
  });

  it('keeps student ASR enabled without changing the operator preference', () => {
    expect(getMiraEffectiveAsrEnabled({ studentMode: true, operatorAsrEnabled: false })).toBe(true);
    expect(getMiraEffectiveAsrEnabled({ studentMode: true, operatorAsrEnabled: true })).toBe(true);
    expect(getMiraEffectiveAsrEnabled({ studentMode: false, operatorAsrEnabled: false })).toBe(
      false,
    );
    expect(getMiraEffectiveAsrEnabled({ studentMode: false, operatorAsrEnabled: true })).toBe(true);
  });

  it('uses neutral classroom metadata and icons in student mode', () => {
    expect(MIRA_STUDENT_CLASSROOM_METADATA).toEqual({
      title: 'Mira 学习课堂',
      description: 'Mira 学生互动学习课堂',
      robots: { index: false, follow: false },
      icons: {
        icon: '/mira-classroom-icon.svg',
        shortcut: '/mira-classroom-icon.svg',
        apple: '/mira-classroom-icon.svg',
      },
    });
    expect(JSON.stringify(MIRA_STUDENT_CLASSROOM_METADATA).toLowerCase()).not.toContain('openmaic');
  });
});
