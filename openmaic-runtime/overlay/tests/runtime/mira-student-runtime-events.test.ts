import { describe, expect, it, vi } from 'vitest';
import { createMiraStudentRuntimeEventClient } from '@/lib/mira/student-runtime-events';

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, value),
  } as Storage;
}

function response(body: object, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const status = (
  lastSequence: number,
  runtimeSessionId = 'runtime-session-a',
  completionReady = false,
  answeredQuestionIds: string[] = [],
) => ({
  ok: true,
  schemaVersion: 'mira.openmaic.student-runtime-event-receipt.v1',
  runtimeSessionId,
  lastSequence,
  nextSequence: lastSequence + 1,
  completed: false,
  reportId: null,
  completionReady,
  answeredQuestionIds,
});

describe('Mira authoritative student Runtime events', () => {
  it('isolates section queues and rebases rejected listening markers on shared progress', async () => {
    const storage = memoryStorage();
    let sequence = 0;
    let loseResponse = true;
    const received: Array<[string, number, string]> = [];
    const client = (entry: string) => createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a', entry, storage,
      fetcher: vi.fn(async (_input, init) => {
        if (init?.method === 'GET') return response({ ...status(sequence), entry });
        const event = JSON.parse(String(init?.body));
        received.push([entry, event.sequence, event.payload.sceneId]);
        if (entry === 'section-a' && loseResponse) {
          loseResponse = false;
          throw new Error('disconnected before request arrived');
        }
        if (event.sequence !== sequence + 1) return response({ error: 'textbook_event_conflict' }, 409);
        sequence = event.sequence;
        return response({ ok: true, sequence, receiptSha256: 'a'.repeat(64) });
      }),
    });
    const first = client('section-a');
    await expect(first.sceneEntered({ sceneIndex: 0, sceneId: 'scene-a' })).rejects.toThrow('disconnected');
    const second = client('section-b');
    await second.readEntryProgress();
    await second.sceneEntered({ sceneIndex: 0, sceneId: 'scene-b' });
    await first.readEntryProgress();
    expect(received).toEqual([
      ['section-a', 1, 'scene-a'],
      ['section-b', 1, 'scene-b'],
      ['section-a', 1, 'scene-a'],
      ['section-a', 2, 'scene-a'],
    ]);
    expect(storage.length).toBe(2);
  });

  it('retries section speech without turning one sentence into a completed page', async () => {
    const posted: Array<{ type: string; sequence: number }> = [];
    let rejected = false;
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a', entry: 'section-a', storage: memoryStorage(),
      fetcher: vi.fn(async (_input, init) => {
        if (init?.method === 'GET') return response({ ...status(rejected ? 1 : 0), entry: 'section-a' });
        const event = JSON.parse(String(init?.body));
        posted.push(event);
        if (!rejected) {
          rejected = true;
          return response({ error: 'textbook_event_conflict' }, 409);
        }
        return response({ ok: true, sequence: event.sequence, receiptSha256: 'a'.repeat(64) });
      }),
    });
    const payload = { sceneIndex: 0, sceneId: 'scene-a', actionId: 'speech-a' };
    await client.sectionSpeechCompleted(payload);
    await client.sectionSpeechCompleted(payload);
    expect(posted.map(({ type, sequence }) => [type, sequence])).toEqual([
      ['section_speech_completed', 1], ['section_speech_completed', 2],
    ]);
    expect(client.hasCompletedScene('scene-a')).toBe(false);
  });

  it('accepts the full 255-character upstream classroom identity boundary', async () => {
    const classroomId = `c${'a'.repeat(254)}`;
    const client = createMiraStudentRuntimeEventClient({
      classroomId,
      storage: memoryStorage(),
      fetcher: vi.fn(async () => response(status(0))),
    });
    await expect(client.resume()).resolves.toBeUndefined();
    expect(() =>
      createMiraStudentRuntimeEventClient({
        classroomId: `${classroomId}x`,
        storage: memoryStorage(),
        fetcher: vi.fn(),
      }),
    ).toThrow('classroomId is invalid');
  });

  it('syncs the server sequence and emits only classroom evidence without identity or score', async () => {
    const requests: Array<{ method: string; body?: unknown }> = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        method: init?.method ?? 'GET',
        ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      if ((init?.method ?? 'GET') === 'GET') return response(status(4));
      const event = JSON.parse(String(init?.body));
      return response({ ok: true, sequence: event.sequence, receiptSha256: 'a'.repeat(64) });
    });
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      fetcher,
      storage: memoryStorage(),
    });

    await client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' });
    await client.answerSubmitted({
      sceneIndex: 0,
      sceneId: 'scene-0',
      questionId: 'q-1',
      response: '12',
    });

    expect(requests).toEqual([
      { method: 'GET' },
      {
        method: 'POST',
        body: {
          schemaVersion: 'mira.openmaic.student-runtime-event.v1',
          sequence: 5,
          type: 'scene_entered',
          payload: { sceneIndex: 0, sceneId: 'scene-0' },
        },
      },
      {
        method: 'POST',
        body: {
          schemaVersion: 'mira.openmaic.student-runtime-event.v1',
          sequence: 6,
          type: 'answer_submitted',
          payload: {
            sceneIndex: 0,
            sceneId: 'scene-0',
            questionId: 'q-1',
            response: '12',
            attemptNumber: 1,
          },
        },
      },
    ]);
    expect(JSON.stringify(requests)).not.toMatch(
      /childId|familyId|learningSessionId|score|correct/,
    );
  });

  it('records repeated ASR text as distinct turns and preserves the transcript in the event payload', async () => {
    const posts: Array<Record<string, unknown>> = [];
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage: memoryStorage(),
      fetcher: vi.fn(async (_input, init) => {
        if ((init?.method ?? 'GET') === 'GET') return response(status(0));
        const event = JSON.parse(String(init?.body));
        posts.push(event);
        return response({
          ok: true,
          sequence: event.sequence,
          receiptSha256: '9'.repeat(64),
        });
      }),
    });
    await client.asrTranscribed({
      sceneIndex: 2,
      sceneId: 'scene-2',
      turnId: 'asr-turn-1',
      transcript: '我觉得答案是十二。',
    });
    await client.asrTranscribed({
      sceneIndex: 2,
      sceneId: 'scene-2',
      turnId: 'asr-turn-2',
      transcript: '我觉得答案是十二。',
    });

    expect(posts).toEqual([
      {
        schemaVersion: 'mira.openmaic.student-runtime-event.v1',
        sequence: 1,
        type: 'asr_transcribed',
        payload: {
          sceneIndex: 2,
          sceneId: 'scene-2',
          turnId: 'asr-turn-1',
          transcript: '我觉得答案是十二。',
        },
      },
      {
        schemaVersion: 'mira.openmaic.student-runtime-event.v1',
        sequence: 2,
        type: 'asr_transcribed',
        payload: {
          sceneIndex: 2,
          sceneId: 'scene-2',
          turnId: 'asr-turn-2',
          transcript: '我觉得答案是十二。',
        },
      },
    ]);
  });

  it('replays the exact pending event after a lost response before sending later evidence', async () => {
    const storage = memoryStorage();
    const posted: unknown[] = [];
    let loseFirstResponse = true;
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return response(status(0));
      const event = JSON.parse(String(init?.body));
      posted.push(event);
      if (loseFirstResponse) {
        loseFirstResponse = false;
        throw new TypeError('response connection lost');
      }
      return response({ ok: true, sequence: event.sequence, receiptSha256: 'b'.repeat(64) });
    });
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      fetcher,
      storage,
    });

    await expect(client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' })).rejects.toThrow(
      'response connection lost',
    );
    await client.actionCompleted({ sceneIndex: 0, sceneId: 'scene-0', actionId: 'speech-0' });

    expect(posted).toHaveLength(3);
    expect(posted[0]).toEqual(posted[1]);
    expect(posted[2]).toMatchObject({ sequence: 2, type: 'action_completed' });
  });

  it('replays a pending event idempotently before sending later evidence after reload', async () => {
    const storage = memoryStorage();
    const first = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage,
      fetcher: vi.fn(async (_input, init) => {
        if ((init?.method ?? 'GET') === 'GET') return response(status(0));
        throw new TypeError('response connection lost');
      }),
    });
    await expect(first.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' })).rejects.toThrow();

    const posted: unknown[] = [];
    const resumed = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage,
      fetcher: vi.fn(async (_input, init) => {
        if ((init?.method ?? 'GET') === 'GET') return response(status(1));
        const event = JSON.parse(String(init?.body));
        posted.push(event);
        return response({ ok: true, sequence: event.sequence, receiptSha256: 'c'.repeat(64) });
      }),
    });

    await resumed.actionCompleted({ sceneIndex: 0, sceneId: 'scene-0', actionId: 'speech-0' });

    expect(posted).toEqual([
      {
        schemaVersion: 'mira.openmaic.student-runtime-event.v1',
        sequence: 1,
        type: 'scene_entered',
        payload: { sceneIndex: 0, sceneId: 'scene-0' },
      },
      {
        schemaVersion: 'mira.openmaic.student-runtime-event.v1',
        sequence: 2,
        type: 'action_completed',
        payload: { sceneIndex: 0, sceneId: 'scene-0', actionId: 'speech-0' },
      },
    ]);
  });

  it('flushes a local pending event during resume and resynchronizes authoritative state', async () => {
    const storage = memoryStorage();
    let lastSequence = 0;
    let loseFirstResponse = true;
    const requests: string[] = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      requests.push(method);
      if (method === 'GET') return response(status(lastSequence));
      const event = JSON.parse(String(init?.body));
      if (loseFirstResponse) {
        loseFirstResponse = false;
        throw new TypeError('response connection lost');
      }
      lastSequence = event.sequence;
      return response({ ok: true, sequence: event.sequence, receiptSha256: '7'.repeat(64) });
    });
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage,
      fetcher,
    });

    await expect(client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' })).rejects.toThrow(
      'response connection lost',
    );
    await client.resume();

    expect(requests).toEqual(['GET', 'POST', 'GET', 'POST', 'GET']);
  });

  it('keeps a pending event after a resume POST failure and retries the exact event', async () => {
    const storage = memoryStorage();
    let lastSequence = 0;
    let postCount = 0;
    const posted: unknown[] = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return response(status(lastSequence));
      const event = JSON.parse(String(init?.body));
      posted.push(event);
      postCount += 1;
      if (postCount <= 2) throw new TypeError('resume POST connection lost');
      lastSequence = event.sequence;
      return response({ ok: true, sequence: event.sequence, receiptSha256: '8'.repeat(64) });
    });
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage,
      fetcher,
    });

    await expect(client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' })).rejects.toThrow(
      'resume POST connection lost',
    );
    await expect(client.resume()).rejects.toThrow('resume POST connection lost');
    await client.resume();

    expect(posted).toHaveLength(3);
    expect(posted[1]).toEqual(posted[0]);
    expect(posted[2]).toEqual(posted[0]);
  });

  it('does not repeat a confirmed receipt when the final resume sync fails', async () => {
    const storage = memoryStorage();
    let lastSequence = 0;
    let initialResponseLost = true;
    let retryReceiptConfirmed = false;
    let finalSyncFailed = false;
    const posted: unknown[] = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        if (retryReceiptConfirmed && !finalSyncFailed) {
          finalSyncFailed = true;
          throw new TypeError('final resume sync connection lost');
        }
        return response(status(lastSequence));
      }
      const event = JSON.parse(String(init?.body));
      posted.push(event);
      if (initialResponseLost) {
        initialResponseLost = false;
        lastSequence = event.sequence;
        throw new TypeError('accepted response connection lost');
      }
      retryReceiptConfirmed = true;
      return response({ ok: true, sequence: event.sequence, receiptSha256: '9'.repeat(64) });
    });
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage,
      fetcher,
    });

    await expect(client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' })).rejects.toThrow(
      'accepted response connection lost',
    );
    await expect(client.resume()).rejects.toThrow('final resume sync connection lost');
    await client.resume();

    expect(posted).toHaveLength(2);
    expect(posted[1]).toEqual(posted[0]);
  });

  it('keeps a pending event and surfaces a same-sequence conflict during resume', async () => {
    const storage = memoryStorage();
    let lastSequence = 0;
    let initialResponseLost = true;
    let conflictResolved = false;
    const posted: unknown[] = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return response(status(lastSequence));
      const event = JSON.parse(String(init?.body));
      posted.push(event);
      if (initialResponseLost) {
        initialResponseLost = false;
        lastSequence = event.sequence;
        throw new TypeError('accepted conflicting response lost');
      }
      if (!conflictResolved) {
        return response(
          {
            ok: false,
            error: 'runtime_event_sequence_conflict',
            message: '课堂事件序号已用于另一条事件',
          },
          409,
        );
      }
      return response({ ok: true, sequence: event.sequence, receiptSha256: 'a'.repeat(64) });
    });
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage,
      fetcher,
    });

    await expect(client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' })).rejects.toThrow(
      'accepted conflicting response lost',
    );
    await expect(client.resume()).rejects.toThrow('课堂事件序号已用于另一条事件');
    conflictResolved = true;
    await client.resume();

    expect(posted).toHaveLength(3);
    expect(posted[1]).toEqual(posted[0]);
    expect(posted[2]).toEqual(posted[0]);
  });

  it('serializes an append behind an in-flight resume recovery', async () => {
    const firstStatus = deferred<Response>();
    const finalStatus = deferred<Response>();
    const requests: string[] = [];
    let getCount = 0;
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      requests.push(method);
      if (method === 'GET') {
        getCount += 1;
        return getCount === 1 ? firstStatus.promise : finalStatus.promise;
      }
      const event = JSON.parse(String(init?.body));
      return response({ ok: true, sequence: event.sequence, receiptSha256: 'b'.repeat(64) });
    });
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage: memoryStorage(),
      fetcher,
    });

    const resume = client.resume();
    const append = client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' });
    await vi.waitFor(() => expect(requests).toEqual(['GET']));

    firstStatus.resolve(response(status(0)));
    await vi.waitFor(() => expect(requests).toEqual(['GET', 'GET']));
    expect(requests).not.toContain('POST');

    finalStatus.resolve(response(status(0)));
    await resume;
    await append;

    expect(requests).toEqual(['GET', 'GET', 'POST']);
  });

  it('uses server answered question identity after storage loss without consuming a sequence', async () => {
    let lastSequence = 0;
    const answeredQuestionIds: string[] = [];
    const posts: Array<{ sequence: number; payload: { questionId?: string } }> = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        return response(status(lastSequence, 'runtime-session-a', false, [...answeredQuestionIds]));
      }
      const event = JSON.parse(String(init?.body));
      posts.push(event);
      lastSequence = event.sequence;
      if (event.type === 'answer_submitted') {
        answeredQuestionIds.push(event.payload.questionId);
      }
      return response({
        ok: true,
        sequence: event.sequence,
        receiptSha256: 'f'.repeat(64),
      });
    });
    const first = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      fetcher,
      storage: memoryStorage(),
    });
    await first.answerSubmitted({
      sceneIndex: 5,
      sceneId: 'quiz-guided',
      questionId: 'q2',
      response: '99',
    });

    const reloadedWithoutStorage = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      fetcher,
      storage: memoryStorage(),
    });
    await reloadedWithoutStorage.answerSubmitted({
      sceneIndex: 5,
      sceneId: 'quiz-guided',
      questionId: 'q2',
      response: '12',
    });
    await reloadedWithoutStorage.answerSubmitted({
      sceneIndex: 5,
      sceneId: 'quiz-guided',
      questionId: 'q3',
      response: '13',
    });

    expect(posts).toHaveLength(2);
    expect(posts.map((event) => event.sequence)).toEqual([1, 2]);
    expect(posts.map((event) => event.payload.questionId)).toEqual(['q2', 'q3']);
  });

  it('deduplicates render retries and never resends an authoritative question on local retry', async () => {
    let lastSequence = 0;
    const posts: unknown[] = [];
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage: memoryStorage(),
      fetcher: vi.fn(async (_input, init) => {
        if ((init?.method ?? 'GET') === 'GET') return response(status(lastSequence));
        const event = JSON.parse(String(init?.body));
        lastSequence = event.sequence;
        posts.push(event);
        return response({ ok: true, sequence: event.sequence, receiptSha256: 'd'.repeat(64) });
      }),
    });

    await client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' });
    await client.sceneEntered({ sceneIndex: 0, sceneId: 'scene-0' });
    await client.answerSubmitted({
      sceneIndex: 0,
      sceneId: 'scene-0',
      questionId: 'q-1',
      response: '99',
    });
    await client.answerSubmitted({
      sceneIndex: 0,
      sceneId: 'scene-0',
      questionId: 'q-1',
      response: '11',
    });
    await client.answerSubmitted({
      sceneIndex: 0,
      sceneId: 'scene-0',
      questionId: 'q-2',
      response: '12',
    });

    expect(posts).toHaveLength(3);
    expect(posts[1]).toMatchObject({
      type: 'answer_submitted',
      payload: { questionId: 'q-1', response: '99', attemptNumber: 1 },
    });
    expect(posts[2]).toMatchObject({
      type: 'answer_submitted',
      payload: { questionId: 'q-2', response: '12', attemptNumber: 1 },
    });
  });

  it('emits completion only after the backend confirms all authoritative evidence', async () => {
    let ready = false;
    const posts: Array<{ type: string; sequence: number }> = [];
    const client = createMiraStudentRuntimeEventClient({
      classroomId: 'classroom-a',
      storage: memoryStorage(),
      fetcher: vi.fn(async (_input, init) => {
        if ((init?.method ?? 'GET') === 'GET')
          return response(status(8, 'runtime-session-a', ready));
        const event = JSON.parse(String(init?.body));
        posts.push(event);
        return response({
          ok: true,
          sequence: event.sequence,
          completed: event.type === 'classroom_completed',
          receiptSha256: 'e'.repeat(64),
        });
      }),
    });

    expect(await client.completeWhenReady({ sceneIndex: 9, sceneId: 'scene-9' })).toBe(false);
    ready = true;
    expect(await client.completeWhenReady({ sceneIndex: 9, sceneId: 'scene-9' })).toBe(true);
    expect(posts).toEqual([
      {
        schemaVersion: 'mira.openmaic.student-runtime-event.v1',
        sequence: 9,
        type: 'classroom_completed',
        payload: { sceneIndex: 9, sceneId: 'scene-9' },
      },
    ]);
  });
});

it('records acknowledged operations once, restores them from server status and rejects synthetic grades', async () => {
  const submitted: unknown[] = [];
  const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method !== 'POST')
      return response({ ...status(0), completedInteractionObjectiveIndexes: [1] });
    const event = JSON.parse(String(init.body));
    submitted.push(event);
    return response({ ok: true, sequence: event.sequence, receiptSha256: 'a'.repeat(64) });
  });
  const client = createMiraStudentRuntimeEventClient({
    classroomId: 'interaction',
    fetcher,
    storage: memoryStorage(),
  });
  await client.resume();
  expect(client.hasCompletedInteractions([0, 1])).toBe(false);
  const payload = {
    sceneIndex: 1,
    sceneId: 'operate',
    objectiveIndex: 0,
    controlSelector: '#quantity',
    action: 'range' as const,
    value: '12',
    feedbackText: '一个十两个一，因为十个一是一个十',
  };
  await client.interactionCompleted(payload);
  await client.interactionCompleted({ ...payload, feedbackText: payload.feedbackText + '。' });
  expect(client.hasCompletedInteractions([0, 1])).toBe(true);
  expect(submitted).toHaveLength(1);
  expect(submitted[0]).toMatchObject({ type: 'interaction_completed', payload });
  expect(() => client.interactionCompleted({ ...payload, objectiveIndex: 30 })).toThrow();
});

it('reads accepted progress without flushing the rejected teaching completion, then reuses its exact event', async () => {
  let discussionCompleted = false;
  let lastSequence = 0;
  const posted: string[] = [];
  const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'GET')
      return response({
        ...status(lastSequence),
        completedActionSceneIds: discussionCompleted ? ['scene-p2'] : [],
      });
    const body = String(init?.body);
    posted.push(body);
    if (!discussionCompleted)
      return response(
        { error: 'runtime_teaching_incomplete', message: 'Continue the discussion' },
        409,
      );
    lastSequence = JSON.parse(body).sequence;
    return response({ ok: true, sequence: lastSequence, receiptSha256: 'a'.repeat(64) });
  });
  const client = createMiraStudentRuntimeEventClient({
    classroomId: 'lesson-1',
    storage: memoryStorage(),
    fetcher,
  });
  await expect(
    client.actionCompleted({ sceneIndex: 1, sceneId: 'scene-p2', actionId: 'discussion-2' }),
  ).rejects.toMatchObject({ name: 'runtime_teaching_incomplete' });
  await client.readProgress();
  expect(client.hasCompletedScene('scene-p2')).toBe(false);
  expect(posted).toHaveLength(1);
  discussionCompleted = true;
  await client.actionCompleted({ sceneIndex: 1, sceneId: 'scene-p2', actionId: 'discussion-2' });
  expect(posted).toHaveLength(2);
  expect(posted[1]).toBe(posted[0]);
  expect(client.hasCompletedScene('scene-p2')).toBe(true);
});

it('replays a finished lesson quietly on a device that never emitted its page markers', async () => {
  const posted: unknown[] = [];
  const client = createMiraStudentRuntimeEventClient({
    classroomId: 'classroom-a',
    storage: memoryStorage(),
    fetcher: vi.fn(async (_input, init) => {
      if ((init?.method ?? 'GET') === 'GET') return response({ ...status(17), completed: true });
      posted.push(JSON.parse(String(init?.body)));
      return response({ ok: false, error: 'unexpected_post' }, 500);
    }),
  });

  // The page moved from index 2 to 3 after the lesson was finished, so neither
  // marker matches anything this browser has stored.
  await expect(
    client.sceneEntered({ sceneIndex: 3, sceneId: 'scene-earth' }),
  ).resolves.toBeUndefined();
  await expect(
    client.actionCompleted({ sceneIndex: 3, sceneId: 'scene-earth', actionId: 'action-earth' }),
  ).resolves.toBeUndefined();
  // Replay never manufactures new evidence for a closed stream.
  await expect(
    client.answerSubmitted({
      sceneIndex: 3,
      sceneId: 'scene-earth',
      questionId: 'question-1',
      response: 'A',
    }),
  ).rejects.toThrow('Mira Runtime event stream is already completed');
  expect(posted).toEqual([]);
});

it('shares the textbook entry read without replaying extra GETs and allows a retry after failure', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(response({ error: 'unavailable' }, 503))
    .mockResolvedValueOnce(response(status(4)))
    .mockResolvedValueOnce(response(status(5)));
  const client = createMiraStudentRuntimeEventClient({
    classroomId: 'classroom-a',
    fetcher,
    storage: memoryStorage(),
  });
  await expect(client.readEntryProgress()).rejects.toThrow();
  const entry = client.readEntryProgress();
  expect(client.readEntryProgress()).toBe(entry);
  await entry;
  await client.readEntryProgress();
  expect(fetcher).toHaveBeenCalledTimes(2);
  await client.readProgress();
  expect(fetcher).toHaveBeenCalledTimes(3);
});
