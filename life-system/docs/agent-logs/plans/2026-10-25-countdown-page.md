# Standalone Countdown Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Move birthday/anniversary countdown management into a first-class “倒数日” page while keeping existing data and notification behavior intact.

**Architecture:** Keep `AnniMixin` as the single source of countdown state and actions. Add a `countdown` page template and navigation entry, replace the large “今天” card with a small summary link, and add focused CSS only where the new page needs hierarchy.

**Tech Stack:** Vue 3 Options API, existing template-string composition, vanilla CSS, Node test scripts.

---

### Task 1: Add countdown navigation and page template

**Files:**
- Modify: `js/app.js` (`navGroups`, template composition near `TPL.full`)
- Modify: `js/app-templates.js` (`T.today`, new `T.countdown`)

- [ ] **Step 1: Register the page in navigation**

Add `{ key: "countdown", name: "倒数日", icon: "⏳" }` as the second item in the “今天” navigation group, after `today`.

- [ ] **Step 2: Add the standalone page template**

Create `T.countdown` containing:

```html
<section v-if="page==='countdown'" class="countdown-page">
  <div class="page-head countdown-head">
    <div><span class="page-kicker">重要的日子</span><h1>倒数日</h1><p>记住那些值得期待、值得庆祝的日子。</p></div>
    <div class="countdown-head-actions">
      <button v-if="!notifOn" class="btn btn-sm" @click="enableNotif">🔔 开启桌面提醒</button>
      <span v-else class="tag anni-on">🔔 已开启提醒</span>
      <button class="btn btn-primary" @click="openAddAnni">＋ 添加倒数日</button>
    </div>
  </div>
  <div class="countdown-hero card" v-if="anniNext">
    <div class="countdown-hero-icon">{{ anniNext.meta.ico }}</div>
    <div class="countdown-hero-copy"><span>下一个重要日子</span><h2>{{ anniNext.name }}</h2><p>{{ anniNext.dateLabel }} · {{ anniNext.occDate }}<template v-if="anniNext.note"> · {{ anniNext.note }}</template></p></div>
    <strong>{{ anniNext.days === 0 ? '今天' : '还有 ' + anniNext.days + ' 天' }}</strong>
  </div>
  <div v-else class="countdown-empty card"><div class="countdown-empty-icon">🗓️</div><h2>还没有倒数日</h2><p>添加生日、纪念日或任何值得记住的日子。</p><button class="btn btn-primary" @click="openAddAnni">＋ 添加第一个倒数日</button></div>
  <!-- reuse the existing form and management markup, moved from T.today -->
</section>
```

Move the existing `anni-form` and `anni-all` blocks into this page below the hero, retaining all bindings and event handlers. Add a recent list using the existing `anniUpcoming` rows.

- [ ] **Step 3: Replace the today-page card with a compact summary**

In `T.today`, remove the existing `anni-card` block and insert:

```html
<div class="today-countdown-summary card" @click="goPage('countdown')" role="link" tabindex="0" @keyup.enter="goPage('countdown')">
  <div><span class="t-ico t-rose">⏳</span><b>倒数日</b><span v-if="anniNext" class="muted"> · {{ anniNext.name }}还有 {{ anniNext.days }} 天</span><span v-else class="muted"> · 添加一个值得记住的日子</span></div>
  <span class="today-summary-link">查看全部 →</span>
</div>
```

- [ ] **Step 4: Include the new template in the full template**

In the `TPL.full` composition, place `${T.countdown}` after `${T.today}` and before the next page section so Vue can render `page === 'countdown'`.

- [ ] **Step 5: Commit the template change**

```powershell
git add js/app.js js/app-templates.js
git commit -m "feat: add standalone countdown page"
```

### Task 2: Style the page and summary responsively

**Files:**
- Modify: `css/style.css` near existing anniversary styles

- [ ] **Step 1: Add page-level layout rules**

Add styles for `.countdown-page`, `.countdown-head`, `.countdown-head-actions`, `.countdown-hero`, `.countdown-hero-icon`, `.countdown-hero-copy`, `.countdown-empty`, and `.today-countdown-summary` using existing variables, borders, shadows, and button styles. Keep the hero left-aligned with the day count as the visual anchor.

- [ ] **Step 2: Add mobile rules**

Inside the existing mobile media query, stack `.countdown-head` and `.countdown-head-actions`, allow the hero count to wrap, and make `.today-countdown-summary` full width.

- [ ] **Step 3: Commit styles**

```powershell
git add css/style.css
git commit -m "style: define countdown page hierarchy"
```

### Task 3: Verify behavior and regressions

**Files:**
- Test: `tests/anniversary.test.js`, `tests/run-all.js`
- Verify: `index.html`, `js/app.js`, `js/app-templates.js`

- [ ] **Step 1: Run countdown pure-function tests**

```powershell
node tests/anniversary.test.js
```

Expected: all existing anniversary assertions pass.

- [ ] **Step 2: Run the full test suite**

```powershell
node tests/run-all.js
```

Expected: exit code 0 and no failed test groups.

- [ ] **Step 3: Validate template references**

```powershell
rg -n "countdown|anni-card|today-countdown-summary|TPL\.full" js/app.js js/app-templates.js css/style.css
```

Expected: navigation and `T.countdown` exist, the old `anni-card` is absent from `T.today`, and no countdown binding references an undefined method/property.

- [ ] **Step 4: Commit any verification-only fixes**

```powershell
git status --short
git log -3 --oneline
```

Working tree should be clean after the feature commits.
