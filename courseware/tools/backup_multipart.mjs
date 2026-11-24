/** Bounded, resumable uploads of immutable backup files. No source or object deletion. */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';

const require = createRequire(new URL('../../openmaic-runtime/.runtime/OpenMAIC/package.json', import.meta.url));
const {CreateMultipartUploadCommand, UploadPartCommand, ListPartsCommand,
  CompleteMultipartUploadCommand, HeadObjectCommand} = require('@aws-sdk/client-s3');
const digest = (bytes, algorithm = 'sha256', encoding = 'hex') => crypto.createHash(algorithm).update(bytes).digest(encoding);
const sameStat = (a, b) => ['ino', 'dev', 'size', 'mtimeNs', 'ctimeNs'].every(key => a[key] === b[key]);

export async function uploadMultipart(filename, file, config, client, {
  partSize = 8 * 1024 ** 2, concurrency = 8, timeoutMs = 900_000,
  statePath = path.join(path.dirname(filename), `.multipart-${file.sha256}.json`),
} = {}) {
  if (!Number.isSafeInteger(partSize) || partSize < 5 * 1024 ** 2 || partSize > 64 * 1024 ** 2
      || !Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 32) throw Error('Invalid multipart bounds');
  const before = await fs.lstat(filename, {bigint: true});
  if (!before.isFile() || Number(before.size) !== file.byteSize) throw Error('Multipart source changed');
  const identity = {schemaVersion: 'mira.backup-multipart.v1', endpoint: config.endpoint,
    bucket: config.bucket, key: file.objectKey, sha256: file.sha256, byteSize: file.byteSize, partSize};
  const send = command => client.send(command, {abortSignal: AbortSignal.timeout(timeoutMs)});
  let state;
  try {
    if (!(await fs.lstat(statePath)).isFile()) throw Error('Invalid multipart checkpoint');
    state = JSON.parse(await fs.readFile(statePath, 'utf8'));
    if (!Object.keys(identity).every(key => state[key] === identity[key]) || !state.uploadId
        || !Array.isArray(state.parts)) throw Error('Multipart checkpoint identity mismatch');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  let writes = Promise.resolve();
  const save = () => {
    const bytes = JSON.stringify(state);
    writes = writes.then(async () => {
      const temporary = statePath + '.' + crypto.randomUUID();
      await fs.writeFile(temporary, bytes, {flag: 'wx', mode: 0o600});
      await fs.rename(temporary, statePath);
    });
    return writes;
  };
  if (!state) {
    const started = await send(new CreateMultipartUploadCommand({Bucket: config.bucket, Key: file.objectKey,
      ContentType: 'application/zip', Metadata: {sha256: file.sha256},
      ...(config.provider === 'tencent-cos' ? {ServerSideEncryption: 'AES256'} : {})}));
    if (!started.UploadId) throw Error('Multipart upload identity missing');
    state = {...identity, uploadId: started.UploadId, parts: []};
    await save();
  }
  const remoteParts = new Map();
  let marker;
  do {
    const listed = await send(new ListPartsCommand({Bucket: config.bucket, Key: file.objectKey,
      UploadId: state.uploadId, ...(marker ? {PartNumberMarker: marker} : {})}));
    for (const part of listed.Parts || []) remoteParts.set(part.PartNumber, part);
    marker = listed.IsTruncated ? listed.NextPartNumberMarker : undefined;
    if (listed.IsTruncated && !marker) throw Error('Invalid multipart pagination');
  } while (marker);
  const handle = await fs.open(filename, 'r');
  let next = 1, failure;
  const count = Math.ceil(file.byteSize / partSize), complete = [];
  try {
    if (!sameStat(before, await handle.stat({bigint: true}))) throw Error('Multipart source changed');
    const workers = Array.from({length: Math.min(concurrency, count)}, async () => {
      while (!failure && next <= count) {
        const number = next++, offset = (number - 1) * partSize;
        try {
          const bytes = Buffer.alloc(Math.min(partSize, file.byteSize - offset));
          let read = 0;
          while (read < bytes.length) {
            const result = await handle.read(bytes, read, bytes.length - read, offset + read);
            if (!result.bytesRead) throw Error('Multipart source shortened');
            read += result.bytesRead;
          }
          const sha256 = digest(bytes), saved = state.parts.find(part => part.number === number);
          const remote = remoteParts.get(number);
          let etag;
          if (saved && remote && saved.sha256 === sha256 && saved.byteSize === bytes.length
              && saved.etag === remote.ETag && remote.Size === bytes.length) etag = saved.etag;
          else {
            const uploaded = await send(new UploadPartCommand({Bucket: config.bucket, Key: file.objectKey,
              UploadId: state.uploadId, PartNumber: number, Body: bytes, ContentLength: bytes.length,
              ContentMD5: digest(bytes, 'md5', 'base64')}));
            if (!uploaded.ETag) throw Error('Multipart part receipt missing');
            etag = uploaded.ETag;
            state.parts = state.parts.filter(part => part.number !== number);
            state.parts.push({number, sha256, byteSize: bytes.length, etag});
            await save();
          }
          complete.push({PartNumber: number, ETag: etag});
        } catch (error) {
          failure ||= error;
          state.failures ||= [];
          state.failures.push({partNumber: number, name: error?.name || 'Error',
            httpStatus: error?.$metadata?.httpStatusCode, at: new Date().toISOString()});
          await save();
        }
      }
    });
    await Promise.all(workers);
    await writes;
    if (failure) throw failure;
    if (!sameStat(before, await handle.stat({bigint: true}))
        || !sameStat(before, await fs.lstat(filename, {bigint: true}))) throw Error('Multipart source changed');
    // Rehash the assembled local source before committing the remote object.
    const checksum = crypto.createHash('sha256');
    for await (const chunk of handle.createReadStream({start: 0, autoClose: false})) checksum.update(chunk);
    if (checksum.digest('hex') !== file.sha256 || !sameStat(before, await handle.stat({bigint: true}))) {
      throw Error('Multipart source SHA-256 changed');
    }
    try {
      await send(new HeadObjectCommand({Bucket: config.bucket, Key: file.objectKey}));
      throw Error('Immutable destination appeared during upload; verify it before resuming');
    } catch (error) {
      if (!(error?.$metadata?.httpStatusCode === 404 || ['NotFound', 'NoSuchKey'].includes(error.name))) throw error;
    }
    const result = await send(new CompleteMultipartUploadCommand({Bucket: config.bucket, Key: file.objectKey,
      UploadId: state.uploadId, IfNoneMatch: '*', MultipartUpload: {Parts: complete.sort((a, b) => a.PartNumber - b.PartNumber)}}));
    state.completed = true;
    await save();
    return result;
  } finally { await handle.close(); }
}
