import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { NextRequest } from 'next/server';
import { HeadObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({ root: '' }));
const aws = vi.hoisted(() => ({ send: vi.fn(), configurations: [] as Record<string, unknown>[] }));
vi.mock('@/lib/server/classroom-storage', () => ({
  get CLASSROOMS_DIR() {
    return storage.root;
  },
  isValidClassroomId: (value: string) => /^[A-Za-z0-9_-]+$/.test(value),
}));
vi.mock('@/lib/logger', () => ({ createLogger: () => ({ error: vi.fn() }) }));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: { query: async () => ({ rows: [] }) },
  }),
}));
vi.mock('@aws-sdk/client-s3', async () => ({
  ...(await vi.importActual('@aws-sdk/client-s3')),
  S3Client: class {
    constructor(config: Record<string, unknown>) {
      aws.configurations.push(config);
    }
    send = aws.send;
    destroy() {}
  },
}));
import { GET, HEAD } from '@/app/api/classroom-media/[classroomId]/[...path]/route';
import { middleware } from '@/middleware';

const classroomId = 'tbpub_1234567890abcdef12345678';
const bytes = Buffer.from('0123456789abcdefghij');
const sha256 = createHash('sha256').update(bytes).digest('hex');
const objectKey = `mira-courseware/v1/blobs/sha256/${sha256}`;
let folder = '';
let manifestPath = '';
let cancelled = false;
let entry: { path: string; objectKey: string; sha256: string; byteSize: number; mimeType: string };

const manifest = (schemaVersion = 'mira.course-storage.manifest.v1', keyLayout?: string) =>
  fs.writeFile(
    manifestPath,
    JSON.stringify({
      schemaVersion,
      ...(keyLayout === undefined ? {} : { keyLayout }),
      snapshotId: 'fixture',
      files: [entry],
    }),
  );

function body(value: Uint8Array) {
  return {
    transformToWebStream: () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(value);
          controller.close();
        },
        cancel() {
          cancelled = true;
        },
      }),
  };
}

beforeEach(async () => {
  folder = await fs.mkdtemp(path.join(process.env.MIRA_TASK_TMPDIR ?? os.tmpdir(), 'media-s3-'));
  storage.root = path.join(folder, 'classrooms');
  await fs.mkdir(path.join(storage.root, classroomId, 'audio'), { recursive: true });
  await fs.writeFile(path.join(storage.root, classroomId, 'audio', 'teacher.wav'), bytes);
  await fs.writeFile(path.join(storage.root, classroomId, 'audio', 'unlisted.wav'), 'local-only');
  manifestPath = path.join(folder, 'manifest.json');
  entry = {
    path: `openmaic-runtime/.runtime/OpenMAIC/data/classrooms/${classroomId}/audio/teacher.wav`,
    objectKey,
    sha256,
    byteSize: bytes.length,
    mimeType: 'audio/wav',
  };
  await manifest();
  for (const [key, value] of Object.entries({
    COURSE_STORAGE_MODE: 'manifest',
    COURSE_STORAGE_ENDPOINT: 'http://minio.invalid:9000',
    COURSE_STORAGE_BUCKET: 'study',
    COURSE_STORAGE_PREFIX: 'mira-courseware/v1',
    COURSE_STORAGE_REGION: 'us-east-1',
    COURSE_STORAGE_ACCESS_KEY: 'fixture-access',
    COURSE_STORAGE_SECRET_KEY: 'fixture-secret',
    COURSE_STORAGE_MANIFEST_PATH: manifestPath,
  }))
    vi.stubEnv(key, value);
  cancelled = false;
  aws.configurations.length = 0;
  aws.send.mockReset().mockImplementation(async (command) => {
    if (command instanceof HeadObjectCommand)
      return {
        ContentLength: bytes.length,
        ContentType: 'audio/wav',
        ETag: '"fixture-etag"',
        Metadata: { sha256 },
      };
    if (command instanceof GetObjectCommand) {
      const range = /^bytes=(\d+)-(\d+)$/.exec(command.input.Range ?? '');
      const selected = range ? bytes.subarray(Number(range[1]), Number(range[2]) + 1) : bytes;
      return {
        ContentLength: selected.length,
        ContentType: 'audio/wav',
        Body: body(selected),
        ...(range ? { ContentRange: `bytes ${range[1]}-${range[2]}/${bytes.length}` } : {}),
      };
    }
    throw new Error('Unexpected SDK request');
  });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  if (folder) await fs.rm(folder, { recursive: true, force: true });
});

function registryAsset(kind = 'object') {
  return {
    sourcePath: entry.path, path: entry.path, sha256, byteSize: bytes.length, mimeType: 'audio/wav',
    storage: { endpoint: 'http://registry-minio.invalid:9000', bucket: 'registry-study', region: 'us-east-1' },
    locator: { kind, objectKey: '语文/统编版/一年级上册/2026-10-23/课件/音频.wav',
      etag: '"fixture-etag"', versionId: 'version-one',
      ...(kind === 'zip_member' ? { archiveSha256: 'a'.repeat(64), archiveByteSize: 1024, memberPath: '原稿/teacher.wav' } : {}),
    },
  };
}

function registryMode() {
  vi.stubEnv('COURSE_STORAGE_MODE', 'registry');
  vi.stubEnv('COURSE_STORAGE_MANIFEST_PATH', '');
  vi.stubEnv('MIRA_BACKEND_INTERNAL_URL', 'http://backend.invalid:8000');
  vi.stubEnv('MIRA_INTERNAL_API_TOKEN', 'fixture-internal');
  const implementation = aws.send.getMockImplementation()!;
  aws.send.mockImplementation(async command => ({ ...(await implementation(command)),
    ETag: '"fixture-etag"', VersionId: 'version-one', Metadata: { sha256 },
  }));
}

it('registry media uses the backend locator and pinned S3 identity without any local manifest', async () => {
  registryMode();
  const lookup = vi.fn(async (_url: URL) => Response.json({ ok: true, asset: registryAsset() }));
  vi.stubGlobal('fetch', lookup);
  await fs.rm(storage.root, { recursive: true });
  const response = await read('bytes=3-6');
  expect(response.status).toBe(206);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes.subarray(3, 7));
  expect(lookup).toHaveBeenCalledOnce();
  expect(lookup.mock.calls[0][0].searchParams.get('path')).toBe(entry.path);
  expect(aws.send.mock.calls[0][0].input).toMatchObject({ Bucket: 'registry-study',
    Key: registryAsset().locator.objectKey, IfMatch: '"fixture-etag"', VersionId: 'version-one' });
  expect(aws.configurations.at(-1)?.endpoint).toBe('http://registry-minio.invalid:9000');
});

it('registry media reads and verifies a private ZIP member through the backend and preserves ranges', async () => {
  registryMode();
  vi.stubGlobal('fetch', vi.fn(async (url: URL) => url.pathname.endsWith('/asset')
    ? Response.json({ ok: true, asset: registryAsset('zip_member') })
    : new Response(bytes, { headers: { 'X-Mira-File-Sha256': sha256, 'X-Mira-File-Source': 'remote' } })));
  const response = await read('bytes=1-2');
  expect(response.status).toBe(206);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes.subarray(1, 3));
  expect(aws.send).not.toHaveBeenCalled();
});

it('registry media permits only explicitly unregistered local new files and fails closed on identity drift', async () => {
  registryMode();
  const lookup = vi.fn(async () => Response.json({ ok: false,
    error: { code: 'course_storage_asset_not_found' } }, { status: 404 }));
  vi.stubGlobal('fetch', lookup);
  expect(await (await read(null, 'unlisted.wav')).text()).toBe('local-only');
  lookup.mockImplementation(async () => Response.json({ ok: true, asset: registryAsset() }));
  aws.send.mockResolvedValue({ ContentLength: bytes.length, ContentType: 'audio/wav',
    ETag: '"changed"', VersionId: 'version-one', Metadata: { sha256 } });
  const response = await read();
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain('012345');
});

function read(range: string | null = null, file = 'teacher.wav', id = classroomId, head = false) {
  const request = new NextRequest(`http://runtime.test/api/classroom-media/${id}/audio/${file}`, {
    method: head ? 'HEAD' : 'GET',
    headers: range === null ? {} : { Range: range },
  });
  return (head ? HEAD : GET)(request, {
    params: Promise.resolve({ classroomId: id, path: ['audio', file] }),
  });
}

it('serves a migrated original URL with no local directory and keeps credentials and S3 URLs private', async () => {
  await fs.rm(storage.root, { recursive: true });
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get('x-mira-media-source')).toBe('remote');
  expect(response.headers.get('content-type')).toBe('audio/wav');
  expect(response.headers.get('content-length')).toBe('20');
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
  const headers = JSON.stringify([...response.headers]);
  expect(headers).not.toMatch(/fixture-secret|fixture-access|minio\.invalid/);
  const config = aws.configurations.at(-1);
  if (config)
    expect(config).toMatchObject({
      forcePathStyle: true,
      credentials: { accessKeyId: 'fixture-access', secretAccessKey: 'fixture-secret' },
    });
  expect(aws.send.mock.calls[0][0].input).toMatchObject({ Bucket: 'study', Key: objectKey });
  expect(aws.send.mock.calls[1][0].input.IfMatch).toBe('"fixture-etag"');
});

it('delivers the original logical MIME when globally deduplicated blobs use a generic S3 type', async () => {
  const implementation = aws.send.getMockImplementation()!;
  aws.send.mockImplementation(async (command) => ({
    ...(await implementation(command)),
    ContentType: 'application/octet-stream',
  }));
  const response = await read();
  expect(response.headers.get('content-type')).toBe('audio/wav');
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
});

it.each([
  ['bytes=3-6', 3, 6],
  ['bytes=14-', 14, 19],
  ['bytes=-4', 16, 19],
  ['bytes=18-999', 18, 19],
  ['bytes=0-0', 0, 0],
])('preserves exact remote byte range %s', async (range, start, end) => {
  const response = await read(String(range));
  expect(response.status).toBe(206);
  expect(response.headers.get('content-range')).toBe(`bytes ${start}-${end}/20`);
  expect(response.headers.get('content-length')).toBe(String(Number(end) - Number(start) + 1));
  expect(response.headers.get('accept-ranges')).toBe('bytes');
  expect(Buffer.from(await response.arrayBuffer())).toEqual(
    bytes.subarray(Number(start), Number(end) + 1),
  );
});

it('returns 416 and HEAD without opening or downloading the remote object body', async () => {
  const unsatisfiable = await read('bytes=20-');
  expect(unsatisfiable.status).toBe(416);
  expect(unsatisfiable.headers.get('content-range')).toBe('bytes */20');
  expect((await unsatisfiable.arrayBuffer()).byteLength).toBe(0);
  const head = await read(null, 'teacher.wav', classroomId, true);
  expect(head.status).toBe(200);
  expect(head.headers.get('content-length')).toBe('20');
  expect((await head.arrayBuffer()).byteLength).toBe(0);
  expect(aws.send.mock.calls.every(([command]) => command instanceof HeadObjectCommand)).toBe(true);
});

it('ignores unsupported multipart ranges exactly as the local route does', async () => {
  const response = await read('bytes=0-2,5-6');
  expect(response.status).toBe(200);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
});

it('uses local bytes only for unlisted entries in manifest mode; strict remote mode denies them', async () => {
  const local = await read(null, 'unlisted.wav');
  expect(local.status).toBe(200);
  expect(local.headers.get('x-mira-media-source')).toBe('local');
  expect(await local.text()).toBe('local-only');
  expect(aws.send).not.toHaveBeenCalled();
  vi.stubEnv('COURSE_STORAGE_MODE', 'remote');
  expect((await read(null, 'unlisted.wav')).status).toBe(404);
  expect(aws.send).not.toHaveBeenCalled();
});

it.each([
  [{ name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } }, 404],
  [{ name: 'AccessDenied', message: 'fixture-secret', $metadata: { httpStatusCode: 403 } }, 502],
  [new Error('endpoint or credential failure fixture-secret'), 502],
])('fails closed for a listed object when S3 fails', async (error, status) => {
  aws.send.mockRejectedValue(error);
  const response = await read();
  expect(response.status).toBe(status);
  expect(await response.text()).not.toMatch(/fixture-secret|local-only|012345/);
});

it('fails closed on an invalid manifest, unsafe object key, or metadata mismatch', async () => {
  entry.objectKey = '../private';
  await manifest();
  expect((await read()).status).toBe(502);
  expect(aws.send).not.toHaveBeenCalled();
  entry.objectKey = objectKey;
  await manifest();
  aws.send.mockResolvedValue({ ContentLength: bytes.length + 1, ContentType: 'audio/wav' });
  expect((await read()).status).toBe(502);
  await fs.writeFile(manifestPath, '{}');
  expect((await read()).status).toBe(502);
});

it('checks actual streamed full-object bytes against the frozen migration hash', async () => {
  aws.send.mockImplementation(async (command) =>
    command instanceof HeadObjectCommand
      ? { ContentLength: bytes.length, ContentType: 'audio/wav', ETag: '"fixture-etag"' }
      : {
          ContentLength: bytes.length,
          ContentType: 'audio/wav',
          Body: body(Buffer.alloc(bytes.length, 1)),
        },
  );
  const response = await read();
  await expect(response.arrayBuffer()).rejects.toThrow('Media storage unavailable');
});

it('rejects a storage server that ignores the requested Range', async () => {
  aws.send.mockImplementation(async (command) =>
    command instanceof HeadObjectCommand
      ? { ContentLength: bytes.length, ContentType: 'audio/wav' }
      : { ContentLength: bytes.length, ContentType: 'audio/wav', Body: body(bytes) },
  );
  expect((await read('bytes=1-2')).status).toBe(502);
});

it('retains path, recovery-classroom, and existing access-code boundaries before reading S3', async () => {
  expect((await read(null, '../teacher.wav')).status).toBe(400);
  expect((await read(null, 'teacher.wav', '../other')).status).toBe(400);
  vi.stubEnv('COURSE_STORAGE_MODE', 'remote');
  expect((await read(null, 'teacher.wav', 'omclass_private')).status).toBe(404);
  vi.stubEnv('ACCESS_CODE', 'fixture-access-code');
  const denied = await middleware(
    new NextRequest('http://runtime.test/api/classroom-media/test/audio/teacher.wav'),
  );
  expect(denied.status).toBe(401);
  expect(aws.send).not.toHaveBeenCalled();
});

it('forwards cancellation to the S3 response stream', async () => {
  aws.send.mockImplementation(async (command) =>
    command instanceof HeadObjectCommand
      ? { ContentLength: bytes.length, ContentType: 'audio/wav' }
      : {
          ContentLength: bytes.length,
          ContentType: 'audio/wav',
          Body: {
            transformToWebStream: () =>
              new ReadableStream<Uint8Array>({
                cancel() {
                  cancelled = true;
                },
              }),
          },
        },
  );
  const response = await read();
  await response.body?.cancel();
  expect(cancelled).toBe(true);
});

const namedPrefix = '2026-10-23';
const namedVoice = `${namedPrefix}/语文/一年级上册-金木水火土/金木水火土-老师讲解-001.wav`;

it('reads classified subject/edition/grade/date/course media while preserving frozen classroom URLs', async () => {
  vi.stubEnv('COURSE_STORAGE_PREFIX', namedPrefix);
  entry.objectKey = `语文/统编版/一年级/${namedPrefix}/金木水火土/金木水火土-音频-001.wav`;
  await manifest('mira.course-storage.manifest.v2', 'subject-edition-grade-date-course-v1');
  await fs.rm(storage.root, { recursive: true });
  const response = await read();
  expect(response.status).toBe(200);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
  expect(aws.send.mock.calls[0][0].input.Key).toBe(entry.objectKey);
});

it.each([
  `语文/统编版/一年级/2026-10-24/课件/音频.wav`,
  `语文/../一年级/${namedPrefix}/课件/音频.wav`,
  `语文/统编版/一年级/${namedPrefix}/课件/原稿.json`,
  `语文/统编版/一年级/${namedPrefix}/课件/音频\u0085.wav`,
  `语文/统编版/${namedPrefix}/课件/音频.wav`,
  `语文/统编版/一年级/${namedPrefix}/课件/多余目录/音频.wav`,
])('rejects unsafe or misbound classified media keys: %s', async (objectKey) => {
  vi.stubEnv('COURSE_STORAGE_PREFIX', namedPrefix);
  entry.objectKey = objectKey;
  await manifest('mira.course-storage.manifest.v2', 'subject-edition-grade-date-course-v1');
  expect((await read()).status).toBe(502);
  expect(aws.send).not.toHaveBeenCalled();
});

it('reads a v2 Chinese object key through the original classroom URL after the local copy is absent', async () => {
  vi.stubEnv('COURSE_STORAGE_PREFIX', namedPrefix);
  entry.objectKey = namedVoice;
  await manifest('mira.course-storage.manifest.v2');
  await fs.rm(storage.root, { recursive: true });
  const response = await read('bytes=1-4');
  expect(response.status).toBe(206);
  expect(response.headers.get('x-mira-media-source')).toBe('remote');
  expect(response.headers.get('content-type')).toBe('audio/wav');
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes.subarray(1, 5));
  expect(aws.send.mock.calls[0][0].input.Key).toBe(namedVoice);
  expect(aws.send.mock.calls[1][0].input.Key).toBe(namedVoice);
});

it('uses each complete v2 object key when two courses share identical media bytes', async () => {
  vi.stubEnv('COURSE_STORAGE_PREFIX', namedPrefix);
  entry.objectKey = namedVoice;
  const otherId = 'tbpub_aaaaaaaaaaaaaaaaaaaaaaaa';
  const otherKey = `${namedPrefix}/语文/一年级上册-天地人/天地人-老师讲解-001.wav`;
  await fs.writeFile(
    manifestPath,
    JSON.stringify({
      schemaVersion: 'mira.course-storage.manifest.v2',
      snapshotId: 'named-two-courses',
      files: [
        entry,
        { ...entry, path: entry.path.replace(classroomId, otherId), objectKey: otherKey },
      ],
    }),
  );
  for (const id of [classroomId, otherId]) {
    expect(Buffer.from(await (await read(null, 'teacher.wav', id)).arrayBuffer())).toEqual(bytes);
  }
  expect(
    aws.send.mock.calls
      .filter(([command]) => command instanceof HeadObjectCommand)
      .map(([command]) => command.input.Key),
  ).toEqual([namedVoice, otherKey]);
});

it.each([
  ['wrong prefix', namedVoice.replace(namedPrefix, '2026-10-230')],
  ['missing segment', `${namedPrefix}/语文/讲解.wav`],
  ['extra segment', `${namedPrefix}/语文/一年级/课件/讲解.wav`],
  ['blank segment', `${namedPrefix}/ /课件/讲解.wav`],
  ['dot segment', `${namedPrefix}/./课件/讲解.wav`],
  ['parent segment', `${namedPrefix}/语文/../讲解.wav`],
  ['backslash', `${namedPrefix}/语文/课件/讲\\解.wav`],
  ['control character', `${namedPrefix}/语文/课件/讲\u0000解.wav`],
  ['DEL', `${namedPrefix}/语文/课件/讲\u007f解.wav`],
  ['C1 control', `${namedPrefix}/语文/课件/讲\u0085解.wav`],
  ['UTF8 segment over 255 bytes', `${namedPrefix}/语文/${'课'.repeat(86)}/讲解.wav`],
  ['wrong MIME', `${namedPrefix}/语文/课件/图片.png`],
  ['HTML', `${namedPrefix}/语文/课件/课件.html`],
  ['JSON', `${namedPrefix}/语文/课件/索引.json`],
  ['GLB outside public media scope', `${namedPrefix}/语文/课件/模型.glb`],
])('rejects a v2 %s before contacting object storage', async (_name, key) => {
  vi.stubEnv('COURSE_STORAGE_PREFIX', namedPrefix);
  entry.objectKey = key;
  await manifest('mira.course-storage.manifest.v2');
  expect((await read()).status).toBe(502);
  expect(aws.send).not.toHaveBeenCalled();
});

it('keeps the v1 hash-key contract strict instead of treating old manifests as v2', async () => {
  vi.stubEnv('COURSE_STORAGE_PREFIX', namedPrefix);
  entry.objectKey = namedVoice;
  await manifest();
  expect((await read()).status).toBe(502);
  expect(aws.send).not.toHaveBeenCalled();
});

it('lets the installed AWS SDK encode Chinese and reserved characters as literal path segments', async () => {
  const actual = await vi.importActual<typeof import('@aws-sdk/client-s3')>('@aws-sdk/client-s3');
  const key = `${namedPrefix}/语文/一年级上册-问?题#百分%/老师讲解-%2F-001.wav`;
  const paths: string[] = [];
  const client = new actual.S3Client({
    endpoint: 'http://storage.invalid:9000',
    region: 'us-east-1',
    credentials: { accessKeyId: 'fixture', secretAccessKey: 'fixture' },
    forcePathStyle: true,
    requestHandler: {
      handle: async (request: { path: string }) => {
        paths.push(request.path);
        return {
          response: {
            statusCode: 200,
            headers: { 'content-length': '0' },
            body: Readable.from([]),
          },
        };
      },
    },
  });
  try {
    await client.send(new actual.HeadObjectCommand({ Bucket: 'study', Key: key }));
    expect(paths).toEqual([`/study/${key.split('/').map(encodeURIComponent).join('/')}`]);
    expect(paths[0]).not.toContain('?');
    expect(paths[0]).not.toContain('#');
    expect(paths[0]).toContain('%252F');
  } finally {
    client.destroy();
  }
});
