const EVENT_SCHEMA = 'mira.openmaic.student-runtime-event.v1' as const;
const RECEIPT_SCHEMA = 'mira.openmaic.student-runtime-event-receipt.v1' as const;
const STATE_VERSION = 1 as const;
const STORAGE_PREFIX = 'mira:student-runtime-events:v1:';

export type MiraInteractionOperation = {
  readonly objectiveIndex: number;
  readonly controlSelector: string;
  readonly action: 'click' | 'fill' | 'range' | 'select';
  readonly value: string;
  readonly feedbackText: string;
};

export type MiraStudentSceneIdentity = {
  readonly sceneIndex: number;
  readonly sceneId: string;
};
type SceneIdentity = MiraStudentSceneIdentity;

export type MiraStudentRuntimeEvent =
  | {
      readonly schemaVersion: typeof EVENT_SCHEMA;
      readonly sequence: number;
      readonly type: 'scene_entered';
      readonly payload: SceneIdentity;
    }
  | {
      readonly schemaVersion: typeof EVENT_SCHEMA;
      readonly sequence: number;
      readonly type: 'action_completed';
      readonly payload: SceneIdentity & { readonly actionId: string };
    }
  | {
      readonly schemaVersion: typeof EVENT_SCHEMA;
      readonly sequence: number;
      readonly type: 'section_speech_completed';
      readonly payload: SceneIdentity & { readonly actionId: string };
    }
  | {
      readonly schemaVersion: typeof EVENT_SCHEMA;
      readonly sequence: number;
      readonly type: 'answer_submitted';
      readonly payload: SceneIdentity & {
        readonly questionId: string;
        readonly response: string | readonly string[];
        readonly attemptNumber: 1;
      };
    }
  | {
      readonly schemaVersion: typeof EVENT_SCHEMA;
      readonly sequence: number;
      readonly type: 'asr_transcribed';
      readonly payload: SceneIdentity & {
        readonly turnId: string;
        readonly transcript: string;
      };
    }
  | {
      readonly schemaVersion: typeof EVENT_SCHEMA;
      readonly sequence: number;
      readonly type: 'interaction_completed';
      readonly payload: SceneIdentity & MiraInteractionOperation;
    }
  | {
      readonly schemaVersion: typeof EVENT_SCHEMA;
      readonly sequence: number;
      readonly type: 'interaction_operation';
      readonly payload: SceneIdentity & { readonly contractSha256: string;
        readonly operationId: string; readonly operation: Record<string, unknown> };
    }
  | {
      readonly schemaVersion: typeof EVENT_SCHEMA;
      readonly sequence: number;
      readonly type: 'classroom_completed';
      readonly payload: SceneIdentity;
    };

type EventType = MiraStudentRuntimeEvent['type'];
type EventPayload<T extends EventType> = Extract<MiraStudentRuntimeEvent, { type: T }>['payload'];

interface PendingEvent {
  readonly eventKey: string;
  readonly event: MiraStudentRuntimeEvent;
}

interface StoredState {
  readonly version: typeof STATE_VERSION;
  runtimeSessionId: string | null;
  nextSequence: number;
  pending: PendingEvent | null;
  emittedKeys: string[];
  completed: boolean;
}

interface RuntimeStatus {
  readonly ok: true;
  readonly schemaVersion: typeof RECEIPT_SCHEMA;
  readonly runtimeSessionId: string;
  readonly entry?: string;
  readonly lastSequence: number;
  readonly nextSequence: number;
  readonly completed: boolean;
  readonly completionReady: boolean;
  readonly answeredQuestionIds: readonly string[];
  readonly completedInteractionObjectiveIndexes?: readonly number[];
  readonly completedActionSceneIds?: readonly string[];
  readonly classroomId?: string;
  readonly learningSessionId?: string;
  readonly releaseId?: string;
  readonly resumeScene?: SceneIdentity | null;
  readonly courseInteractionState?: { readonly contractSha256: string; readonly scenes: Record<string, unknown>;
    readonly sourceContexts?: Record<string, unknown> };
}

interface RuntimeReceipt {
  readonly ok: true;
  readonly sequence: number;
  readonly completed?: boolean;
  readonly receiptSha256: string;
}

export interface MiraStudentRuntimeEventClient {
  readonly entry?: string;
  resume(): Promise<void>;
  /** Synchronize once per classroom entry and replay a pending local event if present. */
  readEntryProgress(): Promise<void>;
  /** Read accepted progress without flushing an unfinished teaching event. */
  readProgress(): Promise<void>;
  /** Highest server-accepted visit; never sourced from the local playback cursor. */
  getResumeScene(): SceneIdentity | null;
  hasCompletedScene(sceneId: string): boolean;
  sceneEntered(payload: SceneIdentity): Promise<void>;
  actionCompleted(payload: SceneIdentity & { readonly actionId: string }): Promise<void>;
  sectionSpeechCompleted(payload: SceneIdentity & { readonly actionId: string }): Promise<void>;
  answerSubmitted(
    payload: SceneIdentity & {
      readonly questionId: string;
      readonly response: string | readonly string[];
    },
  ): Promise<void>;
  asrTranscribed(
    payload: SceneIdentity & {
      readonly turnId: string;
      readonly transcript: string;
    },
  ): Promise<void>;
  interactionCompleted(payload: SceneIdentity & MiraInteractionOperation): Promise<void>;
  courseOperation(payload: SceneIdentity & { contractSha256: string;
    operationId: string; operation: Record<string, unknown> }): Promise<void>;
  getCourseSceneState(sceneId: string, contractSha256: string): unknown;
  getCourseSceneSourceContext(sceneId: string, contractSha256: string): unknown;
  hasCompletedInteractions(objectiveIndexes: readonly number[]): boolean;
  completeWhenReady(payload: SceneIdentity): Promise<boolean>;
  classroomCompleted(payload: SceneIdentity): Promise<void>;
}

export interface MiraStudentRuntimeEventClientOptions {
  readonly classroomId: string;
  readonly entry?: string;
  readonly fetcher?: typeof fetch;
  readonly storage?: Storage;
  readonly endpoint?: string;
}

export function createMiraStudentRuntimeEventClient(
  options: MiraStudentRuntimeEventClientOptions,
): MiraStudentRuntimeEventClient {
  const classroomId = identifier(options.classroomId, 'classroomId', 255);
  const fetcher = options.fetcher ?? fetch;
  const storage = options.storage ?? browserStorage();
  const entry = options.entry;
  if (entry !== undefined && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(entry))
    throw new Error('Classroom entry is invalid');
  // The entries share server progress, never their pending browser events.
  const storageKey = `${STORAGE_PREFIX}${encodeURIComponent(classroomId)}${entry ? ':' + entry : ''}`;
  const endpoint = options.endpoint ?? '/mira/runtime-events';
  let state = readState(storage, storageKey);
  let synchronized = false;
  let lastStatus: RuntimeStatus | null = null;
  let tail: Promise<void> = Promise.resolve();
  let entryProgress: Promise<void> | undefined;
  let completedInteractions = new Set<number>();
  let completedScenes = new Set<string>();
  let initialResumeScene: SceneIdentity | null | undefined;
  let initialResumeAuthority: string | undefined;

  const persist = () => safeSet(storage, storageKey, JSON.stringify(state));

  const synchronize = async (force = false): Promise<RuntimeStatus> => {
    if (synchronized && !force && lastStatus) return lastStatus;
    const result = await fetcher(endpoint, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const body = await jsonBody(result);
    if (!result.ok) throw runtimeRequestError(result.status, body);
    const status = runtimeStatus(body);
    if (status.entry !== entry) throw new Error('课堂入口已改变，请重新进入课堂。');
    if (status.resumeScene !== undefined) {
      if (status.classroomId !== classroomId)
        throw new Error('Mira Runtime resume classroom does not match');
      const authority = JSON.stringify([
        status.classroomId,
        status.learningSessionId,
        status.releaseId,
      ]);
      if (initialResumeAuthority !== undefined && initialResumeAuthority !== authority)
        throw new Error('学习会话已改变，请重新进入课堂。');
      initialResumeAuthority = authority;
    } else if (initialResumeAuthority !== undefined) {
      throw new Error('课堂进度身份暂时无法确认，请重新进入课堂。');
    }
    // Freeze the entry position for this mount. A scene-entered event emitted
    // later in this visit must not present an ordinary page as a resumed page.
    if (initialResumeScene === undefined)
      initialResumeScene = status.resumeScene ? { ...status.resumeScene } : null;

    if (state.runtimeSessionId !== status.runtimeSessionId) {
      state = freshState(status.runtimeSessionId, status.nextSequence, status.completed);
    } else {
      if (state.pending) {
        if (
          status.lastSequence < state.pending.event.sequence &&
          status.nextSequence !== state.pending.event.sequence
        ) {
          throw new Error('Mira Runtime event sequence cannot be reconciled safely');
        }
      }
      state.nextSequence = status.nextSequence;
      state.completed = status.completed;
    }
    persist();
    synchronized = true;
    lastStatus = status;
    completedInteractions = new Set(status.completedInteractionObjectiveIndexes ?? []);
    completedScenes = new Set(status.completedActionSceneIds ?? []);
    return status;
  };

  const flushPending = async (retryConflict = true): Promise<void> => {
    const pending = state.pending;
    if (!pending) return;
    const result = await fetcher(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(pending.event),
    });
    const body = await jsonBody(result);
    if (!result.ok) {
      const error = runtimeRequestError(result.status, body);
      // Rebase idempotent listening markers only after an explicit sequence
      // rejection. A lost response keeps its original sequence for replay.
      if (entry && retryConflict && result.status === 409 && error.name === 'textbook_event_conflict'
          && (pending.event.type === 'scene_entered' || pending.event.type === 'action_completed'
              || pending.event.type === 'section_speech_completed')) {
        const status = await synchronize(true);
        if (state.pending === pending && !status.completed) {
          state.pending = { ...pending, event: { ...pending.event, sequence: status.nextSequence } };
          persist();
          return flushPending(false);
        }
      }
      throw error;
    }
    const receipt = runtimeReceipt(body, pending.event.sequence);
    rememberEmitted(state, pending.eventKey);
    if (pending.event.type === 'interaction_completed')
      completedInteractions.add(pending.event.payload.objectiveIndex);
    if (pending.event.type === 'action_completed')
      completedScenes.add(pending.event.payload.sceneId);
    state.nextSequence = receipt.sequence + 1;
    state.completed = receipt.completed === true;
    state.pending = null;
    persist();
  };

  const commit = async <T extends EventType>(type: T, payload: EventPayload<T>): Promise<void> => {
    const eventKey = stableEventKey(type, payload);
    if (
      type === 'answer_submitted' &&
      lastStatus?.answeredQuestionIds.includes(
        (payload as EventPayload<'answer_submitted'>).questionId,
      )
    ) {
      rememberEmitted(state, eventKey);
      persist();
      return;
    }
    if (
      type === 'interaction_completed' &&
      completedInteractions.has((payload as MiraInteractionOperation).objectiveIndex)
    )
      return;
    if (state.emittedKeys.includes(eventKey)) return;
    await flushPending();
    if (state.emittedKeys.includes(eventKey)) return;
    if (state.completed) {
      // A finished lesson can be replayed on another device, or after its
      // pages were reordered. Its page markers are already final, so replay
      // stays quiet; answers and other new evidence are still refused.
      if (type === 'scene_entered' || type === 'action_completed' || type === 'section_speech_completed')
        return;
      throw new Error('Mira Runtime event stream is already completed');
    }
    const event = {
      schemaVersion: EVENT_SCHEMA,
      sequence: state.nextSequence,
      type,
      payload,
    } as MiraStudentRuntimeEvent;
    state.pending = { eventKey, event };
    persist();
    await flushPending();
  };

  const record = <T extends EventType>(type: T, payload: EventPayload<T>): Promise<void> => {
    const operation = tail
      .catch(() => undefined)
      .then(async () => {
        await synchronize();
        await commit(type, payload);
      });
    tail = operation;
    return operation;
  };

  return {
    entry,
    readEntryProgress: () => {
      if (entryProgress) return entryProgress;
      const operation = tail.catch(() => undefined).then(async () => {
        await synchronize(true);
        if (state.pending) {
          await flushPending();
          await synchronize(true);
        }
      });
      tail = operation;
      entryProgress = operation.catch((error: unknown) => {
        entryProgress = undefined;
        throw error;
      });
      return entryProgress;
    },
    readProgress: () => {
      const operation = tail
        .catch(() => undefined)
        .then(async () => {
          await synchronize(true);
        });
      tail = operation;
      return operation;
    },
    hasCompletedScene: (sceneId) => completedScenes.has(sceneId),
    getResumeScene: () => (initialResumeScene ? { ...initialResumeScene } : null),
    resume: () => {
      const operation = tail
        .catch(() => undefined)
        .then(async () => {
          await synchronize(true);
          await flushPending();
          await synchronize(true);
        });
      tail = operation;
      return operation;
    },
    sceneEntered: (payload) =>
      record('scene_entered', scenePayload(payload) as EventPayload<'scene_entered'>),
    actionCompleted: (payload) =>
      record('action_completed', {
        ...scenePayload(payload),
        actionId: identifier(payload.actionId, 'actionId'),
      }),
    sectionSpeechCompleted: (payload) =>
      record('section_speech_completed', {
        ...scenePayload(payload),
        actionId: identifier(payload.actionId, 'actionId'),
      }),
    answerSubmitted: (payload) =>
      record('answer_submitted', {
        ...scenePayload(payload),
        questionId: identifier(payload.questionId, 'questionId'),
        response: answerResponse(payload.response),
        attemptNumber: 1,
      }),
    asrTranscribed: (payload) =>
      record('asr_transcribed', {
        ...scenePayload(payload),
        turnId: identifier(payload.turnId, 'turnId'),
        transcript: asrTranscript(payload.transcript),
      }),
    interactionCompleted: (payload) =>
      record('interaction_completed', { ...scenePayload(payload), ...interactionPayload(payload) }),
    courseOperation: (payload) => {
      if (!/^[a-f0-9]{64}$/.test(payload.contractSha256) ||
          !payload.operation || typeof payload.operation !== 'object' || Array.isArray(payload.operation) ||
          typeof payload.operation.name !== 'string' || !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(payload.operation.name) ||
          new TextEncoder().encode(JSON.stringify(payload.operation)).length > 16384)
        throw new Error('Mira course interaction operation is invalid');
      return record('interaction_operation', { ...scenePayload(payload), contractSha256: payload.contractSha256,
        operationId: identifier(payload.operationId, 'operationId'), operation: payload.operation });
    },
    getCourseSceneState: (sceneId, contractSha256) => {
      const state = lastStatus?.courseInteractionState;
      if (!state || state.contractSha256 !== contractSha256 || !Object.hasOwn(state.scenes, sceneId))
        throw new Error('Mira course interaction state is unavailable');
      return structuredClone(state.scenes[sceneId]);
    },
    getCourseSceneSourceContext: (sceneId, contractSha256) => {
      const state = lastStatus?.courseInteractionState;
      if (!state || state.contractSha256 !== contractSha256 || !Object.hasOwn(state.scenes, sceneId))
        throw new Error('Mira course interaction state is unavailable');
      const scene = state.scenes[sceneId] as {kind?: unknown};
      const sourceSceneId = sceneId === 'scene-p12' && scene?.kind === 'math-subtract' ? 'scene-p11'
        : sceneId === 'scene-p14' && scene?.kind === 'math-zero' ? 'scene-p13' : null;
      if (!sourceSceneId) return null;
      const value = state.sourceContexts?.[sceneId] as Record<string, unknown> | undefined;
      if (!value || typeof value !== 'object' || Array.isArray(value)
          || Object.keys(value).sort().join(',') !== 'available,saved,schemaVersion,sourceSceneId,sourceWorkSha256'
          || value.schemaVersion !== 'mira.math-story-source.v1' || value.sourceSceneId !== sourceSceneId
          || typeof value.available !== 'boolean'
          || (value.available ? typeof value.sourceWorkSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.sourceWorkSha256)
            || !value.saved || typeof value.saved !== 'object' || Array.isArray(value.saved)
            : value.sourceWorkSha256 !== null || value.saved !== null))
        throw new Error('Mira story source is unavailable');
      return structuredClone(value);
    },
    hasCompletedInteractions: (indexes) =>
      indexes.every((index) => completedInteractions.has(index)),
    completeWhenReady: (payload) => {
      const completionPayload = scenePayload(payload) as EventPayload<'classroom_completed'>;
      const operation = tail
        .catch(() => undefined)
        .then(async () => {
          await synchronize();
          await flushPending();
          const status = await synchronize(true);
          if (status.completed) return true;
          if (!status.completionReady) return false;
          await commit('classroom_completed', completionPayload);
          return true;
        });
      tail = operation.then(() => undefined);
      return operation;
    },
    classroomCompleted: (payload) =>
      record('classroom_completed', scenePayload(payload) as EventPayload<'classroom_completed'>),
  };
}

function freshState(
  runtimeSessionId: string | null = null,
  nextSequence = 1,
  completed = false,
): StoredState {
  return {
    version: STATE_VERSION,
    runtimeSessionId,
    nextSequence,
    pending: null,
    emittedKeys: [],
    completed,
  };
}

function readState(storage: Storage, key: string): StoredState {
  try {
    const parsed = JSON.parse(storage.getItem(key) ?? 'null') as Partial<StoredState> | null;
    if (
      !parsed ||
      parsed.version !== STATE_VERSION ||
      (parsed.runtimeSessionId !== null && typeof parsed.runtimeSessionId !== 'string') ||
      !Number.isInteger(parsed.nextSequence) ||
      Number(parsed.nextSequence) < 1 ||
      !Array.isArray(parsed.emittedKeys) ||
      !parsed.emittedKeys.every((value) => typeof value === 'string') ||
      typeof parsed.completed !== 'boolean'
    ) {
      return freshState();
    }
    const pending = pendingEvent(parsed.pending);
    return {
      version: STATE_VERSION,
      runtimeSessionId: parsed.runtimeSessionId ?? null,
      nextSequence: Number(parsed.nextSequence),
      pending,
      emittedKeys: parsed.emittedKeys.slice(-256),
      completed: parsed.completed,
    };
  } catch {
    return freshState();
  }
}

function pendingEvent(value: unknown): PendingEvent | null {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const pending = value as Partial<PendingEvent>;
  if (typeof pending.eventKey !== 'string' || !isStoredEvent(pending.event)) return null;
  return { eventKey: pending.eventKey, event: pending.event };
}

function isStoredEvent(value: unknown): value is MiraStudentRuntimeEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Partial<MiraStudentRuntimeEvent>;
  return (
    event.schemaVersion === EVENT_SCHEMA &&
    Number.isInteger(event.sequence) &&
    Number(event.sequence) >= 1 &&
    [
      'scene_entered',
      'action_completed',
      'section_speech_completed',
      'answer_submitted',
      'asr_transcribed',
      'interaction_completed',
      'interaction_operation',
      'classroom_completed',
    ].includes(String(event.type)) &&
    !!event.payload &&
    typeof event.payload === 'object' &&
    !Array.isArray(event.payload)
  );
}

export function interactionPayload(value: MiraInteractionOperation): MiraInteractionOperation {
  if (
    !Number.isInteger(value.objectiveIndex) ||
    value.objectiveIndex < 0 ||
    value.objectiveIndex >= 30 ||
    !/^#[A-Za-z][A-Za-z0-9_-]{0,98}$/.test(value.controlSelector) ||
    !['click', 'fill', 'range', 'select'].includes(value.action) ||
    typeof value.value !== 'string' ||
    value.value.length > 500 ||
    (value.action === 'click' && value.value !== '') ||
    typeof value.feedbackText !== 'string' ||
    !value.feedbackText.trim() ||
    value.feedbackText.length > 2000
  )
    throw new Error('Mira Runtime interaction evidence is invalid');
  return {
    objectiveIndex: value.objectiveIndex,
    controlSelector: value.controlSelector,
    action: value.action,
    value: value.value,
    feedbackText: value.feedbackText,
  };
}

function scenePayload(value: SceneIdentity): SceneIdentity {
  if (!Number.isInteger(value.sceneIndex) || value.sceneIndex < 0 || value.sceneIndex >= 100) {
    throw new Error('Mira Runtime sceneIndex is invalid');
  }
  return {
    sceneIndex: value.sceneIndex,
    sceneId: identifier(value.sceneId, 'sceneId'),
  };
}

function answerResponse(value: string | readonly string[]): string | readonly string[] {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return [...value];
  throw new Error('Mira Runtime answer response is invalid');
}

function asrTranscript(value: string): string {
  const normalized = String(value ?? '').trim();
  if (!normalized || new TextEncoder().encode(normalized).byteLength > 4096) {
    throw new Error('Mira Runtime transcript is invalid');
  }
  return normalized;
}

function identifier(value: string, field: string, maximum = 128): string {
  const normalized = String(value ?? '');
  if (normalized.length > maximum || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(normalized)) {
    throw new Error(`Mira Runtime ${field} is invalid`);
  }
  return normalized;
}

function runtimeStatus(value: unknown): RuntimeStatus {
  const body = value as Partial<RuntimeStatus> | null;
  if (
    !body ||
    body.ok !== true ||
    body.schemaVersion !== RECEIPT_SCHEMA ||
    typeof body.runtimeSessionId !== 'string' ||
    !Number.isInteger(body.lastSequence) ||
    !Number.isInteger(body.nextSequence) ||
    Number(body.lastSequence) < 0 ||
    Number(body.nextSequence) !== Number(body.lastSequence) + 1 ||
    typeof body.completed !== 'boolean' ||
    typeof body.completionReady !== 'boolean' ||
    !Array.isArray(body.answeredQuestionIds) ||
    !body.answeredQuestionIds.every(
      (questionId) =>
        typeof questionId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(questionId),
    ) ||
    new Set(body.answeredQuestionIds).size !== body.answeredQuestionIds.length ||
    (body.resumeScene !== undefined &&
      ![body.classroomId, body.learningSessionId, body.releaseId].every(
        (id) => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/.test(id),
      )) ||
    (body.resumeScene !== undefined &&
      body.resumeScene !== null &&
      (typeof body.resumeScene !== 'object' ||
        Object.keys(body.resumeScene).sort().join(',') !== 'sceneId,sceneIndex' ||
        !Number.isInteger(body.resumeScene.sceneIndex) ||
        body.resumeScene.sceneIndex < 0 ||
        body.resumeScene.sceneIndex >= 60 ||
        typeof body.resumeScene.sceneId !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(body.resumeScene.sceneId))) ||
    (body.completedActionSceneIds !== undefined &&
      (!Array.isArray(body.completedActionSceneIds) ||
        body.completedActionSceneIds.length > 60 ||
        !body.completedActionSceneIds.every(
          (id) => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id),
        ) ||
        new Set(body.completedActionSceneIds).size !== body.completedActionSceneIds.length)) ||
    (body.courseInteractionState !== undefined &&
      (!body.courseInteractionState || typeof body.courseInteractionState !== 'object' ||
       !/^[a-f0-9]{64}$/.test(body.courseInteractionState.contractSha256 ?? '') ||
       !body.courseInteractionState.scenes || typeof body.courseInteractionState.scenes !== 'object' ||
       Array.isArray(body.courseInteractionState.scenes) || Object.keys(body.courseInteractionState.scenes).length > 60)) ||
    (body.completedInteractionObjectiveIndexes !== undefined &&
      (!Array.isArray(body.completedInteractionObjectiveIndexes) ||
        !body.completedInteractionObjectiveIndexes.every(
          (index) => Number.isInteger(index) && index >= 0 && index < 30,
        )))
  ) {
    throw new Error('Mira Runtime returned an invalid event status');
  }
  return body as RuntimeStatus;
}

function runtimeReceipt(value: unknown, expectedSequence: number): RuntimeReceipt {
  const body = value as Partial<RuntimeReceipt> | null;
  if (
    !body ||
    body.ok !== true ||
    body.sequence !== expectedSequence ||
    !/^[a-f0-9]{64}$/.test(String(body.receiptSha256 ?? ''))
  ) {
    throw new Error('Mira Runtime returned an invalid event receipt');
  }
  return body as RuntimeReceipt;
}

async function jsonBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function runtimeRequestError(status: number, body: unknown): Error {
  const payload = body as { error?: unknown; message?: unknown } | null;
  const error = new Error(
    typeof payload?.message === 'string'
      ? payload.message
      : `Mira Runtime event failed (${status})`,
  );
  error.name = typeof payload?.error === 'string' ? payload.error : 'MiraRuntimeEventError';
  return error;
}

function stableEventKey(type: EventType, payload: object): string {
  if (type === 'interaction_completed') {
    const operation = payload as EventPayload<'interaction_completed'>;
    return `${type}:${canonicalJson({ sceneId: operation.sceneId, objectiveIndex: operation.objectiveIndex })}`;
  }
  if (type === 'answer_submitted') {
    const answer = payload as EventPayload<'answer_submitted'>;
    return `${type}:${canonicalJson({
      sceneIndex: answer.sceneIndex,
      sceneId: answer.sceneId,
      questionId: answer.questionId,
    })}`;
  }
  return `${type}:${canonicalJson(payload)}`;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function rememberEmitted(state: StoredState, eventKey: string): void {
  if (!state.emittedKeys.includes(eventKey)) state.emittedKeys.push(eventKey);
  if (state.emittedKeys.length > 256) state.emittedKeys.splice(0, state.emittedKeys.length - 256);
}

function browserStorage(): Storage {
  if (typeof window === 'undefined') throw new Error('Mira Runtime event storage is unavailable');
  return window.localStorage;
}

function safeSet(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    throw new Error('Mira Runtime event state could not be persisted safely');
  }
}
