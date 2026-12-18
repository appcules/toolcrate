// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// ToolCrate feedback core — DOM-free validation/payload logic shared by
// the app UI and Node tests. The in-app feedback form is the primary
// bug-report / feature-request channel: users never need a GitLab
// account, and the private repo stays private. The app POSTs to the
// Appcules feedback endpoint, which creates a private GitLab issue
// server-side. Local-first guardrails: user-initiated only, the exact
// payload is previewable before sending, no document content ever,
// diagnostics only when the user explicitly includes them, and an
// offline queue so a report is never lost.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory;
    module.exports.createFeedback = factory;
  } else {
    root.ToolCrateFeedbackFactory = factory;
    root.ToolCrateFeedback = factory({});
  }
})(typeof self !== "undefined" ? self : this, function createFeedback() {
  "use strict";

  var KINDS = ["bug", "feature", "question"];
  var MAX_TITLE = 160;
  var MAX_BODY = 8000;
  var MAX_DIAGNOSTICS = 4000;
  var MAX_QUEUE = 20;

  function FeedbackError(code, message) {
    var e = new Error(message);
    e.name = "FeedbackError";
    e.code = code;
    return e;
  }

  function clean(value, max) {
    return String(value == null ? "" : value).trim().slice(0, max);
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  // Build the exact payload that will be sent. Throws FeedbackError
  // with a user-readable message on invalid input. Only whitelisted
  // fields survive — anything else the caller passes is dropped, so
  // document content or stray state can never ride along.
  function buildPayload(input) {
    input = input || {};
    var kind = clean(input.kind, 20).toLowerCase();
    if (KINDS.indexOf(kind) === -1) {
      throw FeedbackError("bad-kind", "Choose bug report, feature request, or question.");
    }
    var title = clean(input.title, MAX_TITLE);
    if (title.length < 4) {
      throw FeedbackError("bad-title", "Give it a short title (at least 4 characters).");
    }
    var body = clean(input.body, MAX_BODY);
    if (body.length < 10) {
      throw FeedbackError("bad-body",
        kind === "bug"
          ? "Describe what happened and what you expected (at least 10 characters)."
          : "Add a little detail (at least 10 characters).");
    }
    var email = clean(input.email, 254);
    if (email && !validEmail(email)) {
      throw FeedbackError("bad-email", "That email address does not look valid.");
    }
    var payload = {
      product: clean(input.product, 40) || "toolcrate",
      kind: kind,
      title: title,
      body: body,
      email: email || null,
      appVersion: clean(input.appVersion, 40) || null,
      platform: clean(input.platform, 20) || null,
      toolId: clean(input.toolId, 60) || null,
      licenseTier: clean(input.licenseTier, 20) || null,
      // Hash of the random per-install id (same fingerprint family as
      // activation) — used server-side only for rate limiting.
      deviceHash: clean(input.deviceHash, 128) || null,
      // Only present when the user explicitly ticked "include
      // diagnostics" in the form.
      diagnostics: input.includeDiagnostics
        ? (clean(input.diagnostics, MAX_DIAGNOSTICS) || null) : null,
      submittedAt: clean(input.submittedAt, 40) || null,
    };
    return payload;
  }

  // Offline queue: plain JSON array in localStorage. enqueue returns
  // the new queue (capped, oldest dropped); dequeue removes by index
  // after a successful send.
  function parseQueue(raw) {
    try {
      var q = JSON.parse(raw || "[]");
      return Array.isArray(q) ? q.filter(function (p) {
        return p && typeof p === "object" && p.title && p.body;
      }) : [];
    } catch (e) { return []; }
  }
  function enqueue(queue, payload) {
    var q = (queue || []).concat([payload]);
    return q.slice(-MAX_QUEUE);
  }

  return {
    KINDS: KINDS,
    MAX_TITLE: MAX_TITLE,
    MAX_BODY: MAX_BODY,
    MAX_QUEUE: MAX_QUEUE,
    FeedbackError: FeedbackError,
    buildPayload: buildPayload,
    parseQueue: parseQueue,
    enqueue: enqueue,
  };
});
