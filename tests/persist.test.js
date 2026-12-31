import test from "node:test";
import assert from "node:assert/strict";
import {
  LEGACY_TOOLING_STORAGE_KEY,
  TOOLING_STORAGE_KEY,
  initToolingStorage,
  loadPersistedTooling,
  savePersistedTooling,
} from "../app/tools/persist.js";
import {
  getAppStorage,
  setAppStorageEnabled,
} from "../app/utils/app-storage.js";

const STORAGE_ID = "test";

/**
 * @returns {{
 *   store: Map<string, string>,
 *   install: () => void,
 *   restore: () => void,
 * }}
 */
function createMemoryLocalStorage() {
  /** @type {Map<string, string>} */
  const store = new Map();
  const previous = globalThis.localStorage;

  const localStorage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(String(key));
    },
    clear() {
      store.clear();
    },
  };

  return {
    store,
    install() {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: localStorage,
      });
    },
    restore() {
      if (previous === undefined) {
        // @ts-ignore — Node has no localStorage by default
        delete globalThis.localStorage;
      } else {
        Object.defineProperty(globalThis, "localStorage", {
          configurable: true,
          value: previous,
        });
      }
    },
  };
}

test("save and load round-trip selection and inputs", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  initToolingStorage({ storageId: STORAGE_ID });
  try {
    const selection = {
      family: /** @type {const} */ ("m"),
      input: /** @type {const} */ ("json"),
      output: /** @type {const} */ ("m-json"),
      quoteStyle: /** @type {const} */ ("single"),
      formatting: /** @type {const} */ ("compact"),
      includeParsing: true,
      convertQuotes: false,
      gzip: false,
    };
    const tabular = {
      columns: [{ id: "c1", label: "Name", type: /** @type {const} */ ("text") }],
      rows: [{ id: "r1", cells: { c1: "Widget" } }],
    };

    savePersistedTooling({
      selection,
      inputs: {
        tabular,
        json: '[{"Name":"Widget"}]',
        "m-json": `"[{'Name':'Widget'}]"`,
        base64: "W3siTmFtZSI6IldpZGdldCJ9XQ==",
      },
    });

    const loaded = loadPersistedTooling();
    assert.ok(loaded);
    assert.equal(loaded.v, 1);
    assert.deepEqual(loaded.selection, selection);
    assert.deepEqual(loaded.inputs.tabular, tabular);
    assert.equal(loaded.inputs.json, '[{"Name":"Widget"}]');
    assert.equal(loaded.inputs["m-json"], `"[{'Name':'Widget'}]"`);
    assert.equal(loaded.inputs.base64, "W3siTmFtZSI6IldpZGdldCJ9XQ==");
  } finally {
    memory.restore();
  }
});

test("load returns null when storage is empty", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  initToolingStorage({ storageId: STORAGE_ID });
  try {
    assert.equal(loadPersistedTooling(), null);
  } finally {
    memory.restore();
  }
});

test("load rejects wrong storage version", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  try {
    memory.store.set(
      LEGACY_TOOLING_STORAGE_KEY,
      JSON.stringify({ v: 999, selection: { family: "m" }, inputs: {} })
    );
    initToolingStorage({ storageId: STORAGE_ID });
    assert.equal(loadPersistedTooling(), null);
  } finally {
    memory.restore();
  }
});

test("load ignores bad tabular shape and unknown selection fields", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  try {
    memory.store.set(
      LEGACY_TOOLING_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        selection: {
          family: "nope",
          input: "json",
          output: "csv",
          quoteStyle: "weird",
          compact: "yes",
          formatting: "nope",
        },
        inputs: {
          tabular: { columns: "bad", rows: [] },
          json: 12,
          "m-json": true,
          base64: false,
        },
      })
    );
    initToolingStorage({ storageId: STORAGE_ID });
    const loaded = loadPersistedTooling();
    assert.ok(loaded);
    assert.deepEqual(loaded.selection, { input: "json" });
    assert.deepEqual(loaded.inputs, {});
  } finally {
    memory.restore();
  }
});

test("load accepts gzip and base64", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  try {
    memory.store.set(
      LEGACY_TOOLING_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        selection: {
          input: "base64",
          output: "tabular",
          gzip: false,
        },
        inputs: {
          base64: "W10=",
        },
      })
    );
    initToolingStorage({ storageId: STORAGE_ID });
    const loaded = loadPersistedTooling();
    assert.ok(loaded);
    assert.deepEqual(loaded.selection, {
      input: "base64",
      output: "tabular",
      gzip: false,
    });
    assert.equal(loaded.inputs.base64, "W10=");
  } finally {
    memory.restore();
  }
});

test("load migrates legacy compact boolean to formatting", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  try {
    memory.store.set(
      LEGACY_TOOLING_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        selection: {
          compact: true,
        },
        inputs: {},
      })
    );
    initToolingStorage({ storageId: STORAGE_ID });
    const loaded = loadPersistedTooling();
    assert.ok(loaded);
    assert.deepEqual(loaded.selection, { formatting: "compact" });
  } finally {
    memory.restore();
  }
});

test("load returns null when getItem throws", () => {
  const previous = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem() {
        throw new Error("denied");
      },
      setItem() {},
    },
  });
  initToolingStorage({ storageId: STORAGE_ID });
  try {
    assert.equal(loadPersistedTooling(), null);
  } finally {
    if (previous === undefined) {
      // @ts-ignore
      delete globalThis.localStorage;
    } else {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: previous,
      });
    }
  }
});

test("save swallows setItem failures", () => {
  const previous = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem() {
        return null;
      },
      setItem() {
        throw new Error("quota");
      },
    },
  });
  initToolingStorage({ storageId: STORAGE_ID });
  try {
    assert.doesNotThrow(() =>
      savePersistedTooling({
        selection: {
          family: "m",
          input: "tabular",
          output: "m-json",
          quoteStyle: "escaped",
          formatting: "format",
          includeParsing: false,
          convertQuotes: true,
          gzip: true,
        },
        inputs: {},
      })
    );
  } finally {
    if (previous === undefined) {
      // @ts-ignore
      delete globalThis.localStorage;
    } else {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: previous,
      });
    }
  }
});

const SELECTION = Object.freeze({
  family: /** @type {const} */ ("m"),
  input: /** @type {const} */ ("json"),
  output: /** @type {const} */ ("base64"),
  quoteStyle: /** @type {const} */ ("escaped"),
  formatting: /** @type {const} */ ("format"),
  includeParsing: true,
  convertQuotes: true,
  gzip: true,
});

test("legacy key migrates into the app-storage bag and is removed", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  try {
    memory.store.set(
      LEGACY_TOOLING_STORAGE_KEY,
      JSON.stringify({ v: 1, selection: { input: "json" }, inputs: { json: "[]" } })
    );
    initToolingStorage({ storageId: STORAGE_ID });
    assert.equal(memory.store.has(LEGACY_TOOLING_STORAGE_KEY), false);
    assert.ok(memory.store.has(`sma1:${STORAGE_ID}:data`));
    assert.equal(loadPersistedTooling()?.inputs.json, "[]");
  } finally {
    memory.restore();
  }
});

test("existing app-storage entry wins over legacy key", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  try {
    initToolingStorage({ storageId: STORAGE_ID });
    savePersistedTooling({ selection: { ...SELECTION }, inputs: { json: "new" } });
    memory.store.set(
      LEGACY_TOOLING_STORAGE_KEY,
      JSON.stringify({ v: 1, selection: {}, inputs: { json: "old" } })
    );
    initToolingStorage({ storageId: STORAGE_ID });
    assert.equal(memory.store.has(LEGACY_TOOLING_STORAGE_KEY), false);
    assert.equal(loadPersistedTooling()?.inputs.json, "new");
  } finally {
    memory.restore();
  }
});

test("disabled storage drops legacy key and does not persist", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  try {
    initToolingStorage({ storageId: STORAGE_ID });
    setAppStorageEnabled(false);
    memory.store.set(
      LEGACY_TOOLING_STORAGE_KEY,
      JSON.stringify({ v: 1, selection: {}, inputs: { json: "old" } })
    );
    initToolingStorage({ storageId: STORAGE_ID });
    assert.equal(memory.store.has(LEGACY_TOOLING_STORAGE_KEY), false);
    savePersistedTooling({ selection: { ...SELECTION }, inputs: { json: "x" } });
    assert.equal(loadPersistedTooling(), null);
  } finally {
    memory.restore();
  }
});

test("inputs above the framework 512 KB default still persist", () => {
  const memory = createMemoryLocalStorage();
  memory.install();
  try {
    initToolingStorage({ storageId: STORAGE_ID });
    const base64 = "A".repeat(1024 * 1024);
    savePersistedTooling({ selection: { ...SELECTION }, inputs: { base64 } });
    assert.equal(loadPersistedTooling()?.inputs.base64, base64);
    assert.ok(getAppStorage(TOOLING_STORAGE_KEY));
  } finally {
    memory.restore();
  }
});
