/**
 * Persist tooling selection and input payloads in the framework app-storage
 * bag (`sma1:{storageId}:data`), so the footer shield can clear / disable it.
 */

import { APP_CONFIG } from "../config.js";
import {
  getAppStorage,
  initAppStorage,
  registerAppStorageKey,
  setAppStorage,
} from "../utils/app-storage.js";
import { isFormat, isFormatting, resolveFormatting } from "./selection.js";

/** @typedef {import("./selection.js").ToolSelection} ToolSelection */
/** @typedef {import("./convert.js").TableData} TableData */

/** Key inside the app-storage data bag. */
export const TOOLING_STORAGE_KEY = "tooling";
/** Pre-framework-storage localStorage key; migrated once, then removed. */
export const LEGACY_TOOLING_STORAGE_KEY = "pbi-embedder-tooling";
/**
 * Inputs can be large Base64 / JSON payloads, so lift the framework's 512 KB
 * default to roughly the browser localStorage quota.
 */
export const TOOLING_STORAGE_MAX_BYTES = 4 * 1024 * 1024;
const STORAGE_VERSION = 1;

/**
 * Reconfigure app storage with this app's size cap and register the tooling
 * key for the footer manage menu. Call once, after `initShell()`.
 *
 * @param {{ storageId?: string, storageVersion?: number }} [options]
 *   Defaults to `APP_CONFIG.storageId` / `APP_CONFIG.storageVersion`.
 * @returns {boolean} Whether storage is active
 */
export function initToolingStorage(options = {}) {
  let active = false;
  try {
    active = initAppStorage({
      storageId: options.storageId ?? APP_CONFIG.storageId,
      storageVersion: options.storageVersion ?? APP_CONFIG.storageVersion,
      maxBytes: TOOLING_STORAGE_MAX_BYTES,
    });
  } catch {
    // Storage present but throwing (privacy mode / denied) — run without it.
    return false;
  }
  if (active) {
    registerAppStorageKey(TOOLING_STORAGE_KEY, {
      label: "Tool selection and inputs",
    });
  }
  migrateLegacyTooling();
  return active;
}

/**
 * Move the pre-framework localStorage entry into the app-storage bag (unless
 * the bag already has one), then delete it. When storage is disabled the
 * legacy entry is dropped, matching "disable clears stored data".
 */
function migrateLegacyTooling() {
  try {
    const store = globalThis.localStorage;
    const raw = store?.getItem(LEGACY_TOOLING_STORAGE_KEY);
    if (raw === null || raw === undefined) return;
    store.removeItem(LEGACY_TOOLING_STORAGE_KEY);
    if (getAppStorage(TOOLING_STORAGE_KEY) !== undefined) return;
    const normalized = normalizePersisted(JSON.parse(raw));
    if (normalized) setAppStorage(TOOLING_STORAGE_KEY, normalized);
  } catch {
    // Unavailable storage or corrupt legacy JSON — nothing to migrate.
  }
}

/**
 * @typedef {{
 *   v: number,
 *   selection: Partial<ToolSelection>,
 *   inputs: {
 *     tabular?: TableData | null,
 *     json?: string,
 *     "m-json"?: string,
 *     base64?: string,
 *   },
 * }} PersistedTooling
 */

/**
 * @param {unknown} value
 * @returns {value is TableData}
 */
function isTableData(value) {
  if (!value || typeof value !== "object") return false;
  const table = /** @type {TableData} */ (value);
  return Array.isArray(table.columns) && Array.isArray(table.rows);
}

/**
 * @param {unknown} raw
 * @returns {PersistedTooling | null}
 */
function normalizePersisted(raw) {
  if (!raw || typeof raw !== "object") return null;
  const data = /** @type {Record<string, unknown>} */ (raw);
  if (data.v !== STORAGE_VERSION) return null;

  /** @type {Partial<ToolSelection>} */
  const selection = {};
  const sel =
    data.selection && typeof data.selection === "object"
      ? /** @type {Record<string, unknown>} */ (data.selection)
      : {};

  if (sel.family === "m" || sel.family === "dax") {
    selection.family = sel.family;
  }
  if (isFormat(sel.input)) selection.input = sel.input;
  if (isFormat(sel.output)) selection.output = sel.output;
  if (sel.quoteStyle === "single" || sel.quoteStyle === "escaped") {
    selection.quoteStyle = sel.quoteStyle;
  }
  if (isFormatting(sel.formatting) || typeof sel.compact === "boolean") {
    selection.formatting = resolveFormatting(
      /** @type {Partial<ToolSelection> & { compact?: boolean }} */ (sel)
    );
  }
  if (typeof sel.includeParsing === "boolean") {
    selection.includeParsing = sel.includeParsing;
  }
  if (typeof sel.fullDefinition === "boolean") {
    selection.fullDefinition = sel.fullDefinition;
  }
  if (typeof sel.convertQuotes === "boolean") {
    selection.convertQuotes = sel.convertQuotes;
  }
  if (typeof sel.gzip === "boolean") {
    selection.gzip = sel.gzip;
  }

  /** @type {PersistedTooling["inputs"]} */
  const inputs = {};
  const rawInputs =
    data.inputs && typeof data.inputs === "object"
      ? /** @type {Record<string, unknown>} */ (data.inputs)
      : {};

  if (isTableData(rawInputs.tabular)) {
    inputs.tabular = {
      columns: rawInputs.tabular.columns.map((column) => ({ ...column })),
      rows: rawInputs.tabular.rows.map((row) => ({
        ...row,
        cells: { ...(row.cells ?? {}) },
      })),
    };
  }
  if (typeof rawInputs.json === "string") inputs.json = rawInputs.json;
  if (typeof rawInputs["m-json"] === "string") {
    inputs["m-json"] = rawInputs["m-json"];
  }
  if (typeof rawInputs.base64 === "string") {
    inputs.base64 = rawInputs.base64;
  }

  return { v: STORAGE_VERSION, selection, inputs };
}

/**
 * @returns {PersistedTooling | null}
 */
export function loadPersistedTooling() {
  try {
    return normalizePersisted(getAppStorage(TOOLING_STORAGE_KEY));
  } catch {
    return null;
  }
}

/**
 * @param {{
 *   selection: ToolSelection,
 *   inputs: {
 *     tabular?: TableData | null,
 *     json?: string,
 *     "m-json"?: string,
 *     base64?: string,
 *   },
 * }} state
 */
export function savePersistedTooling(state) {
  try {
    /** @type {PersistedTooling} */
    const payload = {
      v: STORAGE_VERSION,
      selection: { ...state.selection },
      inputs: {
        tabular: state.inputs.tabular
          ? {
              columns: state.inputs.tabular.columns.map((column) => ({
                ...column,
              })),
              rows: state.inputs.tabular.rows.map((row) => ({
                ...row,
                cells: { ...(row.cells ?? {}) },
              })),
            }
          : null,
        json: String(state.inputs.json ?? ""),
        "m-json": String(state.inputs["m-json"] ?? ""),
        base64: String(state.inputs.base64 ?? ""),
      },
    };
    setAppStorage(TOOLING_STORAGE_KEY, payload);
  } catch {
    // Disabled, oversize, quota, or private mode — ignore.
  }
}
