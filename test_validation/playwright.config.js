const { defineConfig } = require('@playwright/test');

const BASE_URL = (process.env.NATM_BASE_URL || 'http://localhost:8081').replace(/\/?$/, '/');

module.exports = defineConfig({
    testDir: './tests',
    timeout: 60000,
    expect: { timeout: 5000 },
    reporter: 'list',
    use: {
        baseURL: BASE_URL,
        trace: 'retain-on-failure',
    },
    projects: [
        {
            name: 'local',
            testIgnore: ['**/production/**'],
            retries: 1,
            use: { browserName: 'chromium' },
        },
        {
            name: 'production',
            testIgnore: [
                '**/feature8.spec.js',
                '**/feature9.spec.js',
                '**/feature10.spec.js',
                '**/playlist-dynamics.spec.js',
                '**/code-review-xss.spec.js',
                '**/recovery.spec.js',
                '**/stress.spec.js',
            ],
            retries: 0,
            workers: 1,
            fullyParallel: false,
            use: { browserName: 'chromium' },
        },
    ],
});
