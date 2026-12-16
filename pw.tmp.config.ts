import base from './playwright.config';
const PORT = 4231;
export default {
  ...base,
  projects: [
    { name: 'subpath', use: { baseURL: `http://localhost:${PORT}/destress/` } },
    { name: 'root', use: { baseURL: `http://localhost:${PORT}/` } },
  ],
  webServer: { ...base.webServer, command: `node e2e/serve.mjs dist-e2e ${PORT} /destress/`, url: `http://localhost:${PORT}/destress/`, reuseExistingServer: false },
};
