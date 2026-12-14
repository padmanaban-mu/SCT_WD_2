# CHRONOVA — Precision Time Instrument

**CHRONOVA** is a precision stopwatch web application built with vanilla HTML5, CSS3, and JavaScript. Designed around a dark precision-instrument aesthetic, it provides drift-free monotonic timing, centisecond (`HH:MM:SS.CS`) resolution, split-lap telemetry, and responsive accessibility across desktop, tablet, and mobile viewports.

Created as **Task 02** for the SkillCraft Technology Web Development Internship.

---

## Live Demo

[Visit CHRONOVA](https://sct-wd-2.padmanabanm002.workers.dev)

---

## Features

- **Drift-Free Precision Timing**: Computes elapsed duration directly from `performance.now()` rather than counting `setInterval` ticks, preserving accuracy across tab throttling and frame delays.
- **Complete State Machine**: Deterministic `READY`, `RUNNING`, and `PAUSED` states with explicit `START`, `PAUSE`, `RESUME`, `LAP`, and `RESET` controls and clear enabled/disabled states.
- **Live Split & Telemetry Readouts**: Displays total elapsed time (`HH:MM:SS.CS`), live current lap split, session status, total recorded laps, and fastest lap benchmark.
- **Lap History & Benchmarking**: Records newest laps at the top with individual lap duration, cumulative total time, and automatic `FASTEST` / `SLOWEST` lap highlighting (evaluated when two or more distinct lap times exist).
- **Safe Lap Clearing**: Native modal `<dialog>` confirmation before clearing lap history, leaving an active or paused timer uninterrupted.
- **Header Wall Clock & Specs Modal**: Live local date and 24-hour clock in the header alongside an instrument specifications and keyboard-shortcuts modal.
- **Keyboard & Assistive Support**:
  - `Space` — Start, pause, or resume (when focus is not on a button/interactive element)
  - `L` — Record lap while running
  - `R` — Reset stopwatch and lap history
  - `?` — Open instrument specifications modal
  - Polite `aria-live` announcements for discrete state transitions, visible `:focus-visible` indicators, `prefers-reduced-motion` support, and Windows Forced Colors compatibility.
- **Responsive Layout**: Adapts cleanly from desktop (`1280px+`) to tablet (`768px`) and mobile (`375px`) with container-query stacked lap cards and zero horizontal overflow.

---

## Technologies Used

- **HTML5**: Semantic landmarks, native `<dialog>` modals, Invoker Commands (`command` / `commandfor`), and tabular data semantics.
- **CSS3**: Cascade layers (`@layer`), custom design tokens, `clamp()` fluid typography, `tabular-nums`, container queries (`@container`), `dvh` viewport units, `prefers-reduced-motion`, and `forced-colors` support.
- **Vanilla JavaScript (ES2023+)**: Encapsulated IIFE module, `performance.now()` monotonic timing, `requestAnimationFrame` render loop with single-loop guard, `Intl.DateTimeFormat`, and atomic DOM updates via `Element.prototype.replaceChildren()`.
- **Typography**: Google Fonts (`Space Grotesk` for interface & headings, `JetBrains Mono` for digits & telemetry).

---

## Project Structure

```text
Task 02 — CHRONOVA/
├── index.html   # Semantic document structure and native modal dialogs
├── style.css    # Precision-instrument dark theme, responsive layout, and tokens
├── script.js    # Monotonic timing engine, state guards, lap analysis, and events
└── README.md    # Project documentation
```

---

## Instructions to Run Locally

Because CHRONOVA uses zero build steps, frameworks, or backend dependencies, you can run it directly in any modern browser:

### Option 1: Open directly
Open `index.html` directly in your browser (double-click the file or drag it into Chrome, Edge, Firefox, or Safari).

### Option 2: Serve via a local HTTP server (recommended)
From the project root directory, start any static file server:

```bash
# Using Python
python -m http.server 8080

# Or using Node.js
npx serve .
```

Then open `http://localhost:8080` in your browser.

---

## Key Implementation Details

1. **Monotonic Elapsed Time Calculation**:
   Instead of incrementing counters inside `setInterval`, the active segment records `startTimestamp = performance.now()`. On each `requestAnimationFrame` tick (and on `visibilitychange`), elapsed time is computed as `accumulatedMs + (performance.now() - startTimestamp)`. On pause, the exact segment delta is folded into `accumulatedMs`.
2. **Single-Loop & Rapid-Click Guards**:
   Every control handler validates `state.status` before mutating state, preventing duplicate `requestAnimationFrame` loops or invalid transitions under rapid clicks or keyboard holds.
3. **Consistent Centisecond Lap Comparison**:
   Lap durations are truncated consistently to centiseconds (`Math.floor(ms / 10)`). Fastest and slowest benchmarks compare centisecond-quantized values so two laps displaying the same `HH:MM:SS.CS` duration are never inconsistently labeled.
4. **Progressive Enhancement for Native Dialogs**:
   Uses native `<dialog>` with `closedby="any"` and `command="show-modal"` / `commandfor`, paired with lightweight feature-detected fallbacks (`'commandForElement' in HTMLButtonElement.prototype` and `'closedBy' in HTMLDialogElement.prototype`) for older browser engines.
5. **Accessible Focus & Live Announcements**:
   The high-frequency `00:00:00.00` readout is excluded from live-region polling to avoid screen-reader spam; discrete transitions announce via a centralized polite live region, and keyboard focus automatically transfers to the next logical control whenever an activated button becomes disabled.
