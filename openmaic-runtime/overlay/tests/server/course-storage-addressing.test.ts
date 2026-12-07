import { expect, it } from 'vitest';
import { courseStorageForcePathStyle } from '@/lib/server/course-storage-addressing';

const cos = {
  endpoint: 'https://cos.ap-guangzhou.myqcloud.com',
  bucket: 'study-1350855375',
  region: 'ap-guangzhou',
};

it('keeps existing MinIO path addressing and selects virtual hosts for COS', () => {
  expect(courseStorageForcePathStyle({
    endpoint: 'http://minio.invalid:9000', bucket: 'study', region: 'us-east-1',
  }, {})).toBe(true);
  expect(courseStorageForcePathStyle(cos, { COURSE_STORAGE_PROVIDER: 'tencent-cos' })).toBe(false);
});

it('rejects unsafe or incompatible COS endpoints before credentials are sent', () => {
  for (const endpoint of [
    'http://cos.ap-guangzhou.myqcloud.com',
    'https://study-1350855375.cos.ap-guangzhou.myqcloud.com',
    'https://cos.ap-shanghai.myqcloud.com',
    'https://cos.ap-guangzhou.myqcloud.com/private',
    'https://user:secret@cos.ap-guangzhou.myqcloud.com',
  ]) expect(() => courseStorageForcePathStyle({ ...cos, endpoint },
    { COURSE_STORAGE_PROVIDER: 'tencent-cos' })).toThrow();
  expect(() => courseStorageForcePathStyle(cos, {
    COURSE_STORAGE_PROVIDER: 'tencent-cos', COURSE_STORAGE_ADDRESSING_STYLE: 'path',
  })).toThrow();
});

it('rejects unknown providers and allows explicit virtual S3-compatible addressing', () => {
  expect(() => courseStorageForcePathStyle(cos, { COURSE_STORAGE_PROVIDER: 'typo' })).toThrow();
  expect(() => courseStorageForcePathStyle(cos, { COURSE_STORAGE_ADDRESSING_STYLE: 'typo' })).toThrow();
  expect(courseStorageForcePathStyle(cos, { COURSE_STORAGE_ADDRESSING_STYLE: 'virtual' })).toBe(false);
});
