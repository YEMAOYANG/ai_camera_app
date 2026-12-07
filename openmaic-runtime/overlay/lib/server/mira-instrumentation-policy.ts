const instrumentationBoundary = {
  nodeRuntimeOnly: true,
  edgeBundle: 'excluded',
  collector: 'asset-collector-schedule',
  serverExternalPackages: ['@openmaic/storage', 'pg'],
} as const;

/** Safe health metadata for the Node-only persistence instrumentation boundary. */
export function getMiraInstrumentationBoundaryPolicy() {
  return {
    ...instrumentationBoundary,
    serverExternalPackages: [...instrumentationBoundary.serverExternalPackages],
  };
}
