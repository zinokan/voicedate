// Mock for all expo/src/winter/* modules to avoid Jest scope issues
module.exports = {
  ImportMetaRegistry: { url: null },
  installGlobal: () => {},
  installFormDataPatch: () => {},
  TextDecoder: global.TextDecoder,
  TextDecoderStream: undefined,
  TextEncoderStream: undefined,
  URL: global.URL,
  URLSearchParams: global.URLSearchParams,
};
