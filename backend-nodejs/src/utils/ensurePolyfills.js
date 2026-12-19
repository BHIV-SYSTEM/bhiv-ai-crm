/**
 * Runtime polyfills for older Node.js LTS releases (Node 18/20) in production.
 */
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function withResolversPolyfill() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}
