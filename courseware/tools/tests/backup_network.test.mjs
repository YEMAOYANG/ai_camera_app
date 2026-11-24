import test from 'node:test';
import assert from 'node:assert/strict';
import {backupClientOptions} from '../store_backup.mjs';

test('only an explicit existing IPv4 interface changes COS backup connections', () => {
  const interfaces = {en0: [{family: 'IPv4', address: '192.0.2.10', internal: false}],
    lo0: [{family: 'IPv4', address: '127.0.0.1', internal: true}]};
  const cos = {provider: 'tencent-cos'};
  assert.deepEqual(backupClientOptions(cos, {}, interfaces), {maxAttempts: 1});
  assert.deepEqual(backupClientOptions({provider: 's3-compatible'}, {MIRA_BACKUP_NETWORK_INTERFACE: 'en0'}, interfaces), {maxAttempts: 1});
  assert.deepEqual(backupClientOptions(cos, {MIRA_BACKUP_NETWORK_INTERFACE: 'en0'}, interfaces),
    {maxAttempts: 1, localAddress: '192.0.2.10'});
  for (const name of ['absent', 'lo0']) assert.throws(() =>
    backupClientOptions(cos, {MIRA_BACKUP_NETWORK_INTERFACE: name}, interfaces), /unavailable/);
});
