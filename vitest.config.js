const { defineConfig } = require('vitest/config');

module.exports = defineConfig({
  test: {
    include: ['tests/**/*.test.mjs'],
    environment: 'happy-dom',
  },
});
