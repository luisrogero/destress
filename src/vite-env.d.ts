/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' only in the e2e build: enables the test hook. */
  readonly VITE_TEST_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
