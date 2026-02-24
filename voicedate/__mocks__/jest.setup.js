// Prevent expo winter runtime from causing Jest scope errors
// by stubbing the global __ExpoImportMetaRegistry
Object.defineProperty(global, '__ExpoImportMetaRegistry', {
  get: () => ({ url: null }),
  configurable: true,
});
