/**
 * Jest configuration for unit tests (jsdom).
 *
 * Integration tests against the real DEV environment use jest.config.integration.cjs.
 * This file uses the .cjs extension because package.json sets "type": "module".
 */

// Path aliases, kept in line with vite.config.ts and tsconfig.json.
const ALIASES = [
  'constants',
  'components',
  'context',
  'hooks',
  'styles',
  'assets',
  'services',
  'routes',
  'pages',
  'utils',
  'layouts',
];

const moduleNameMapper = {
  // Stylesheets and images are handled by Vite; tests get a placeholder.
  '\\.(css|less|scss|sass)$': '<rootDir>/tests/jest/fileMock.cjs',
  '\\.(png|jpe?g|gif|svg|webp|ico)$': '<rootDir>/tests/jest/fileMock.cjs',
};
for (const alias of ALIASES) {
  moduleNameMapper[`^@${alias}$`] = `<rootDir>/src/${alias}`;
  moduleNameMapper[`^@${alias}/(.*)$`] = `<rootDir>/src/${alias}/$1`;
}

// Babel config is inline so Vite never picks up a project-level babel.config file.
const babelOptions = {
  babelrc: false,
  configFile: false,
  presets: [
    ['@babel/preset-env', { targets: { node: 'current' } }],
    ['@babel/preset-react', { runtime: 'automatic' }],
    '@babel/preset-typescript',
  ],
  plugins: [require.resolve('./tests/jest/importMetaEnvPlugin.cjs')],
};

/** @type {import('jest').Config} */
module.exports = {
  // jsdom plus Node's fetch/Response/Request/Headers (see tests/jest/jsdomEnvironment.cjs)
  testEnvironment: '<rootDir>/tests/jest/jsdomEnvironment.cjs',
  // Unit tests live in tests/ (mirroring src/); integration tests have their own config.
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/tests/integration/'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  transform: {
    '^.+\\.[cm]?[jt]sx?$': ['babel-jest', babelOptions],
  },
  moduleNameMapper,
  // Match the timers Vitest fakes by default, so promise-based code keeps working
  // while setTimeout/setInterval/Date are faked.
  fakeTimers: {
    doNotFake: [
      'nextTick',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'performance',
      'hrtime',
    ],
  },
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}', '!src/**/*.d.ts'],
  coverageProvider: 'v8',
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'json', 'html', 'lcov'],
};
