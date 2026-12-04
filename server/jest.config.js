export default {
  rootDir: '..',
  testEnvironment: 'node',
  transform: {},
  testMatch: ['<rootDir>/server/test/**/*.test.js'],
  testTimeout: 120000,
  collectCoverageFrom: ['server/src/**/*.js', '!server/src/server.js'],
  coverageDirectory: 'coverage/server',
};
