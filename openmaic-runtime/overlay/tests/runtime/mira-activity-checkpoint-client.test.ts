import { describe, expect, it, vi } from 'vitest';
import {
  ACTIVITY_CHECKPOINT_SCHEMA, activityState, createActivityCheckpointClient,
  type ActivityIdentity,
} from '@/lib/mira/activity-checkpoint-client';

const identity: ActivityIdentity = {
  classroomId: 'classroom-a', sceneId: 'bridge', sceneIndex: 12,
  releaseSha256: 'a'.repeat(64), contentSha256: 'b'.repeat(64),
};
const state = (step: number) => ({ version: 1, sheep: [step, 3], selected: 'brown', history: [] });
function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; }, clear: () => values.clear(),
    getItem: key => values.get(key) ?? null, key: index => [...values.keys()][index] ?? null,
    removeItem: key => { values.delete(key); }, setItem: (key, value) => { values.set(key, value); },
  } as Storage;
}
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
function authority(options: { id?: ActivityIdentity; session?: string; revision?: number; mutationId?: string | null; value?: unknown } = {}) {
  const id = options.id ?? identity;
  const activity = { sceneId: id.sceneId, sceneIndex: id.sceneIndex, contentSha256: id.contentSha256,
    revision: options.revision ?? 0, mutationId: options.mutationId ?? null, state: options.value ?? null };
  return { ok: true, schemaVersion: ACTIVITY_CHECKPOINT_SCHEMA, classroomId: id.classroomId,
    releaseSha256: id.releaseSha256, learningSessionId: options.session ?? 'learning-session-a',
    activities: [activity], activity };
}
type Mutation = ActivityIdentity & { learningSessionId: string; expectedRevision: number; mutationId: string; state: unknown };
const bodyOf = (init?: RequestInit) => JSON.parse(String(init?.body)) as Mutation;
const keyFor = (id = identity, session = 'learning-session-a') => 'mira:activity-checkpoint:v1:' + encodeURIComponent(JSON.stringify([
  session, id.classroomId, id.releaseSha256, id.sceneId, id.contentSha256,
]));

describe('activity continuity outbox', () => {
  it('buffers synchronously and replays the identical mutation after a committed response is lost', async () => {
    const storage = memoryStorage(), unknown = deferred<Response>();
    let sent: Mutation | undefined;
    const client = createActivityCheckpointClient(identity, { storage, fetcher: vi.fn(async (_url, init) => {
      if (init?.method === 'POST') { sent = bodyOf(init); return unknown.promise; }
      return response(authority());
    }) });
    await expect(client.load()).resolves.toBeNull();
    client.save(state(1));
    const raw = storage.getItem(keyFor())!;
    expect(JSON.parse(raw)).toMatchObject({ version: 1, pending: { state: state(1), expectedRevision: 0 }, desired: state(1) });
    expect(sent).toBeDefined();
    unknown.reject(new Error('response lost after commit'));
    await expect(client.flush()).rejects.toThrow('response lost');
    client.close();
    const replayed: Mutation[] = [];
    const next = createActivityCheckpointClient(identity, { storage, fetcher: vi.fn(async (_url, init) => {
      if (init?.method === 'POST') replayed.push(bodyOf(init));
      return response(authority({ revision: 1, mutationId: sent!.mutationId, value: sent!.state }));
    }) });
    await expect(next.load()).resolves.toEqual(state(1));
    expect(replayed).toEqual([sent]);
    expect(storage.length).toBe(0);
    next.close();
  });

  it('queues newer desired work while the first save is pending and uses the accepted next revision', async () => {
    const first = deferred<Response>(), storage = memoryStorage(), posted: Mutation[] = [];
    const fetcher = vi.fn(async (_url, init) => {
      if (init?.method !== 'POST') return response(authority());
      const mutation = bodyOf(init); posted.push(mutation);
      if (posted.length === 1) return first.promise;
      return response(authority({ revision: 2, mutationId: mutation.mutationId, value: mutation.state }));
    });
    const client = createActivityCheckpointClient(identity, { storage, fetcher });
    await client.load(); client.save(state(1)); client.save(state(2));
    expect(JSON.parse(storage.getItem(keyFor())!)).toMatchObject({ pending: { state: state(1) }, desired: state(2) });
    expect(posted).toHaveLength(1);
    first.resolve(response(authority({ revision: 1, mutationId: posted[0].mutationId, value: state(1) })));
    await client.flush();
    expect(posted.map(p => [p.expectedRevision, p.state])).toEqual([[0, state(1)], [1, state(2)]]);
    expect(posted[0].mutationId).not.toBe(posted[1].mutationId);
    expect(storage.length).toBe(0); client.close();
  });

  it.each([
    ['scene', { ...identity, sceneId: 'sports', sceneIndex: 9 }, 'learning-session-a'],
    ['release', { ...identity, releaseSha256: 'c'.repeat(64) }, 'learning-session-a'],
    ['session', identity, 'learning-session-b'],
    ['content', { ...identity, contentSha256: 'd'.repeat(64) }, 'learning-session-a'],
  ] as const)('isolates the %s identity without consuming another outbox', async (_name, id, session) => {
    const storage = memoryStorage(), original = '{"version":1,"pending":null,"desired":{"step":2}}';
    storage.setItem(keyFor(), original);
    const fetcher = vi.fn(async () => response(authority({ id, session })));
    const client = createActivityCheckpointClient(id, { storage, fetcher });
    await expect(client.load()).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(storage.getItem(keyFor())).toBe(original); client.close();
  });

  it('does not turn a 409 from an older tab into a last-write-wins update', async () => {
    const storage = memoryStorage(), posted: Mutation[] = [], errors: Error[] = [];
    const client = createActivityCheckpointClient(identity, { storage, onError: error => errors.push(error),
      fetcher: vi.fn(async (_url, init) => {
        if (init?.method !== 'POST') return response(authority({ revision: 2, value: state(2) }));
        posted.push(bodyOf(init)); return response({ ok: false }, 409);
      }) });
    await client.load(); client.save(state(3));
    await expect(client.flush()).rejects.toThrow('activity_state_conflict');
    expect(posted).toHaveLength(1);
    expect(posted[0].expectedRevision).toBe(2);
    expect(errors.map(error => error.message)).toEqual(['activity_state_conflict']);
    const rejectedBuffer = storage.getItem(keyFor());
    expect(rejectedBuffer).toContain(posted[0].mutationId);
    client.save(state(4)); await client.flush();
    expect(posted).toHaveLength(1);
    expect(storage.getItem(keyFor())).toBe(rejectedBuffer); client.close();
  });

  it('a new document drops only an obsolete conflicting outbox and resumes the latest accepted state', async () => {
    const storage = memoryStorage();
    storage.setItem(keyFor(), JSON.stringify({ version: 1, pending: { ...identity,
      schemaVersion: ACTIVITY_CHECKPOINT_SCHEMA, learningSessionId: 'learning-session-a',
      expectedRevision: 1, mutationId: 'stale-tab-mutation', state: state(1) }, desired: state(2) }));
    const requests: string[] = [];
    const client = createActivityCheckpointClient(identity, { storage, fetcher: vi.fn(async (_url, init) => {
      requests.push(init?.method ?? 'GET');
      if (init?.method === 'POST') {
        expect(bodyOf(init)).toMatchObject({ expectedRevision: 1, mutationId: 'stale-tab-mutation' });
        return response({ ok: false }, 409);
      }
      return response(authority({ revision: 5, mutationId: 'winning-tab-mutation', value: state(5) }));
    }) });
    await expect(client.load()).resolves.toEqual(state(5));
    expect(requests).toEqual(['GET', 'POST', 'GET']);
    expect(storage.length).toBe(0);
    client.close();
  });

  it('writes once when the server recursively reorders JSON object keys', async () => {
    const storage = memoryStorage(), posted: Mutation[] = [];
    const authored = { z: [{ b: 2, a: 1 }], a: { z: 3, a: 4 } };
    const reordered = { a: { a: 4, z: 3 }, z: [{ a: 1, b: 2 }] };
    const client = createActivityCheckpointClient(identity, { storage, fetcher: vi.fn(async (_url, init) => {
      if (init?.method !== 'POST') return response(authority());
      const mutation = bodyOf(init); posted.push(mutation);
      if (posted.length > 1) throw new Error('reordered receipt must not cause another POST');
      return response(authority({ revision: 1, mutationId: mutation.mutationId, value: reordered }));
    }) });
    await client.load(); client.save(authored); await client.flush();
    expect(posted).toHaveLength(1); expect(storage.length).toBe(0);
    client.save(reordered); await client.flush();
    expect(posted).toHaveLength(1); client.close();
  });

  it('saves once without randomUUID on an insecure LAN origin', async () => {
    vi.stubGlobal('crypto', undefined);
    try {
      const posted: Mutation[] = [];
      const client = createActivityCheckpointClient(identity, { storage: memoryStorage(), fetcher: vi.fn(async (_url, init) => {
        if (init?.method !== 'POST') return response(authority());
        const mutation = bodyOf(init); posted.push(mutation);
        return response(authority({ revision: 1, mutationId: mutation.mutationId, value: mutation.state }));
      }) });
      await client.load(); client.save(state(1)); await client.flush();
      expect(posted).toHaveLength(1);
      expect(posted[0].mutationId).toMatch(/^activity_[a-z0-9]+_[a-z0-9]+$/);
      client.close();
    } finally { vi.unstubAllGlobals(); }
  });

  it('retains corrupt outbox bytes and refuses to save fresh initial state over them', async () => {
    for (const raw of ['{broken', '{"version":2}', '{"version":1,"pending":null,"desired":{"constructor":5}}']) {
      const storage = memoryStorage(); storage.setItem(keyFor(), raw);
      const fetcher = vi.fn(async () => response(authority({ revision: 5, value: state(3) })));
      const client = createActivityCheckpointClient(identity, { storage, fetcher });
      await expect(client.load()).rejects.toThrow(); client.save(state(0));
      expect(storage.getItem(keyFor())).toBe(raw);
      expect(fetcher).toHaveBeenCalledTimes(1); client.close();
    }
  });

  it('a closed document response cannot clear or overwrite a newer document outbox', async () => {
    const storage = memoryStorage(), old = deferred<Response>(); let sent!: Mutation;
    const client = createActivityCheckpointClient(identity, { storage, fetcher: vi.fn(async (_url, init) => {
      if (init?.method === 'POST') { sent = bodyOf(init); return old.promise; }
      return response(authority());
    }) });
    await client.load(); client.save(state(1)); const waiting = client.flush(); client.close();
    const newer = JSON.stringify({ version: 1, pending: { mutationId: 'new-document' }, desired: state(4) });
    storage.setItem(keyFor(), newer);
    old.resolve(response(authority({ revision: 1, mutationId: sent.mutationId, value: state(1) })));
    await waiting;
    expect(storage.getItem(keyFor())).toBe(newer);
  });

  it('freezes the session from GET in every POST when the classroom cookie changes to another child', async () => {
    const storage = memoryStorage(), posted: Mutation[] = [];
    let cookieSession = 'learning-session-a', writesToOtherChild = 0;
    const fetcher = vi.fn(async (_url, init) => {
      if (init?.method !== 'POST') return response(authority({ session: cookieSession,
        value: cookieSession === 'learning-session-a' ? state(1) : state(9) }));
      const mutation = bodyOf(init); posted.push(mutation);
      // Backend must compare the frozen requested identity before any write.
      if (mutation.learningSessionId !== cookieSession) return response({ ok: false }, 409);
      if (cookieSession === 'learning-session-b') writesToOtherChild++;
      return response(authority({ session: cookieSession, revision: 1,
        mutationId: mutation.mutationId, value: mutation.state }));
    });
    const oldDocument = createActivityCheckpointClient(identity, { storage, fetcher });
    await expect(oldDocument.load()).resolves.toEqual(state(1));
    cookieSession = 'learning-session-b'; oldDocument.save(state(2));
    await expect(oldDocument.flush()).rejects.toThrow('activity_state_conflict');
    expect(posted).toHaveLength(1);
    expect(posted[0].learningSessionId).toBe('learning-session-a');
    expect(writesToOtherChild).toBe(0);
    const originalBuffer = storage.getItem(keyFor())!;
    expect(JSON.parse(originalBuffer).pending.learningSessionId).toBe('learning-session-a');
    oldDocument.close();
    const nextChild = createActivityCheckpointClient(identity, { storage, fetcher });
    await expect(nextChild.load()).resolves.toEqual(state(9));
    expect(posted).toHaveLength(1);
    expect(storage.getItem(keyFor())).toBe(originalBuffer);
    expect(storage.getItem(keyFor(identity, 'learning-session-b'))).toBeNull();
    nextChild.close();
  });

  it.each(['learning-session-other', undefined])('rejects an outbox whose pending session is %s without removing its bytes', async learningSessionId => {
    const storage = memoryStorage();
    const raw = JSON.stringify({ version: 1, pending: { ...identity, learningSessionId,
      schemaVersion: ACTIVITY_CHECKPOINT_SCHEMA, expectedRevision: 0, mutationId: 'foreign-session', state: state(3) }, desired: state(3) });
    storage.setItem(keyFor(), raw);
    const fetcher = vi.fn(async () => response(authority()));
    const client = createActivityCheckpointClient(identity, { storage, fetcher });
    await expect(client.load()).rejects.toThrow('activity_local_buffer_invalid');
    client.save(state(0));
    expect(storage.getItem(keyFor())).toBe(raw);
    expect(fetcher).toHaveBeenCalledTimes(1); client.close();
  });

  it('continues consecutive authoritative writes after localStorage quota fails', async () => {
    const storage = memoryStorage(), posted: Mutation[] = [], errors: Error[] = [];
    const setItem = vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new DOMException('quota full', 'QuotaExceededError'); });
    const client = createActivityCheckpointClient(identity, { storage, onError: error => errors.push(error),
      fetcher: vi.fn(async (_url, init) => {
        if (init?.method !== 'POST') return response(authority());
        const mutation = bodyOf(init); posted.push(mutation);
        return response(authority({ revision: posted.length, mutationId: mutation.mutationId, value: mutation.state }));
      }) });
    try {
      await client.load();
      for (const step of [1, 2, 3]) {
        expect(client.save(state(step))).toBe(true);
        await client.flush();
      }
      expect(posted.map(mutation => [mutation.expectedRevision, mutation.state])).toEqual([
        [0, state(1)], [1, state(2)], [2, state(3)],
      ]);
      expect(posted.every(mutation => mutation.learningSessionId === 'learning-session-a')).toBe(true);
      expect(setItem).toHaveBeenCalledTimes(1);
      expect(errors.map(error => error.message)).toEqual(['activity_local_buffer_unavailable']);
      expect(storage.length).toBe(0);
    } finally { client.close(); setItem.mockRestore(); }
  });

  it('detects a concurrent storage owner before sending new work', async () => {
    const storage = memoryStorage(), fetcher = vi.fn(async () => response(authority()));
    const client = createActivityCheckpointClient(identity, { storage, fetcher });
    await client.load(); storage.setItem(keyFor(), 'new tab owns this outbox'); client.save(state(3));
    await client.flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(storage.getItem(keyFor())).toBe('new tab owns this outbox'); client.close();
  });

  it('sends large drawing archives without keepalive quota failure and replays their exact durable mutation', async () => {
    const storage = memoryStorage(), posted: Mutation[] = [];
    const large = { parts: Array(16).fill('汉'.repeat(4000)) };
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'POST') return response(authority());
      const size = new TextEncoder().encode(String(init.body)).length;
      if (init.keepalive && size > 65536) throw new TypeError('keepalive quota exceeded');
      expect(init.keepalive).toBe(size <= 60 * 1024);
      const mutation = bodyOf(init); posted.push(mutation);
      if (posted.length === 1) throw new TypeError('connection closed before receipt');
      return response(authority({ revision: posted.length - 1,
        mutationId: mutation.mutationId, value: mutation.state }));
    });
    const original = createActivityCheckpointClient(identity, { storage, fetcher });
    await original.load();
    expect(original.save(large)).toBe(true);
    const durable = storage.getItem(keyFor())!;
    expect(JSON.parse(durable).desired).toEqual(large);
    await expect(original.flush()).rejects.toThrow('connection closed');
    expect(storage.getItem(keyFor())).toBe(durable);
    original.close();
    const returning = createActivityCheckpointClient(identity, { storage, fetcher });
    await expect(returning.load()).resolves.toEqual(large);
    expect(posted[1]).toEqual(posted[0]);
    expect(storage.getItem(keyFor())).toBeNull();
    returning.save(state(2)); await returning.flush();
    expect(posted[2].expectedRevision).toBe(1);
    returning.close();
  });

  it('rejects mismatched server authority instead of hydrating or sending', async () => {
    const fetcher = vi.fn(async () => response(authority({ id: { ...identity, releaseSha256: 'c'.repeat(64) } })));
    const client = createActivityCheckpointClient(identity, { storage: memoryStorage(), fetcher });
    await expect(client.load()).rejects.toThrow('activity_identity_changed'); client.save(state(1));
    expect(fetcher).toHaveBeenCalledTimes(1); client.close();
  });

  it('accepts only bounded plain JSON state and does not alias caller objects', () => {
    const source = { nested: [1, true, null, '汉字'] }; const copy = activityState(source);
    source.nested[0] = 9; expect(copy).toEqual({ nested: [1, true, null, '汉字'] });
    const invalid = [null, [], new Date(), { x: NaN }, { x: Infinity }, { x: undefined },
      JSON.parse('{"__proto__":{}}'), { x: 'x'.repeat(16001) }, { x: Array(2001).fill(1) }];
    for (const value of invalid) expect(() => activityState(value)).toThrow('activity_state_invalid');
    const large = { parts: Array(5).fill('汉'.repeat(16000)) };
    expect(activityState(large)).toEqual(large);
    expect(() => activityState({ parts: Array(6).fill('汉'.repeat(16000)) })).toThrow('activity_state_too_large');
  });
});
