import assert from "node:assert/strict";
import test from "node:test";

import { ICONS, ICON_ATTRIBUTIONS } from "../app/utils/icons.js";
import { FRAMEWORK_ICONS } from "../app/utils/icons-framework.js";
import { APP_ICONS } from "../app/utils/icons-app.js";

test("framework ships a non-empty FRAMEWORK_ICONS catalogue", () => {
  assert.ok(Object.keys(FRAMEWORK_ICONS).length >= 20);
  assert.ok(FRAMEWORK_ICONS["light-mode"]?.markup);
  assert.deepEqual(FRAMEWORK_ICONS.lines, { ref: "note" });
});

// Fork: the framework asserts APP_ICONS is empty; here it holds app icons.
test("APP_ICONS adds fork icons without shadowing framework ids", () => {
  for (const key of Object.keys(APP_ICONS)) {
    assert.equal(key in FRAMEWORK_ICONS, false, key);
    assert.equal(ICONS[key], APP_ICONS[key], key);
  }
  assert.ok(APP_ICONS.swap?.markup);
});

test("merged ICONS includes every framework id", () => {
  for (const key of Object.keys(FRAMEWORK_ICONS)) {
    assert.equal(ICONS[key], FRAMEWORK_ICONS[key], key);
  }
});

test("ICON_ATTRIBUTIONS is re-exported from icons.js", () => {
  assert.match(ICON_ATTRIBUTIONS.materialIcons, /Material Icons/);
  assert.match(ICON_ATTRIBUTIONS.materialSymbols, /Material Symbols/);
});
