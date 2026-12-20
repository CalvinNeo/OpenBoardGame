"use strict";
// Behavior test for the room download path in static/room.js.
// Runs with plain Node (no browser, no server): node tests/room_download.node.cjs
//
// Regression: a full 15 s budget covered both the response headers and the whole
// body, so a multi-MB memories export timed out on a slow link.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "static", "room.js"), "utf8");
const requestTimeout = Number((source.match(/const ROOM_REQUEST_TIMEOUT = (\d+);/) || [])[1]);
const idleTimeout = Number((source.match(/const ROOM_DOWNLOAD_IDLE_TIMEOUT = (\d+);/) || [])[1]);
assert.ok(requestTimeout > 0, "ROOM_REQUEST_TIMEOUT must be defined");
assert.ok(idleTimeout > requestTimeout, "download idle budget must exceed the request timeout");

const start = source.indexOf("async function readDownloadBlob");
const end = source.indexOf("function parseDownloadFilename");
assert.ok(start >= 0 && end > start, "download helpers must exist in room.js");
const snippet =
  `const ROOM_REQUEST_TIMEOUT = ${requestTimeout};\n` +
  `const ROOM_DOWNLOAD_IDLE_TIMEOUT = ${idleTimeout};\n` +
  source.slice(start, end);

function createClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    setTimeout(fn, delay) {
      const id = nextId++;
      timers.set(id, { fn, at: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        let dueId = null;
        let due = null;
        for (const [id, timer] of timers) {
          if (timer.at <= target && (!due || timer.at < due.at)) {
            dueId = id;
            due = timer;
          }
        }
        if (!due) break;
        timers.delete(dueId);
        now = due.at;
        due.fn();
      }
      now = target;
    },
    armedDelays() {
      return [...timers.values()].map((timer) => timer.at - now);
    },
  };
}

function abortError() {
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

function createDownload(chunks) {
  const clock = createClock();
  const statusEl = { textContent: "" };
  const feedback = [];
  const clicked = [];
  let capturedBlob = null;
  let pendingRead = null;
  let index = 0;

  const headers = {
    "content-disposition": "attachment; filename=cyber_pictures-20261220-223000-probe.html",
    "content-type": "text/html; charset=utf-8",
  };
  const response = {
    ok: true,
    redirected: false,
    headers: { get: (name) => headers[String(name).toLowerCase()] || null },
    body: {
      getReader() {
        return {
          read() {
            return new Promise((resolve, reject) => {
              pendingRead = { resolve, reject };
            });
          },
        };
      },
    },
  };

  // The download creates its own AbortController; the fake response must observe that
  // signal so a stalled body rejects the pending read.
  function watchSignal(signal) {
    signal.addEventListener("abort", () => {
      if (pendingRead) {
        const waiter = pendingRead;
        pendingRead = null;
        waiter.reject(abortError());
      }
    });
  }

  const sandbox = {
    AbortController,
    Blob,
    URL: {
      createObjectURL(blob) {
        capturedBlob = blob;
        return "blob:stub";
      },
      revokeObjectURL() {},
    },
    async fetch(_url, options) {
      watchSignal(options.signal);
      return response;
    },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    document: {
      getElementById: () => statusEl,
      createElement: () => ({
        click() {
          clicked.push(true);
        },
        remove() {},
      }),
      body: { appendChild() {} },
    },
    parseDownloadFilename: () => "cyber_pictures-20261220-223000-probe.html",
    setRoomFeedback(message, isError) {
      feedback.push({ message, isError: Boolean(isError) });
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(snippet, sandbox);

  const promise = sandbox.downloadRoomFile("/api/room/memories?room_id=probe", "text/html");

  function push() {
    const waiter = pendingRead;
    assert.ok(waiter, "download must be waiting for a body chunk");
    pendingRead = null;
    if (index < chunks.length) {
      waiter.resolve({ done: false, value: chunks[index++] });
    } else {
      waiter.resolve({ done: true, value: undefined });
    }
  }

  return {
    promise,
    clock,
    statusEl,
    feedback,
    clicked,
    push,
    get blob() {
      return capturedBlob;
    },
  };
}

async function flush() {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

async function testSlowButProgressingDownloadCompletes() {
  const chunk = new Uint8Array(512 * 1024);
  const download = createDownload([chunk, chunk, chunk]);
  await flush();

  // Headers arrived: the body now runs on the download budget, not the 15 s one.
  assert.deepEqual(download.clock.armedDelays(), [idleTimeout]);

  // A gap longer than the old total timeout must not abort the download.
  download.clock.advance(requestTimeout + 5000);
  download.push();
  await flush();
  assert.deepEqual(download.clock.armedDelays(), [idleTimeout]);
  assert.equal(download.statusEl.textContent, "Downloading... 0.5 MB");

  download.clock.advance(requestTimeout + 5000);
  download.push();
  await flush();
  // Third chunk, then end of stream.
  download.push();
  await flush();
  download.push();
  await download.promise;

  assert.ok(download.blob, "a blob must be handed to the browser");
  assert.equal(download.blob.size, chunk.byteLength * 3);
  assert.equal(download.clicked.length, 1);
  assert.equal(download.statusEl.textContent, "Download ready.");
  assert.deepEqual(download.feedback.at(-1), { message: "Download ready.", isError: false });
}

async function testStalledDownloadStillTimesOut() {
  const download = createDownload([new Uint8Array(1024)]);
  await flush();
  download.push();
  await flush();

  download.clock.advance(idleTimeout + 1);
  await download.promise;

  assert.equal(download.statusEl.textContent, "Download timed out. Please try again.");
  assert.deepEqual(download.feedback.at(-1), { message: "Download timed out. Please try again.", isError: true });
  assert.equal(download.clicked.length, 0);
}

async function testHeadersKeepTheNormalRequestTimeout() {
  const download = createDownload([]);
  assert.deepEqual(download.clock.armedDelays(), [requestTimeout]);
  await flush();
  assert.deepEqual(download.clock.armedDelays(), [idleTimeout]);
  download.push();
  await download.promise;
}

(async () => {
  const keepAlive = setInterval(() => {}, 1000);
  const watchdog = setTimeout(() => {
    console.error("watchdog: download tests did not finish");
    process.exit(2);
  }, 15000);
  try {
    await testSlowButProgressingDownloadCompletes();
    console.log("slow download: ok");
    await testStalledDownloadStillTimesOut();
    console.log("stalled download: ok");
    await testHeadersKeepTheNormalRequestTimeout();
    console.log("headers timeout: ok");
    console.log("room download tests passed");
  } finally {
    clearInterval(keepAlive);
    clearTimeout(watchdog);
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
