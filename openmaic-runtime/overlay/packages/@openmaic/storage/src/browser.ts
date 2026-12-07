/**
 * Browser-safe entry point for client bundles.
 *
 * The package root also exports PostgreSQL and object-storage adapters. Those
 * adapters correctly depend on Node built-ins, but webpack resolves every
 * static re-export before tree-shaking and would otherwise pull `node:crypto`
 * into a browser compilation. Keep the browser surface explicit and free of
 * server adapters.
 */
export type { DeviceSafeKVStore, KVScope, KVStore, LocalKVStore } from './kv/types.js';
export { assertKVScope, DEFAULT_KV_SCOPE, KVScopeViolationError } from './kv/types.js';
export { BrowserKVStore, type BrowserKVStoreOptions } from './kv/browser.js';
export {
  HttpAccountKV,
  HttpKVStore,
  HttpKVStoreError,
  type AccountScope,
  type HttpAccountKVOptions,
  type HttpKVHeadersContext,
  type HttpKVHeadersHook,
  type HttpKVStoreOptions,
} from './kv/http.js';

export { BrowserAssetStore, type BrowserAssetStoreOptions } from './asset/browser-store.js';
export {
  HttpAssetStore,
  HttpAssetStoreError,
  type HttpAssetHeadersContext,
  type HttpAssetHeadersHook,
  type HttpAssetStoreOptions,
} from './asset/http.js';
export { newAssetId, toAssetId, type AssetId } from './asset/id.js';
export {
  ASSET_DESCRIPTOR_MEDIA_TYPE,
  AssetImmutableError,
  AssetNotFoundError,
  AssetQuotaExceededError,
  AssetRootedError,
  DEFAULT_RENDERABLE_TYPES,
  EXCLUDED_RENDERABLE_TYPES,
  type AssetBytes,
  type AssetIdentity,
  type AssetIndirectRead,
  type AssetIndirectReadRequest,
  type AssetPrincipal,
  type AssetStore,
} from './asset/types.js';

export {
  kvPersistStorage,
  type PersistedValue,
  type PersistStorageLike,
} from './zustand/persist.js';

export type {
  DocumentStore,
  MaicDocument,
  DocumentSummary,
  DocumentFolder,
  DocumentFolderStore,
  SceneLike,
  SceneValidator,
  StageValidator,
  StageSceneManifest,
  StageFreshnessManifest,
  StageFreshnessManifestStore,
} from './document/types.js';
export { StorageBusyError, isStorageBusyError } from './store-errors.js';
export {
  DocumentFolderLimitError,
  DocumentNotFoundError,
  DocumentVersionError,
  DocumentWriteRefusedError,
  isDocumentWriteRefusedError,
} from './document/types.js';
export { BrowserDocumentStore, type BrowserDocumentStoreOptions } from './document/browser.js';
export {
  HttpDocumentStore,
  HttpDocumentStoreError,
  type HttpDocumentHeadersContext,
  type HttpDocumentHeadersHook,
  type HttpDocumentStoreOptions,
  type HttpDocumentWriteOptions,
} from './document/http.js';

export type {
  RuntimeStore,
  RuntimeSessionInit,
  RuntimePayloadValidator,
  RuntimeAppendOptions,
  RuntimeTailOptions,
} from './runtime/types.js';
export {
  RuntimeAppendConflictError,
  RuntimeSessionExistsError,
  RuntimeStageNotFoundError,
} from './runtime/types.js';
export { BrowserRuntimeStore, type BrowserRuntimeStoreOptions } from './runtime/browser.js';

export type { AssetRef, AssetMeta, BinaryBlob, StorageProvider } from '@openmaic/dsl';
