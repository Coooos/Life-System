# Theme Switching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add persistent light/dark theme selection to the full life-system application, including the embedded wealth dashboard.

**Architecture:** Store the canonical theme in the main app's settings with `light` as the compatibility default. Apply it through `data-theme` attributes and semantic CSS variables; mirror the value through a shared localStorage key and iframe messaging so the independent wealth page stays synchronized.

**Tech Stack:** Vue 3 Options API, vanilla JavaScript, CSS custom properties, localStorage/SQLite-backed Store, existing Node test runner.

---

### Task 1: Extend settings normalization and theme application helpers

**Files:**
- Modify: `js/store.js`
- Modify: `js/app.js`
- Test: `tests/store.test.js`

- [ ] **Step 1: Add a store regression test for the default and invalid theme values**

Use the existing Store test setup to assert that settings loaded without `theme` resolve to `light`, and an invalid value also resolves to `light`.

- [ ] **Step 2: Run the focused store test and verify the new assertions fail**

Run: `node tests/store.test.js`
Expected: the new theme assertions fail because `mergeSettings` does not yet normalize `theme`.

- [ ] **Step 3: Add `theme: "light"` to defaults and normalize it in `mergeSettings`**

Keep the existing settings merge behavior and add:

```js
theme: s.theme === "dark" ? "dark" : "light"
```

- [ ] **Step 4: Add main-app theme methods**

In `js/app.js`, add a shared localStorage key constant and methods that:

```js
applyTheme(theme) { /* normalize, set documentElement.dataset.theme, notify iframe */ }
setTheme(theme) { this.settings.theme = theme === "dark" ? "dark" : "light"; this.applyTheme(this.settings.theme); this.saveSettings(); }
```

The method must update the document immediately and safely ignore unavailable localStorage or iframe access.

- [ ] **Step 5: Apply the stored theme during startup and listen for iframe load**

Call `applyTheme(this.settings.theme)` in `mounted`, and add the iframe load hook in the wealth template so the current theme is sent after the document is ready.

- [ ] **Step 6: Run the focused store test again**

Run: `node tests/store.test.js`
Expected: PASS with all existing and new assertions passing.

### Task 2: Add theme controls to the settings modal

**Files:**
- Modify: `js/app-templates.js`
- Modify: `css/style.css`
- Test: `tests/template.test.js`

- [ ] **Step 1: Add a template assertion for both theme options**

Extend the existing template test to check that the settings template contains the labels “浅色” and “深色” and calls `setTheme`.

- [ ] **Step 2: Run the focused template test and verify it fails**

Run: `node tests/template.test.js`
Expected: the new assertion fails because the theme control does not exist.

- [ ] **Step 3: Add the “外观主题” setting block**

Add two buttons in the settings modal with selected state based on `settings.theme` and click handlers calling `setTheme('light')` and `setTheme('dark')`. Keep text labels and keyboard-accessible buttons.

- [ ] **Step 4: Add light/dark selected-state styles**

Add `.theme-choice` styles and make the selected state rely on border/background plus text, not color alone.

- [ ] **Step 5: Run the focused template test again**

Run: `node tests/template.test.js`
Expected: PASS.

### Task 3: Add the main application dark theme tokens

**Files:**
- Modify: `css/style.css`

- [ ] **Step 1: Add a `[data-theme="dark"]` variable block**

Define dark values for `--bg-0`, `--bg-1`, `--card`, `--line`, `--line-strong`, `--text`, `--muted`, accent-soft colors, sidebar colors, and both shadow variables.

- [ ] **Step 2: Replace high-impact hard-coded light surfaces with semantic variables**

Update the existing page navigation, buttons, inputs, modal, overlay, badges, empty states, save state, and common card surfaces that currently force white or pale backgrounds. Preserve semantic status colors while providing dark-compatible soft backgrounds.

- [ ] **Step 3: Run the complete existing test suite**

Run: `node tests/run-all.js`
Expected: exit code 0 with all tests passing.

### Task 4: Synchronize and style the wealth dashboard

**Files:**
- Modify: `wealth/js/app.js`
- Modify: `wealth/css/style.css`
- Test: `tests/template.test.js`

- [ ] **Step 1: Add a wealth theme initialization/listener**

Read the shared theme key during app initialization, set `document.documentElement.dataset.theme`, listen for `storage` events, and listen for same-origin `postMessage` messages containing `{ type: 'life-system-theme', theme }`.

- [ ] **Step 2: Add wealth dark variables and surface overrides**

Add a `[data-theme="dark"]` block covering the page background, cards, borders, text, tabs, tables, inputs, buttons, badges, alerts, and environment controls. Keep red/green investment semantics distinct and readable.

- [ ] **Step 3: Add a template/source assertion for the synchronization hook**

Extend the relevant test to assert that the wealth app contains the shared theme key/message type, preventing accidental removal of the bridge.

- [ ] **Step 4: Run the complete test suite**

Run: `node tests/run-all.js`
Expected: exit code 0 with all tests passing.

### Task 5: Verify behavior and commit

**Files:**
- Modify: any files required by verification findings only.

- [ ] **Step 1: Run syntax checks for every changed JavaScript file**

Run: `node --check js/store.js; node --check js/app.js; node --check js/app-templates.js; node --check wealth/js/app.js`
Expected: all commands exit 0.

- [ ] **Step 2: Run the full test suite one final time**

Run: `node tests/run-all.js`
Expected: exit code 0 and no failed tests.

- [ ] **Step 3: Review the diff and verify scope**

Run: `git diff --check; git status --short; git diff --stat`
Confirm only the theme implementation, tests, and plan/spec documents are included; do not stage unrelated pre-existing modifications.

- [ ] **Step 4: Commit the implementation**

```bash
git add js/store.js js/app.js js/app-templates.js css/style.css wealth/js/app.js wealth/css/style.css tests/store.test.js tests/template.test.js docs/superpowers/plans/2026-10-25-theme-switching.md
git commit -m "feat: add light and dark theme switching"
```
