/**
 * jsdom test environment with Node's Fetch API exposed.
 *
 * jest-environment-jsdom does not provide fetch, Response, Request or Headers,
 * but Node 18+ does. Tests (and apiClient) rely on them, so copy Node's
 * implementations into the jsdom global. Vitest's jsdom environment did the same.
 */
const { TestEnvironment } = require('jest-environment-jsdom');

const NODE_GLOBALS = ['fetch', 'Response', 'Request', 'Headers', 'TextEncoder', 'TextDecoder'];

class JsdomWithFetchEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    for (const name of NODE_GLOBALS) {
      if (typeof this.global[name] === 'undefined' && typeof globalThis[name] !== 'undefined') {
        this.global[name] = globalThis[name];
      }
    }
  }
}

module.exports = JsdomWithFetchEnvironment;
