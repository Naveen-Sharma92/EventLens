import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
const source = readFileSync(new URL("../browser.js", import.meta.url), "utf8");
function setup(fetch = async () => ({ ok: true })) {
  const calls = [],
    values = new Map();
  const context = vm.createContext({
    URL,
    Blob,
    AbortSignal,
    crypto: webcrypto,
    Date,
    Error,
    JSON,
    innerWidth: 1280,
    location: { pathname: "/pricing" },
    navigator: {},
    setInterval: () => 1,
    clearInterval() {},
    localStorage: {
      getItem: (k) => values.get(k),
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
    },
    sessionStorage: {
      getItem: (k) => values.get(k),
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
    },
    fetch: async (...args) => {
      calls.push(args);
      return fetch(...args);
    },
  });
  vm.runInContext(source, context);
  return {
    sdk: context.EventLens.init({
      key: "el_test",
      endpoint: "http://localhost/api/collect",
      consent: true,
    }),
    calls,
    values,
    context,
  };
}
test("batches custom events, identity, session and page path without query strings", async () => {
  const { sdk, calls } = setup();
  sdk.identify("customer-1");
  sdk.page();
  sdk.track("purchase", { amount: 12 });
  await sdk.flush();
  const payload = JSON.parse(calls[0][1].body);
  assert.equal(payload.events.length, 2);
  assert.equal(payload.events[0].userId, "customer-1");
  assert.equal(payload.events[0].properties.path, "/pricing");
  assert.equal(payload.events[0].sessionId, payload.events[1].sessionId);
  assert.equal(calls[0][1].credentials, "omit");
  sdk.destroy();
});
test("does not collect or persist identity before consent; revocation clears queue", async () => {
  const { context, calls, values } = setup();
  values.clear();
  const sdk = context.EventLens.init({
    key: "private",
    endpoint: "http://localhost/api/collect",
    consent: false,
  });
  sdk.track("ignored");
  await sdk.flush();
  assert.equal(calls.length, 0);
  assert.equal(values.size, 0);
  sdk.setConsent(true);
  sdk.track("queued");
  sdk.setConsent(false);
  await sdk.flush();
  assert.equal(calls.length, 0);
  sdk.destroy();
});
test("retries transient failure with the same event id", async () => {
  let n = 0;
  const { sdk, calls } = setup(async () => ({ ok: ++n > 1, status: 503 }));
  sdk.track("signup");
  assert.equal(await sdk.flush(), false);
  assert.equal(await sdk.flush(), true);
  assert.equal(
    JSON.parse(calls[0][1].body).events[0].eventId,
    JSON.parse(calls[1][1].body).events[0].eventId,
  );
  sdk.destroy();
});
test("drops permanently invalid batches and isolates storage failures", async () => {
  const { sdk, calls, context } = setup(async () => ({
    ok: false,
    status: 400,
  }));
  context.localStorage = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("blocked");
    },
  };
  sdk.reset();
  sdk.track("signup");
  await sdk.flush();
  await sdk.flush();
  assert.equal(calls.length, 1);
  sdk.destroy();
});

test("revoking consent prevents an in-flight failure from restoring cleared events", async () => {
  for (const networkFailure of [false, true]) {
    let finish;
    const { sdk, calls } = setup(
      () =>
        new Promise((resolve, reject) => {
          finish = () =>
            networkFailure
              ? reject(new Error("offline"))
              : resolve({ ok: false, status: 503 });
        }),
    );
    sdk.track("before_revocation");
    const pending = sdk.flush();
    sdk.setConsent(false);
    sdk.setConsent(true);
    finish();
    await pending;
    assert.equal(await sdk.flush(), false);
    assert.equal(calls.length, 1);
    sdk.destroy();
  }
});
