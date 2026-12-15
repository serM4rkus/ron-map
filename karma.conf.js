const path = require('node:path');

module.exports = function (config) {
  config.set({
    basePath: '',
    frameworks: ['jasmine'],
    plugins: [
      require('karma-jasmine'),
      require('karma-chrome-launcher'),
      require('karma-jasmine-html-reporter'),
      require('karma-coverage')
    ],
    jasmineHtmlReporter: {
      suppressAll: true
    },
    reporters: ['progress', 'kjhtml'],
    browsers: ['ChromeHeadless'],
    customLaunchers: {
      ChromeHeadlessCI: {
        base: 'ChromeHeadless',
        flags: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run']
      }
    },
    singleRun: true,
    captureTimeout: 120000,
    browserNoActivityTimeout: 60000,
    coverageReporter: {
      dir: path.join(__dirname, 'coverage/ron-map-app'),
      reporters: [
        { type: 'html', subdir: 'html' },
        { type: 'text-summary' },
        { type: 'lcovonly', subdir: '.', file: 'lcov.info' },
        { type: 'json-summary', subdir: '.', file: 'coverage-summary.json' }
      ],
      check: {
        global: {
          statements: 90,
          lines: 90,
          functions: 90,
          branches: 85
        }
      }
    }
  });
};
