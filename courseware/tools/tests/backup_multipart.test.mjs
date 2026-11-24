import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {uploadMultipart} from '../backup_multipart.mjs';

const hash = value => crypto.createHash('sha256').update(value).digest('hex');
async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(await fs.realpath(process.env.MIRA_TASK_TMPDIR), 'multipart-'));
  t.after(() => fs.rm(directory, {recursive: true}));
  const bytes = Buffer.alloc(12 * 1024 ** 2, 31), filename = path.join(directory, 'courseware-sources.zip');
  await fs.writeFile(filename, bytes);
  const file = {sha256: hash(bytes), byteSize: bytes.length, objectKey: 'immutable/' + hash(bytes)};
  const config = {bucket: 'test', endpoint: 'https://storage.invalid', provider: 'tencent-cos'};
  const parts = new Map(), calls = [], state = {failPart: null, completed: null, mutate: false};
  const client = {async send({constructor: {name}, input}) {
    calls.push({name, number: input.PartNumber});
    if (name === 'CreateMultipartUploadCommand') {
      assert.equal(input.ServerSideEncryption, 'AES256');
      assert.equal(input.Metadata.sha256, file.sha256);
      return {UploadId: 'owned-upload'};
    }
    if (name === 'ListPartsCommand') return {Parts: [...parts].map(([PartNumber, part]) =>
      ({PartNumber, ETag: part.etag, Size: part.bytes.length}))};
    if (name === 'UploadPartCommand') {
      assert.equal(input.UploadId, 'owned-upload');
      assert.equal(input.ContentMD5, crypto.createHash('md5').update(input.Body).digest('base64'));
      if (input.PartNumber === state.failPart) throw Error('interrupted');
      const etag = '"' + hash(input.Body) + '"';
      parts.set(input.PartNumber, {etag, bytes: Buffer.from(input.Body)});
      if (state.mutate) await fs.writeFile(filename, Buffer.alloc(bytes.length, 32));
      return {ETag: etag};
    }
    if (name === 'HeadObjectCommand') throw Object.assign(Error('absent'), {name: 'NotFound'});
    assert.equal(name, 'CompleteMultipartUploadCommand');
    assert.equal(input.IfNoneMatch, '*');
    assert.deepEqual(input.MultipartUpload.Parts.map(part => part.PartNumber), [1, 2, 3]);
    state.completed = Buffer.concat(input.MultipartUpload.Parts.map(part => parts.get(part.PartNumber).bytes));
    return {ETag: '"complete"'};
  }};
  const options = {partSize: 5 * 1024 ** 2, concurrency: 1};
  return {directory, filename, file, bytes, config, client, calls, parts, state, options};
}

test('uploads exact bounded parts and commits in order', async t => {
  const f = await fixture(t);
  await uploadMultipart(f.filename, f.file, f.config, f.client, {...f.options, concurrency: 3});
  assert.deepEqual(f.state.completed, f.bytes);
});

test('resumes an interrupted upload without retransmitting verified parts', async t => {
  const f = await fixture(t);
  f.state.failPart = 2;
  await assert.rejects(uploadMultipart(f.filename, f.file, f.config, f.client, f.options), /interrupted/);
  assert.equal(f.state.completed, null);
  f.state.failPart = null;
  await uploadMultipart(f.filename, f.file, f.config, f.client, f.options);
  assert.equal(f.calls.filter(call => call.name === 'CreateMultipartUploadCommand').length, 1);
  assert.equal(f.calls.filter(call => call.name === 'UploadPartCommand' && call.number === 1).length, 1);
  assert.deepEqual(f.state.completed, f.bytes);
});

test('replaces a mismatched staged part and refuses a changed target identity', async t => {
  const f = await fixture(t);
  f.state.failPart = 2;
  await assert.rejects(uploadMultipart(f.filename, f.file, f.config, f.client, f.options));
  await assert.rejects(uploadMultipart(f.filename, f.file, {...f.config, bucket: 'other'}, f.client, f.options), /identity mismatch/);
  f.parts.get(1).etag = '"different"';
  f.state.failPart = null;
  await uploadMultipart(f.filename, f.file, f.config, f.client, f.options);
  assert.equal(f.calls.filter(call => call.name === 'UploadPartCommand' && call.number === 1).length, 2);
  assert.deepEqual(f.state.completed, f.bytes);
});

test('never commits a source changed during transmission or with an incorrect hash', async t => {
  const f = await fixture(t);
  f.state.mutate = true;
  await assert.rejects(uploadMultipart(f.filename, f.file, f.config, f.client, f.options), /source changed/);
  assert.equal(f.state.completed, null);
  const g = await fixture(t);
  await assert.rejects(uploadMultipart(g.filename, {...g.file, sha256: '0'.repeat(64)}, g.config, g.client, g.options));
  assert.equal(g.state.completed, null);
});
