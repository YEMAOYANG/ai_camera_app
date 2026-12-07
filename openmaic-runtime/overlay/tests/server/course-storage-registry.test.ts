import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('@/lib/server/course-archive-events', () => ({ enqueueLegacyClassroomArchive: vi.fn() }));
import {
  courseStorageAsset, readCourseStorageAsset, readCourseStorageFile,
  assertCourseStorageFileWritable, accessCourseStorageFile,
  withLocalCourseStorageFile,
  readCourseStorageJson, courseStorageVersion, inheritCourseStorageVersion,
  writeCourseStorageJsonIfRegistered, CourseStorageWriteConflict,
} from '@/lib/server/course-storage-registry';
import { readClassroom, writeJsonFileAtomic, persistClassroom } from '@/lib/server/classroom-storage';
import { GET, POST } from '@/app/api/classroom/route';
import { NextRequest } from 'next/server';
import { assertMiraFormalTtsRequest, executeMiraFormalTts, readMiraFormalTtsJob } from '@/lib/server/mira-formal-audio';
import { qualitySha } from '@/lib/server/mira-formal-quality-contract';

const room = { id: 'registry_room', stage: { id: 'registry_room' }, scenes: [], createdAt: 'frozen' };
const bytes = Buffer.from(JSON.stringify(room));
const sha256 = createHash('sha256').update(bytes).digest('hex');
const sourcePath = 'openmaic-runtime/.runtime/OpenMAIC/data/classrooms/registry_room.json';
const localPath = path.join(process.cwd(), 'data/classrooms/registry_room.json');
const asset = {
  sourcePath, path: sourcePath, sha256, byteSize: bytes.length, mimeType: 'application/json',
  storage: { endpoint: 'http://minio.test:9000', bucket: 'study', region: 'us-east-1' },
  locator: { kind: 'zip_member' as const, objectKey: '语文/课件.zip', etag: '"archive"',
    archiveSha256: 'a'.repeat(64), archiveByteSize: 1000, memberPath: '原稿/classroom.json' },
};
const fetchMock = vi.fn();
const absent = () => Response.json({ ok: false, error: { code: 'course_storage_asset_not_found' } }, { status: 404 });
const file = (body = bytes, headers: Record<string, string> = {}) => new Response(body, {
  headers: { 'X-Mira-File-Source': 'remote', 'X-Mira-File-Sha256': sha256,
    'Content-Length': String(body.length), ...headers },
});
beforeEach(() => {
  vi.stubEnv('COURSE_STORAGE_MODE', 'registry');
  vi.stubEnv('MIRA_BACKEND_INTERNAL_URL', 'http://backend.test:8000');
  vi.stubEnv('MIRA_INTERNAL_API_TOKEN', 'private-internal-token');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset().mockImplementation(async (url: URL) => url.pathname.endsWith('/asset')
    ? Response.json({ ok: true, asset }) : file());
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('reads remote registered classroom bytes and verifies the bound SHA without disk', async () => {
  const disk = vi.spyOn(fs, 'readFile').mockRejectedValue(new Error('local must not be used'));
  expect(await readClassroom(room.id)).toEqual(room);
  expect(disk).not.toHaveBeenCalled();
  expect(fetchMock.mock.calls[0][0].searchParams.has('sha256')).toBe(false);
  expect(fetchMock.mock.calls[1][0].searchParams.get('sha256')).toBe(sha256);
  expect(fetchMock.mock.calls[0][1]).toMatchObject({
    redirect: 'error', cache: 'no-store', headers: { 'X-Mira-Internal-Token': 'private-internal-token' },
  });
});

it('checks both classroom spellings before using an unregistered local candidate', async () => {
  const disk = vi.spyOn(fs, 'readFile').mockResolvedValue(Buffer.from('{"id":"stale"}'));
  fetchMock.mockImplementation(async (url: URL) => {
    if (url.pathname.endsWith('/file')) return file();
    const source = url.searchParams.get('path');
    return source === sourcePath ? absent() : Response.json({ ok: true, asset: {
      ...asset, sourcePath: source, path: source,
    } });
  });
  expect(await readClassroom(room.id)).toEqual(room);
  expect(disk).not.toHaveBeenCalled();
});

it('permits local new drafts only after an explicit unregistered result', async () => {
  fetchMock.mockImplementation(async () => absent());
  const disk = vi.spyOn(fs, 'readFile').mockResolvedValue(Buffer.from('local-new-draft'));
  expect(await readCourseStorageFile(localPath, 'utf8')).toBe('local-new-draft');
  expect(disk).toHaveBeenCalledWith(localPath);
  await expect(assertCourseStorageFileWritable(localPath)).resolves.toBeUndefined();
});

it.each([401, 403, 404, 409, 500])('never falls back on an unrecognised backend failure %s', async status => {
  fetchMock.mockResolvedValue(Response.json({ error: 'private upstream failure' }, { status }));
  const disk = vi.spyOn(fs, 'readFile').mockResolvedValue(Buffer.from('stale-local'));
  await expect(readCourseStorageFile(localPath)).rejects.toThrow('Course storage unavailable');
  expect(disk).not.toHaveBeenCalled();
});

it('checks expected SHA after registration lookup, and never treats mismatch as absence', async () => {
  await expect(courseStorageAsset(sourcePath, 'b'.repeat(64))).rejects.toThrow('Course storage unavailable');
  expect(fetchMock.mock.calls).toHaveLength(1);
  expect(fetchMock.mock.calls[0][0].searchParams.has('sha256')).toBe(false);
});

it.each([
  () => file(Buffer.alloc(bytes.length, 1)),
  () => file(bytes, { 'X-Mira-File-Sha256': 'b'.repeat(64) }),
  () => file(bytes, { 'X-Mira-File-Source': 'local' }),
  () => file(bytes, { 'Content-Length': String(bytes.length + 1) }),
  () => new Response('missing', { status: 404 }),
])('rejects corrupted or unbound registered payloads', async response => {
  fetchMock.mockImplementation(async (url: URL) => url.pathname.endsWith('/asset')
    ? Response.json({ ok: true, asset }) : response());
  const disk = vi.spyOn(fs, 'readFile');
  await expect(readCourseStorageFile(localPath)).rejects.toThrow('Course storage unavailable');
  expect(disk).not.toHaveBeenCalled();
});

it('bounds files before GET and refuses overwriting archived paid ledgers', async () => {
  const oversized = { ...asset, byteSize: 64 * 1024 * 1024 + 1 };
  await expect(readCourseStorageAsset(oversized)).rejects.toThrow('Course storage unavailable');
  expect(fetchMock).not.toHaveBeenCalled();
  const write = vi.spyOn(fs, 'writeFile');
  await expect(writeJsonFileAtomic(localPath, { changed: true })).rejects.toThrow('Course storage unavailable');
  expect(write).not.toHaveBeenCalled();
  await expect(accessCourseStorageFile(localPath)).resolves.toBeUndefined();
});

it('rejects unsafe or misbound registry identities and missing auth', async () => {
  for (const change of [{ sourcePath: 'different' }, { sha256: 'invalid' },
    { storage: { ...asset.storage, endpoint: 'http://user:secret@host' } },
    { locator: { ...asset.locator, memberPath: '../secrets' } }]) {
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true, asset: { ...asset, ...change } }));
    await expect(courseStorageAsset(sourcePath)).rejects.toThrow('Course storage unavailable');
  }
  vi.stubEnv('MIRA_INTERNAL_API_TOKEN', '');
  await expect(readCourseStorageFile(localPath)).rejects.toThrow('Course storage unavailable');
});

it('keeps source-code reads local and re-resolves each registered data read', async () => {
  vi.spyOn(fs, 'readFile').mockResolvedValue(Buffer.from('code'));
  expect(await readCourseStorageFile(path.join(process.cwd(), 'lib/source.ts'), 'utf8')).toBe('code');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await readCourseStorageFile(localPath)).toEqual(bytes);
  fetchMock.mockRejectedValue(new Error('private upstream URL'));
  await expect(readCourseStorageFile(localPath)).rejects.toThrow('Course storage unavailable');
});

it('reuses a remotely retained TTS receipt before any provider dispatch or local claim', async () => {
  vi.stubEnv('MIRA_FORMAL_AUDIO_DATA_DIR', '');
  const text = '十可以分成一个十和零个一。';
  const input = assertMiraFormalTtsRequest({
    requestId: 'registry-tts-math-001', classroomId: 'omclass_math_001',
    classroomContentSha256: '1'.repeat(64), subject: 'math',
    teacherProfileId: 'mira_math_clear', teacherProfileVersion: 2,
    teacherProfileSha256: '4f5a986a765f69798c8546d7f9091fe297f2a98c5353fdd01cd1aa06884c98fb',
    teacherGender: 'male', sceneId: 'scene_00', sceneOrder: 0,
    actionId: 'speech_00', narrationSegmentId: 'segment_00', text,
    textSha256: createHash('sha256').update(text).digest('hex'),
  });
  const record = { requestId: input.requestId, requestSha256: qualitySha(input), state: 'succeeded' };
  const payload = Buffer.from(JSON.stringify(record));
  const receiptSha = createHash('sha256').update(payload).digest('hex');
  fetchMock.mockImplementation(async (url: URL) => {
    const source = url.searchParams.get('path');
    return url.pathname.endsWith('/asset') ? Response.json({ ok: true, asset: {
      ...asset, sourcePath: source, path: source, sha256: receiptSha, byteSize: payload.length,
    } }) : new Response(payload, { headers: {
      'X-Mira-File-Sha256': receiptSha, 'X-Mira-File-Source': 'remote',
    } });
  });
  const provider = vi.fn();
  const write = vi.spyOn(fs, 'open');
  expect(await executeMiraFormalTts(input, { fetchImpl: provider })).toEqual({ record, created: false });
  expect(provider).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  fetchMock.mockRejectedValue(new Error('upstream unavailable'));
  await expect(executeMiraFormalTts(input, { fetchImpl: provider })).rejects.toThrow('Course storage unavailable');
  expect(provider).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

it('gives filename-only validators verified private temporary bytes and cleans them on failure', async () => {
  let temporary = '';
  await expect(withLocalCourseStorageFile(localPath, async file => {
    temporary = file;
    expect(await fs.readFile(file)).toEqual(bytes);
    expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
    expect((await fs.stat(path.dirname(file))).mode & 0o777).toBe(0o700);
    throw new Error('validator rejected');
  })).rejects.toThrow('validator rejected');
  await expect(fs.access(temporary)).rejects.toMatchObject({ code: 'ENOENT' });
});

function successfulPut(url: URL, init?: RequestInit) {
  if (init?.method !== 'PUT') return url.pathname.endsWith('/asset') ? Response.json({ ok: true, asset }) : file();
  const body = Buffer.from(init.body as Uint8Array);
  return Response.json({ ok: true, asset: { ...asset,
    sha256: createHash('sha256').update(body).digest('hex'), byteSize: body.length,
    locator: { kind: 'object', objectKey: '语文/统编版/一年级上册/2026-10-23/天地人/工作记录.json', etag: '"new"' },
  } });
}

it('keeps exact read provenance private, carries it explicitly through copies and updates it only after success', async () => {
  fetchMock.mockImplementation(successfulPut);
  const original = await readCourseStorageJson<Record<string, unknown>>(localPath);
  expect(courseStorageVersion(original)).toEqual({ sourcePath, sha256 });
  expect(Object.keys(original)).toEqual(Object.keys(room));
  expect(JSON.stringify(original)).toBe(JSON.stringify(room));
  const changed = inheritCourseStorageVersion({ ...original, changed: true }, original);
  const disk = vi.spyOn(fs, 'writeFile');
  await writeJsonFileAtomic(localPath, changed);
  const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(call[1].headers).toMatchObject({ 'If-Match': sha256, 'Content-Type': 'application/json' });
  expect(call[0].searchParams.has('sha256')).toBe(false);
  expect(courseStorageVersion(changed)?.sha256).toBe(createHash('sha256').update(call[1].body).digest('hex'));
  expect(disk).not.toHaveBeenCalled();
});

it('never refreshes an old read token from a newer head and never writes local shadows on conflict', async () => {
  const original = await readCourseStorageJson<Record<string, unknown>>(localPath);
  const changed = inheritCourseStorageVersion({ ...original, changed: true }, original);
  fetchMock.mockImplementation(async (url: URL, init?: RequestInit) => init?.method === 'PUT'
    ? Response.json({ ok: false }, { status: 409 })
    : Response.json({ ok: true, asset: { ...asset, sha256: 'b'.repeat(64) } }));
  const disk = vi.spyOn(fs, 'writeFile');
  await expect(writeJsonFileAtomic(localPath, changed)).rejects.toBeInstanceOf(CourseStorageWriteConflict);
  expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')![1].headers['If-Match']).toBe(sha256);
  expect(courseStorageVersion(changed)?.sha256).toBe(sha256);
  expect(disk).not.toHaveBeenCalled();
});

it('requires provenance for registered values and binds it to the original exact source path', async () => {
  const original = await readCourseStorageJson(localPath);
  const changed = { ...room, changed: true };
  await expect(writeJsonFileAtomic(localPath, changed)).rejects.toBeInstanceOf(CourseStorageWriteConflict);
  const otherPath = path.join(process.cwd(), 'data/classrooms/other.json');
  fetchMock.mockImplementation(async (url: URL) => Response.json({ ok: true, asset: {
    ...asset, sourcePath: url.searchParams.get('path'), path: url.searchParams.get('path'),
  } }));
  await expect(writeJsonFileAtomic(otherPath, inheritCourseStorageVersion(changed, original)))
    .rejects.toBeInstanceOf(CourseStorageWriteConflict);
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0);
});

it.each([403, 500])('rejects backend lifecycle or transfer failure %s without falling back', async status => {
  const original = await readCourseStorageJson(localPath);
  fetchMock.mockImplementation(async (url: URL, init?: RequestInit) => init?.method === 'PUT'
    ? Response.json({ error: 'private failure' }, { status }) : Response.json({ ok: true, asset }));
  const disk = vi.spyOn(fs, 'writeFile');
  await expect(writeJsonFileAtomic(localPath, original)).rejects.toThrow('Course storage unavailable');
  expect(disk).not.toHaveBeenCalled();
});

it.each(['hash', 'size', 'storage'])('refuses an unbound PUT success descriptor: %s', async kind => {
  const original = await readCourseStorageJson(localPath);
  fetchMock.mockImplementation(async (url: URL, init?: RequestInit) => {
    const response = successfulPut(url, init);
    if (init?.method !== 'PUT') return response;
    const payload = await response.json();
    if (kind === 'hash') payload.asset.sha256 = 'f'.repeat(64);
    if (kind === 'size') payload.asset.byteSize += 1;
    if (kind === 'storage') payload.asset.storage.bucket = 'other-study';
    return Response.json(payload);
  });
  await expect(writeCourseStorageJsonIfRegistered(localPath, original)).rejects.toThrow('Course storage unavailable');
  expect(courseStorageVersion(original)?.sha256).toBe(sha256);
});

it('GET exposes read SHA only as a header and POST carries caller If-Match through to registered update', async () => {
  fetchMock.mockImplementation(successfulPut);
  const read = await GET(new NextRequest('http://localhost/api/classroom?id=registry_room'));
  expect(read.headers.get('x-mira-file-sha256')).toBe(sha256);
  const body = await read.json();
  expect(body.classroom).toEqual(room);
  expect(JSON.stringify(body)).not.toContain('sourcePath');
  const post = await POST(new NextRequest('http://localhost/api/classroom', { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'If-Match': sha256 },
    body: JSON.stringify({ stage: room.stage, scenes: room.scenes }) }));
  expect(post.status).toBe(201);
  expect(post.headers.get('x-mira-file-sha256')).toMatch(/^[a-f0-9]{64}$/);
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(put[1].headers['If-Match']).toBe(sha256);
});

it('POST registered classroom without original version returns 409 before PUT or local write', async () => {
  const disk = vi.spyOn(fs, 'writeFile');
  const response = await POST(new NextRequest('http://localhost/api/classroom', { method: 'POST',
    body: JSON.stringify({ stage: room.stage, scenes: room.scenes }) }));
  expect(response.status).toBe(409);
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0);
  expect(disk).not.toHaveBeenCalled();
});

it('updates a registered artifact classroom at its original spelling rather than a flat local shadow', async () => {
  const id = 'omclass_registry_fixture', relative = `openmaic-runtime/.runtime/OpenMAIC/data/classrooms/${id}/artifact/classroom.json`;
  fetchMock.mockImplementation(async (url: URL, init?: RequestInit) => {
    const result = await successfulPut(url, init).json();
    result.asset.sourcePath = result.asset.path = relative;
    return Response.json(result);
  });
  const disk = vi.spyOn(fs, 'writeFile');
  await persistClassroom({ id, stage: { ...room.stage, id } as never, scenes: [] }, 'http://localhost', sha256);
  expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')![0].searchParams.get('path')).toBe(relative);
  expect(disk).not.toHaveBeenCalled();
});

it('retains local atomic persistence for a genuinely unregistered new draft', async () => {
  fetchMock.mockImplementation(async () => absent());
  vi.spyOn(fs, 'mkdir').mockResolvedValue(undefined);
  const write = vi.spyOn(fs, 'writeFile').mockResolvedValue(undefined);
  const rename = vi.spyOn(fs, 'rename').mockResolvedValue(undefined);
  await writeJsonFileAtomic(localPath, { draft: true });
  expect(write).toHaveBeenCalledOnce();
  expect(rename).toHaveBeenCalledOnce();
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0);
});

it('successive changes of the same read ledger use each verified prior saved SHA, without JSON fields', async () => {
  const ledger = [{ status: 'failed' }], payload = Buffer.from(JSON.stringify(ledger));
  const oldSha = createHash('sha256').update(payload).digest('hex');
  fetchMock.mockImplementation(async (url: URL, init?: RequestInit) => {
    if (init?.method === 'PUT') return successfulPut(url, init);
    return url.pathname.endsWith('/asset') ? Response.json({ ok: true, asset: { ...asset, sha256: oldSha, byteSize: payload.length } })
      : new Response(payload, { headers: { 'X-Mira-File-Source': 'remote', 'X-Mira-File-Sha256': oldSha } });
  });
  const read = await readCourseStorageJson<Array<{ status: string }>>(localPath);
  read.push({ status: 'started' });
  await writeJsonFileAtomic(localPath, read);
  const afterFirst = courseStorageVersion(read)!.sha256;
  read[1].status = 'needs_revision';
  await writeJsonFileAtomic(localPath, read);
  const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT');
  expect(puts[0][1].headers['If-Match']).toBe(oldSha);
  expect(puts[1][1].headers['If-Match']).toBe(afterFirst);
  expect(JSON.stringify(read)).toBe('[{"status":"failed"},{"status":"needs_revision"}]');
});

it('terminalizes a stale remote running audio job with its exact read SHA and no new provider claim', async () => {
  const requestId = 'registry-stale-tts';
  const record = { requestId, state: 'running', providerAttemptedAt: '2020-01-01T00:00:00Z' };
  const payload = Buffer.from(JSON.stringify(record)), oldSha = createHash('sha256').update(payload).digest('hex');
  fetchMock.mockImplementation(async (url: URL, init?: RequestInit) => {
    const source = url.searchParams.get('path');
    if (init?.method === 'PUT') {
      const result = await successfulPut(url, init).json();
      result.asset.sourcePath = result.asset.path = source;
      return Response.json(result);
    }
    return url.pathname.endsWith('/asset') ? Response.json({ ok: true, asset: { ...asset,
      sourcePath: source, path: source, sha256: oldSha, byteSize: payload.length,
    } }) : new Response(payload, { headers: { 'X-Mira-File-Source': 'remote', 'X-Mira-File-Sha256': oldSha } });
  });
  const disk = vi.spyOn(fs, 'open');
  const observed = await readMiraFormalTtsJob(requestId, new Date('2026-10-23T12:00:00Z'));
  expect(observed?.state).toBe('ambiguous');
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(put[1].headers['If-Match']).toBe(oldSha);
  expect(fetchMock.mock.calls.every(([url]) => url.origin === 'http://backend.test:8000')).toBe(true);
  expect(disk).not.toHaveBeenCalled();
});
