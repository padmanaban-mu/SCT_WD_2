(() => {
  'use strict';

  /** @typedef {'ready' | 'running' | 'paused'} StopwatchStatus */

  const STATE = Object.freeze({
    READY: 'ready',
    RUNNING: 'running',
    PAUSED: 'paused',
  });

  const STATUS_LABELS = Object.freeze({
    [STATE.READY]: 'READY',
    [STATE.RUNNING]: 'RUNNING',
    [STATE.PAUSED]: 'PAUSED',
  });

  const DEFAULT_TITLE = 'CHRONOVA — Precision Time Instrument';

  /** Internal stopwatch state (no global leakage). */
  const state = {
    /** @type {StopwatchStatus} */
    status: STATE.READY,
    accumulatedMs: 0,
    /** @type {number | null} */
    startTimestamp: null,
    lastLapTotalMs: 0,
    /** @type {Array<{ lapNumber: number, lapMs: number, totalMs: number, lapCs: number }>} */
    laps: [],
    /** @type {number | null} */
    rafId: null,
    /** @type {number | null} */
    clockTimerId: null,
    lastRenderedDigits: {
      hours: '',
      minutes: '',
      seconds: '',
      centiseconds: '',
      split: '',
      titleSecond: -1,
    },
  };

  /** Cached DOM references. */
  const dom = {
    localDate: document.getElementById('local-date'),
    localTime: document.getElementById('local-time'),
    instrumentPanel: document.getElementById('instrument-panel'),
    statusBadge: document.getElementById('status-badge'),
    statusText: document.getElementById('status-text'),
    splitTime: document.getElementById('split-time'),
    digitsHours: document.getElementById('digits-hours'),
    digitsMinutes: document.getElementById('digits-minutes'),
    digitsSeconds: document.getElementById('digits-seconds'),
    digitsCentiseconds: document.getElementById('digits-centiseconds'),
    telemetryStatus: document.getElementById('telemetry-status'),
    telemetryLaps: document.getElementById('telemetry-laps'),
    telemetryFastest: document.getElementById('telemetry-fastest'),
    btnStart: document.getElementById('btn-start'),
    btnPause: document.getElementById('btn-pause'),
    btnResume: document.getElementById('btn-resume'),
    btnLap: document.getElementById('btn-lap'),
    btnReset: document.getElementById('btn-reset'),
    btnClearLaps: document.getElementById('btn-clear-laps'),
    btnInfo: document.getElementById('btn-info'),
    lapCountBadge: document.getElementById('lap-count-badge'),
    lapEmptyState: document.getElementById('lap-empty-state'),
    lapTableWrapper: document.getElementById('lap-table-wrapper'),
    lapTableBody: document.getElementById('lap-table-body'),
    dialogLapCount: document.getElementById('dialog-lap-count'),
    clearLapsDialog: document.getElementById('clear-laps-dialog'),
    instrumentDialog: document.getElementById('instrument-dialog'),
    srAnnouncer: document.getElementById('sr-announcer'),
  };

  const dateFormatter = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const timeFormatter = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  /**
   * Computes exact elapsed milliseconds using the monotonic performance clock.
   * Never relies on counting interval ticks.
   * @param {number} [now]
   * @returns {number}
   */
  function getElapsedMs(now = performance.now()) {
    if (state.status === STATE.RUNNING && state.startTimestamp !== null) {
      return state.accumulatedMs + Math.max(0, now - state.startTimestamp);
    }
    return state.accumulatedMs;
  }

  /**
   * Formats milliseconds into HH:MM:SS.CS (centiseconds, truncated cleanly).
   * @param {number} ms
   */
  function formatDuration(ms) {
    const safeMs = Math.max(0, ms);
    const totalCs = Math.floor(safeMs / 10);
    const centiseconds = totalCs % 100;
    const totalSeconds = Math.floor(totalCs / 100);
    const seconds = totalSeconds % 60;
    const totalMinutes = Math.floor(totalSeconds / 60);
    const minutes = totalMinutes % 60;
    const hours = Math.floor(totalMinutes / 60);

    const hh = String(hours).padStart(2, '0');
    const mm = String(minutes).padStart(2, '0');
    const ss = String(seconds).padStart(2, '0');
    const cs = String(centiseconds).padStart(2, '0');

    return {
      hours: hh,
      minutes: mm,
      seconds: ss,
      centiseconds: cs,
      totalSeconds,
      formatted: `${hh}:${mm}:${ss}.${cs}`,
      shortFormatted: `${hh}:${mm}:${ss}`,
    };
  }

  /**
   * Announces discrete state changes to assistive technologies without spamming.
   * @param {string} message
   */
  function announce(message) {
    if (!dom.srAnnouncer) return;
    dom.srAnnouncer.textContent = '';
    window.requestAnimationFrame(() => {
      dom.srAnnouncer.textContent = message;
    });
  }

  /** Updates the header wall-clock date and local time. */
  function updateLocalClock() {
    const now = new Date();
    if (dom.localDate) {
      dom.localDate.textContent = dateFormatter.format(now).toUpperCase().replaceAll(',', '');
      dom.localDate.dateTime = now.toISOString().slice(0, 10);
    }
    if (dom.localTime) {
      const formattedTime = timeFormatter.format(now);
      dom.localTime.textContent = formattedTime;
      dom.localTime.dateTime = formattedTime;
    }
  }

  /** Starts the local header clock aligned cleanly to second boundaries. */
  function startLocalClock() {
    updateLocalClock();
    const delayToNextSecond = 1000 - (Date.now() % 1000);
    window.setTimeout(() => {
      updateLocalClock();
      state.clockTimerId = window.setInterval(updateLocalClock, 1000);
    }, delayToNextSecond);
  }

  /**
   * Renders the main stopwatch digits, current split readout, and browser tab title.
   * Only writes to DOM nodes whose text actually changed.
   * @param {number} [now]
   */
  function renderTimerReadout(now = performance.now()) {
    const elapsedMs = getElapsedMs(now);
    const splitMs = Math.max(0, elapsedMs - state.lastLapTotalMs);
    const elapsed = formatDuration(elapsedMs);
    const split = formatDuration(splitMs);
    const cache = state.lastRenderedDigits;

    if (cache.hours !== elapsed.hours) {
      dom.digitsHours.textContent = elapsed.hours;
      cache.hours = elapsed.hours;
    }
    if (cache.minutes !== elapsed.minutes) {
      dom.digitsMinutes.textContent = elapsed.minutes;
      cache.minutes = elapsed.minutes;
    }
    if (cache.seconds !== elapsed.seconds) {
      dom.digitsSeconds.textContent = elapsed.seconds;
      cache.seconds = elapsed.seconds;
    }
    if (cache.centiseconds !== elapsed.centiseconds) {
      dom.digitsCentiseconds.textContent = elapsed.centiseconds;
      cache.centiseconds = elapsed.centiseconds;
    }
    if (cache.split !== split.formatted) {
      dom.splitTime.textContent = split.formatted;
      cache.split = split.formatted;
    }

    if (state.status === STATE.READY) {
      if (cache.titleSecond !== -1) {
        document.title = DEFAULT_TITLE;
        cache.titleSecond = -1;
      }
    } else if (cache.titleSecond !== elapsed.totalSeconds || state.status === STATE.PAUSED) {
      cache.titleSecond = elapsed.totalSeconds;
      const prefix = state.status === STATE.PAUSED ? 'PAUSED ' : '';
      document.title = `${prefix}${elapsed.shortFormatted} · CHRONOVA`;
    }
  }

  /** Synchronizes status badges, telemetry labels, and control button disabled states. */
  function syncControlsAndStatus() {
    const statusLabel = STATUS_LABELS[state.status];
    const hasElapsedOrLaps = state.accumulatedMs > 0 || state.laps.length > 0;

    dom.instrumentPanel.dataset.state = state.status;
    dom.statusBadge.dataset.state = state.status;
    dom.statusText.textContent = statusLabel;
    dom.telemetryStatus.textContent = statusLabel;

    dom.btnStart.disabled = state.status !== STATE.READY;
    dom.btnPause.disabled = state.status !== STATE.RUNNING;
    dom.btnResume.disabled = state.status !== STATE.PAUSED;
    dom.btnLap.disabled = state.status !== STATE.RUNNING;
    dom.btnReset.disabled = state.status === STATE.READY && !hasElapsedOrLaps;
    dom.btnClearLaps.disabled = state.laps.length === 0;
  }

  /**
   * Computes fastest and slowest lap centisecond bounds across recorded laps.
   * Uses centisecond precision so visually identical lap times are never marked oppositely.
   */
  function getLapExtremes() {
    if (state.laps.length === 0) {
      return { minCs: null, maxCs: null, fastestMs: null };
    }

    let minCs = Infinity;
    let maxCs = -Infinity;
    let fastestMs = Infinity;

    for (const lap of state.laps) {
      if (lap.lapCs < minCs) minCs = lap.lapCs;
      if (lap.lapCs > maxCs) maxCs = lap.lapCs;
      if (lap.lapMs < fastestMs) fastestMs = lap.lapMs;
    }

    return {
      minCs,
      maxCs,
      fastestMs,
    };
  }

  /** Renders lap telemetry, empty state, and newest-first lap table rows atomically. */
  function renderLapHistory() {
    const lapCount = state.laps.length;
    const { minCs, maxCs, fastestMs } = getLapExtremes();
    const canCompareExtremes = lapCount >= 2 && minCs !== null && maxCs !== null && minCs !== maxCs;

    dom.telemetryLaps.textContent = String(lapCount).padStart(2, '0');
    dom.lapCountBadge.textContent = `${lapCount} ${lapCount === 1 ? 'LAP' : 'LAPS'}`;
    dom.dialogLapCount.textContent = String(lapCount);
    dom.telemetryFastest.textContent = fastestMs !== null ? formatDuration(fastestMs).formatted : '--:--:--.--';

    if (lapCount === 0) {
      dom.lapEmptyState.hidden = false;
      dom.lapTableWrapper.hidden = true;
      dom.lapTableBody.replaceChildren();
      return;
    }

    dom.lapEmptyState.hidden = true;
    dom.lapTableWrapper.hidden = false;

    const orderedLaps = state.laps.toReversed();
    const rows = orderedLaps.map((lap) => {
      const tr = document.createElement('tr');
      const isFastest = canCompareExtremes && lap.lapCs === minCs;
      const isSlowest = canCompareExtremes && lap.lapCs === maxCs;

      if (isFastest) tr.classList.add('is-fastest');
      if (isSlowest) tr.classList.add('is-slowest');

      const thLap = document.createElement('th');
      thLap.scope = 'row';
      thLap.textContent = `#${String(lap.lapNumber).padStart(2, '0')}`;

      const tdLapTime = document.createElement('td');
      tdLapTime.textContent = formatDuration(lap.lapMs).formatted;

      const tdTotalTime = document.createElement('td');
      tdTotalTime.className = 'cell-total';
      tdTotalTime.textContent = formatDuration(lap.totalMs).formatted;

      const tdBenchmark = document.createElement('td');
      if (isFastest || isSlowest) {
        const badge = document.createElement('span');
        badge.className = `benchmark-pill ${isFastest ? 'benchmark-pill--fastest' : 'benchmark-pill--slowest'}`;
        badge.textContent = isFastest ? 'FASTEST' : 'SLOWEST';
        tdBenchmark.append(badge);
      } else {
        const dash = document.createElement('span');
        dash.className = 'benchmark-none';
        dash.setAttribute('aria-label', 'Standard lap');
        dash.textContent = '—';
        tdBenchmark.append(dash);
      }

      tr.append(thLap, tdLapTime, tdTotalTime, tdBenchmark);
      return tr;
    });

    dom.lapTableBody.replaceChildren(...rows);
  }

  /** Animation frame tick callback; strictly guarded against duplicate loops. */
  function onAnimationFrame() {
    if (state.status !== STATE.RUNNING) {
      state.rafId = null;
      return;
    }
    renderTimerReadout(performance.now());
    state.rafId = window.requestAnimationFrame(onAnimationFrame);
  }

  /** Starts a single rAF loop if one is not already active. */
  function startRenderLoop() {
    if (state.rafId !== null) return;
    state.rafId = window.requestAnimationFrame(onAnimationFrame);
  }

  /** Cancels any active rAF loop cleanly. */
  function stopRenderLoop() {
    if (state.rafId === null) return;
    window.cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }

  /**
   * Moves keyboard focus to the logical next control only if the user's focus
   * was on a button that just became disabled.
   * @param {HTMLButtonElement | null} previousBtn
   * @param {HTMLButtonElement | null} nextBtn
   */
  function preserveKeyboardFocus(previousBtn, nextBtn) {
    if (
      previousBtn &&
      nextBtn &&
      document.activeElement === previousBtn &&
      previousBtn.disabled &&
      !nextBtn.disabled
    ) {
      nextBtn.focus();
    }
  }

  /** Starts the stopwatch from READY state. */
  function startStopwatch() {
    if (state.status !== STATE.READY) return;

    state.accumulatedMs = 0;
    state.lastLapTotalMs = 0;
    state.startTimestamp = performance.now();
    state.status = STATE.RUNNING;

    syncControlsAndStatus();
    renderTimerReadout(state.startTimestamp);
    startRenderLoop();
    preserveKeyboardFocus(dom.btnStart, dom.btnPause);
    announce('Stopwatch started');
  }

  /** Pauses the running stopwatch without losing elapsed time. */
  function pauseStopwatch() {
    if (state.status !== STATE.RUNNING || state.startTimestamp === null) return;

    const now = performance.now();
    state.accumulatedMs += Math.max(0, now - state.startTimestamp);
    state.startTimestamp = null;
    state.status = STATE.PAUSED;

    stopRenderLoop();
    renderTimerReadout(now);
    syncControlsAndStatus();
    preserveKeyboardFocus(dom.btnPause, dom.btnResume);
    announce(`Stopwatch paused at ${formatDuration(state.accumulatedMs).formatted}`);
  }

  /** Resumes the stopwatch from PAUSED state. */
  function resumeStopwatch() {
    if (state.status !== STATE.PAUSED) return;

    const now = performance.now();
    state.startTimestamp = now;
    state.status = STATE.RUNNING;

    syncControlsAndStatus();
    renderTimerReadout(now);
    startRenderLoop();
    preserveKeyboardFocus(dom.btnResume, dom.btnPause);
    announce('Stopwatch resumed');
  }

  /** Resets elapsed time and clears lap history, returning to READY state. */
  function resetStopwatch() {
    const hasResettableState =
      state.status !== STATE.READY || state.accumulatedMs > 0 || state.laps.length > 0;
    if (!hasResettableState) return;

    stopRenderLoop();
    state.status = STATE.READY;
    state.accumulatedMs = 0;
    state.startTimestamp = null;
    state.lastLapTotalMs = 0;
    state.laps = [];

    renderTimerReadout(0);
    renderLapHistory();
    syncControlsAndStatus();
    preserveKeyboardFocus(dom.btnReset, dom.btnStart);
    announce('Stopwatch and lap history reset');
  }

  /** Records an individual lap split and cumulative total while running. */
  function recordLap() {
    if (state.status !== STATE.RUNNING) return;

    const now = performance.now();
    const totalMs = getElapsedMs(now);
    const lapMs = Math.max(0, totalMs - state.lastLapTotalMs);
    state.lastLapTotalMs = totalMs;

    const lapNumber = state.laps.length + 1;
    state.laps.push({
      lapNumber,
      lapMs,
      totalMs,
      lapCs: Math.floor(lapMs / 10),
    });

    renderTimerReadout(now);
    renderLapHistory();
    syncControlsAndStatus();
    announce(`Lap ${lapNumber} recorded: ${formatDuration(lapMs).formatted}`);
  }

  /** Clears recorded laps without interrupting an active or paused stopwatch. */
  function clearLaps() {
    if (state.laps.length === 0) return;

    state.laps = [];
    state.lastLapTotalMs = 0;

    renderLapHistory();
    renderTimerReadout(performance.now());
    syncControlsAndStatus();
    preserveKeyboardFocus(dom.btnClearLaps, dom.btnStart.disabled ? dom.btnPause : dom.btnStart);
    announce('Lap history cleared');
  }

  /** Sets up progressive enhancement fallbacks for native <dialog> features. */
  function setupDialogs() {
    // Fallback for browsers without Invoker Commands (command / commandfor)
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      for (const trigger of document.querySelectorAll('button[command="show-modal"][commandfor]')) {
        trigger.addEventListener('click', () => {
          const targetId = trigger.getAttribute('commandfor');
          const targetDialog = targetId ? document.getElementById(targetId) : null;
          if (targetDialog instanceof HTMLDialogElement && !targetDialog.open) {
            targetDialog.showModal();
          }
        });
      }
    }

    // Fallback for browsers without <dialog closedby="any"> light-dismiss
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutsideDialog = (event, dialog) => {
        const rect = dialog.getBoundingClientRect();
        return (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        );
      };

      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (event) => {
          pressedOutside = isOutsideDialog(event, dialog);
        });
        dialog.addEventListener('pointerup', (event) => {
          if (pressedOutside && isOutsideDialog(event, dialog)) {
            dialog.close();
          }
          pressedOutside = false;
        });
      }
    }

    // Handle Clear Laps confirmation dialog result and reset stale returnValue
    dom.clearLapsDialog?.addEventListener('close', () => {
      const choice = dom.clearLapsDialog.returnValue;
      dom.clearLapsDialog.returnValue = '';
      if (choice === 'confirm') {
        clearLaps();
      }
    });

    dom.instrumentDialog?.addEventListener('close', () => {
      dom.instrumentDialog.returnValue = '';
    });
  }

  /** Global keyboard shortcuts when no modal dialog or interactive control intercepts them. */
  function handleKeydown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (dom.clearLapsDialog?.open || dom.instrumentDialog?.open) return;

    const target = event.target;
    const isInteractiveTarget =
      target instanceof HTMLButtonElement ||
      target instanceof HTMLAnchorElement ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;

    if (event.code === 'Space' && !isInteractiveTarget) {
      event.preventDefault();
      if (state.status === STATE.READY) {
        startStopwatch();
      } else if (state.status === STATE.RUNNING) {
        pauseStopwatch();
      } else {
        resumeStopwatch();
      }
      return;
    }

    if (event.key === 'l' || event.key === 'L') {
      if (state.status === STATE.RUNNING) {
        event.preventDefault();
        recordLap();
      }
      return;
    }

    if (event.key === 'r' || event.key === 'R') {
      if (!dom.btnReset.disabled) {
        event.preventDefault();
        resetStopwatch();
      }
      return;
    }

    if (event.key === '?') {
      if (dom.instrumentDialog instanceof HTMLDialogElement && !dom.instrumentDialog.open) {
        event.preventDefault();
        dom.instrumentDialog.showModal();
      }
    }
  }

  /** Attaches event listeners and initializes the instrument UI. */
  function init() {
    dom.btnStart.addEventListener('click', startStopwatch);
    dom.btnPause.addEventListener('click', pauseStopwatch);
    dom.btnResume.addEventListener('click', resumeStopwatch);
    dom.btnLap.addEventListener('click', recordLap);
    dom.btnReset.addEventListener('click', resetStopwatch);

    document.addEventListener('keydown', handleKeydown);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.status === STATE.RUNNING) {
        renderTimerReadout(performance.now());
      }
    });

    setupDialogs();
    startLocalClock();
    renderTimerReadout(0);
    renderLapHistory();
    syncControlsAndStatus();
  }

  init();
})();
