(() => {
  "use strict";

  const G = (window.Game = window.Game || {});

  let globalStateEl;
  let timerEl;
  let alertsEl;
  let overlayEl;
  let overlayTitleEl;
  let overlayDescEl;
  let overlayStatsEl;
  let restartBtn;

  function init(onRestart) {
    globalStateEl = document.getElementById("global-state");
    timerEl = document.getElementById("timer");
    alertsEl = document.getElementById("alerts");
    overlayEl = document.getElementById("overlay");
    overlayTitleEl = document.getElementById("overlay-title");
    overlayDescEl = document.getElementById("overlay-desc");
    overlayStatsEl = document.getElementById("overlay-stats");
    restartBtn = document.getElementById("restart-btn");

    if (restartBtn) {
      restartBtn.addEventListener("click", onRestart);
    }
  }

  function updateHud(elapsedTime, alertCount, guards) {
    const { STATES } = G.AI;
    timerEl.textContent = `${elapsedTime.toFixed(1)}s`;
    alertsEl.textContent = String(alertCount);

    let highest = "INFILTRATE";
    let color = "#22c55e";
    if (guards.some((g) => g.state === STATES.DETECT)) {
      highest = "DETECTED";
      color = "#ef4444";
    } else if (guards.some((g) => g.state === STATES.INVESTIGATE)) {
      highest = "INVESTIGATING";
      color = "#f59e0b";
    } else if (guards.some((g) => g.state === STATES.SEARCH)) {
      highest = "SEARCHING";
      color = "#a855f7";
    }
    globalStateEl.textContent = highest;
    globalStateEl.style.color = color;
  }

  function hideOverlay() {
    overlayEl.classList.add("hidden");
  }

  function showOverlay(status, elapsedTime, alertCount) {
    overlayEl.classList.remove("hidden");
    if (status === "won") {
      overlayTitleEl.textContent = "ESCAPED";
      overlayTitleEl.style.color = "#22c55e";
      overlayDescEl.textContent = "You reached the exit without being caught.";
    } else {
      overlayTitleEl.textContent = "CAUGHT";
      overlayTitleEl.style.color = "#ef4444";
      overlayDescEl.textContent = "A guard intercepted you. Use cover and break line of sight.";
    }
    overlayStatsEl.innerHTML =
      `Time: <strong>${elapsedTime.toFixed(1)}s</strong> &nbsp;|&nbsp; Alerts: <strong>${alertCount}</strong>`;
  }

  G.UI = {
    init,
    updateHud,
    hideOverlay,
    showOverlay,
  };
})();
