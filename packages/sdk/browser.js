(function (root) {
  "use strict";
  function init(options) {
    if (!options || !options.key || !options.endpoint)
      throw new Error("EventLens requires key and endpoint");
    const endpoint = new URL(options.endpoint);
    if (!["http:", "https:"].includes(endpoint.protocol))
      throw new Error("Use an http(s) endpoint");
    const uuid = () => root.crypto.randomUUID();
    const storage = (kind, key, value) => {
      try {
        if (value !== undefined) root[kind].setItem(key, value);
        return root[kind].getItem(key);
      } catch {
        return null;
      }
    };
    let consent = options.consent === true,
      userId = options.userId || null;
    let consentEpoch = 0;
    let sessionId = uuid(),
      lastActivity = 0,
      queue = [],
      sending = false,
      stopped = false;
    const scope = "eventlens:" + options.key + ":";
    const onError = (err) => {
      try {
        if (options.onError) options.onError(err);
      } catch {}
    };
    function identity() {
      if (!userId) {
        userId = storage("localStorage", scope + "user") || uuid();
        storage("localStorage", scope + "user", userId);
      }
      const previous = storage("sessionStorage", scope + "session");
      try {
        const saved = previous && JSON.parse(previous);
        if (saved && Date.now() - saved.at < 30 * 60 * 1000) {
          sessionId = saved.id;
          lastActivity = saved.at;
        }
      } catch {}
    }
    function track(name, properties) {
      if (!consent || stopped) return;
      if (typeof name !== "string" || !name || name.length > 100)
        throw new Error("Invalid event name");
      if (Date.now() - lastActivity >= 30 * 60 * 1000) sessionId = uuid();
      lastActivity = Date.now();
      storage(
        "sessionStorage",
        scope + "session",
        JSON.stringify({ id: sessionId, at: lastActivity }),
      );
      const width = root.innerWidth || 1280;
      queue.push({
        eventId: uuid(),
        name,
        userId,
        sessionId,
        timestamp: new Date().toISOString(),
        device: width < 768 ? "mobile" : width < 1024 ? "tablet" : "desktop",
        country: options.country || "Unknown",
        properties: properties || {},
      });
      if (queue.length > 1000) {
        queue.shift();
        onError(new Error("Event queue full; oldest event dropped"));
      }
      if (queue.length >= 20) void flush();
    }
    async function flush() {
      if (!consent || stopped || sending || !queue.length) return false;
      sending = true;
      const batch = queue.splice(0, 100);
      const batchEpoch = consentEpoch;
      try {
        const response = await root.fetch(endpoint.href, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: options.key, events: batch }),
          credentials: "omit",
          keepalive: true,
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) {
          // Validation/auth failures are permanent. Retry throttling/server failures.
          if (
            consent &&
            !stopped &&
            batchEpoch === consentEpoch &&
            (response.status === 429 || response.status >= 500)
          )
            queue.unshift(...batch);
          throw new Error("EventLens collection failed: " + response.status);
        }
        return true;
      } catch (err) {
        if (
          consent &&
          !stopped &&
          batchEpoch === consentEpoch &&
          !(
            err instanceof Error &&
            err.message.startsWith("EventLens collection failed:")
          )
        )
          queue.unshift(...batch);
        onError(err);
        return false;
      } finally {
        queue = queue.slice(0, 1000);
        sending = false;
      }
    }
    function unload() {
      if (!consent || !queue.length || stopped || !root.navigator.sendBeacon)
        return;
      const batch = queue.slice(0, 20);
      const payload = new Blob(
        [JSON.stringify({ key: options.key, events: batch })],
        { type: "text/plain" },
      );
      if (
        payload.size <= 60000 &&
        root.navigator.sendBeacon(endpoint.href, payload)
      )
        queue.splice(0, batch.length);
    }
    const click = (event) => {
      const element = event.target?.closest?.("[data-eventlens-event]");
      if (element) track(element.getAttribute("data-eventlens-event"));
    };
    if (consent) identity();
    const timer = root.setInterval(
      () => void flush(),
      options.flushInterval || 5000,
    );
    root.addEventListener?.("pagehide", unload);
    if (options.captureClicks) root.document?.addEventListener("click", click);
    const api = {
      track,
      flush,
      page: () => track("page_view", { path: root.location?.pathname || "/" }),
      identify: (id) => {
        if (typeof id !== "string" || !id || id.length > 200)
          throw new Error("Invalid user id");
        userId = id;
      },
      setConsent: (value) => {
        if (consent !== (value === true)) consentEpoch++;
        consent = value === true;
        if (consent) identity();
        else queue = [];
      },
      reset: () => {
        userId = null;
        try {
          root.localStorage.removeItem(scope + "user");
          root.sessionStorage.removeItem(scope + "session");
        } catch {}
        sessionId = uuid();
        lastActivity = 0;
        if (consent) identity();
      },
      destroy: () => {
        stopped = true;
        queue = [];
        root.clearInterval(timer);
        root.removeEventListener?.("pagehide", unload);
        root.document?.removeEventListener("click", click);
      },
    };
    if (options.autoPageview) api.page();
    return api;
  }
  root.EventLens = { init };
})(globalThis);
