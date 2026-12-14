export class Controls {
  constructor(game, audio) {
    this.game = game;
    this.audio = audio;
    this.controlTimers = new WeakMap();
    this.feedbackTimer = null;
    document.querySelectorAll("[data-control]").forEach(button => {
      button.addEventListener("click", () => this.run(button.dataset.control, button));
    });
    const pauseButton = document.getElementById("pause-button");
    pauseButton.addEventListener("click", () => this.run("pause", pauseButton));
    window.addEventListener("keydown", event => this.handleKey(event));
  }

  run(action, sourceButton = null) {
    if (this.game.tutorialBlocked) return;
    const movementActions = ["left", "right", "push", "forward", "back", "check", "select-prev", "select-next"];
    if (movementActions.includes(action) && !this.game.canPlay()) return;
    if (action === "pause" && (this.game.finished || this.game.failed)) return;
    if (action === "restart" && (this.game.finished || this.game.transitioning || this.game.paused)) return;
    const wasPaused = this.game.paused;
    switch (action) {
      case "left": this.game.moveSelectedHorizontally(-1); break;
      case "right": this.game.moveSelectedHorizontally(1); break;
      case "push": this.game.toggleSelected(); break;
      case "forward": this.game.navigateRow(1); break;
      case "back": this.game.navigateRow(-1); break;
      case "check": this.game.checkGoal(); break;
      case "restart": this.game.restartCurrentLevel(); break;
      case "pause": this.game.togglePause(); break;
      case "select-prev": this.game.select(-1); break;
      case "select-next": this.game.select(1); break;
      default: return;
    }
    if (sourceButton && !["left", "right", "push", "forward", "back", "select-prev", "select-next"].includes(action)) {
      this.audio.playSoundEffect("button-click");
    }
    this.highlightControl(action, sourceButton);
    this.showActionFeedback(action, wasPaused);
  }

  highlightControl(action, sourceButton) {
    const candidates = sourceButton
      ? [sourceButton]
      : [...document.querySelectorAll(`[data-control="${action}"]`)];
    if (!sourceButton && action === "pause") candidates.unshift(document.getElementById("pause-button"));
    const button = candidates.find(candidate => candidate && candidate.getClientRects().length > 0);
    if (!button) return;

    const previousTimer = this.controlTimers.get(button);
    if (previousTimer) window.clearTimeout(previousTimer);
    button.classList.remove("control-activated");
    void button.offsetWidth;
    button.classList.add("control-activated");
    this.controlTimers.set(button, window.setTimeout(() => {
      button.classList.remove("control-activated");
      this.controlTimers.delete(button);
    }, 560));
  }

  showActionFeedback(action, wasPaused) {
    const labels = {
      left: "LEFT · SLIDE",
      right: "RIGHT · SLIDE",
      push: "PUSH · BEAD",
      forward: "FORWARD · NEXT ROW",
      back: "BACK · PREVIOUS ROW",
      check: "CHECK GOAL",
      restart: "RESTART LEVEL",
      pause: wasPaused ? "RESUME" : "PAUSE",
      "select-prev": "SELECT PREVIOUS BEAD",
      "select-next": "SELECT NEXT BEAD"
    };
    const feedback = document.getElementById("input-feedback");
    if (!feedback) return;
    if (this.feedbackTimer) window.clearTimeout(this.feedbackTimer);
    feedback.textContent = labels[action] || action.toUpperCase();
    feedback.hidden = false;
    feedback.classList.remove("action-feedback-visible");
    void feedback.offsetWidth;
    feedback.classList.add("action-feedback-visible");
    this.feedbackTimer = window.setTimeout(() => {
      feedback.classList.remove("action-feedback-visible");
      feedback.hidden = true;
      this.feedbackTimer = null;
    }, 1100);
  }

  handleKey(event) {
    if (this.game.tutorialBlocked) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if ((target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement)
      && (event.key === "Enter" || event.code === "Space")) return;
    if (document.getElementById("game-screen").hidden || event.repeat) return;
    if (this.game.paused) {
      if (event.key === "Escape") {
        event.preventDefault();
        this.run("pause");
      } else if (event.key === "Enter" && !(target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement)) {
        event.preventDefault();
        this.run("pause");
      }
      return;
    }
    const actions = {
      ArrowLeft: "left",
      ArrowRight: "right",
      ArrowUp: "forward",
      ArrowDown: "back",
      " ": "push",
      q: "select-prev",
      Q: "select-prev",
      e: "select-next",
      E: "select-next",
      Enter: "check",
      Escape: "pause",
      r: "restart",
      R: "restart"
    };
    const action = event.code === "Space" ? "push" : actions[event.key];
    if (!action) return;
    event.preventDefault();
    this.run(action);
  }
}
