/** Storage addressing stays in the private server environment. */
export function courseStorageForcePathStyle(
  storage: { endpoint: string; bucket: string; region: string },
  environment: Record<string, string | undefined> = process.env,
): boolean {
  const provider = environment.COURSE_STORAGE_PROVIDER?.trim() || 's3-compatible';
  const style = environment.COURSE_STORAGE_ADDRESSING_STYLE?.trim() ||
    (provider === 'tencent-cos' ? 'virtual' : 'path');
  const invalid = () => { throw new Error('Course storage configuration invalid'); };
  if (!['s3-compatible', 'tencent-cos'].includes(provider) || !['path', 'virtual'].includes(style))
    return invalid();
  if (provider === 'tencent-cos') {
    const url = new URL(storage.endpoint);
    if (style !== 'virtual' || url.protocol !== 'https:' || url.port || url.username ||
        url.password || url.pathname !== '/' || url.search || url.hash ||
        url.hostname !== `cos.${storage.region}.myqcloud.com` ||
        !/^[a-z0-9][a-z0-9.-]{1,48}-[1-9][0-9]{4,}$/.test(storage.bucket))
      return invalid();
  }
  return style === 'path';
}
