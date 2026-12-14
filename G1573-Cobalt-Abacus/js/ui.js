import { HINT_RULES, LEVELS, SCORING_RULES } from "./levels.js";

const PROGRESS_STORAGE_KEY = "cobalt-progress-v1";
const LEGACY_UNLOCK_STORAGE_KEY = "cobalt-unlocked-level";
const ACHIEVEMENTS = [
  { id: "first-bead", icon: "◈", name: "First Bead", description: "Complete your first successful bead movement.", condition: "Make any valid bead move." },
  { id: "perfect-column", icon: "✦", name: "Perfect Column", description: "Match a column to its exact target.", condition: "Earn your first exact column match." },
  { id: "move-saver", icon: "↟", name: "Move Saver", description: "Finish a level with moves left to spare.", condition: "Complete a level with at least 5 moves remaining." },
  { id: "crystal-explorer", icon: "◇", name: "Crystal Explorer", description: "Complete the Crystal Abacus sector.", condition: "Complete Level 2." },
  { id: "magnetic-survivor", icon: "ϟ", name: "Magnetic Survivor", description: "Survive the Magnetic Mine.", condition: "Complete Level 3." },
  { id: "deep-core-expert", icon: "⬡", name: "Deep-Core Expert", description: "Conquer the Deep-Core Challenge.", condition: "Complete Level 4." },
  { id: "cobalt-master", icon: "◆", name: "Cobalt Master", description: "Complete the Master Cobalt sector.", condition: "Complete Level 5." },
  { id: "five-level-champion", icon: "★", name: "Five-Level Champion", description: "Bring balance to every sector.", condition: "Complete all five levels." }
];
const ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS.map(achievement => achievement.id));
const TUTORIAL_STEPS = [
  {
    title: "Welcome to Cobalt Abacus",
    description: "You are entering a five-sector cobalt mine. Balance each column by moving its beads yourself; this lesson never moves a bead for you.",
    targets: ["#game-level-title"]
  },
  {
    title: "Understand the abacus columns",
    description: "Each vertical group of beads is its own column. Column names and their target sums are shown above the board.",
    targets: ["#game-canvas", "#objective-panel"]
  },
  {
    title: "Learn how bead values work",
    description: "Every bead has a value. Active beads contribute their value to that column's current sum; resting beads contribute zero.",
    targets: ["#game-canvas"]
  },
  {
    title: "Select a bead",
    description: "Tap or click a bead to select it. The first bead is already selected and outlined on the board; selection alone does not spend a move.",
    targets: ["#game-canvas"]
  },
  {
    title: "Move a bead using the controls",
    description: "Use PUSH to switch a bead between active and resting positions. LEFT and RIGHT slide it along its rail. Only a valid bead movement spends a move.",
    targets: ["#game-bottom"]
  },
  {
    title: "Read current sums and targets",
    description: "Compare CURRENT SUM with TARGET SUM for every column. A column is balanced only when those two numbers match exactly.",
    targets: ["#objective-panel", ".hud-strip"]
  },
  {
    title: "Watch the move budget",
    description: "MOVES REMAINING is your budget. Row navigation and hints do not use moves; valid bead movements do.",
    targets: [".hud-moves"]
  },
  {
    title: "Earn exact-match bonus moves",
    description: "The first time a column reaches its exact target in a level, it can refund bonus moves. Refunds have a cap and cannot be earned repeatedly for that column.",
    targets: ["#objective-panel", ".hud-moves"]
  },
  {
    title: "Prepare for magnetic tremors",
    description: "Levels 3–5 warn you before magnetic tremors. Controls pause briefly during a surge; bead positions and sums remain unchanged.",
    targets: ["#hud-status", "#game-chapter"]
  },
  {
    title: "Complete the first puzzle",
    description: "Balance every column, then press CHECK GOAL. You decide every bead move; this tutorial changes no positions. Use HINT if you need a small clue.",
    targets: ["#game-actions", "#objective-panel"]
  }
];

export class UI {
  constructor(audio, actions = {}) {
    this.audio = audio;
    this.actions = actions;
    let savedAnimation = null;
    let legacyMotion = null;
    try {
      savedAnimation = localStorage.getItem("cobalt-animation");
      legacyMotion = localStorage.getItem("cobalt-motion");
    } catch (error) {
      console.warn("Unable to read saved cobalt animation settings.", error);
    }
    this.animationEnabled = savedAnimation === null ? legacyMotion !== "off" : savedAnimation !== "off";
    this.progressNeedsRepair = false;
    this.progressLoadWarning = "";
    this.progress = this.initializeLevelProgress();
    this.currentLevelId = this.progress.currentLevel;
    this.levelSelectionFeedback = this.progressLoadWarning;
    this.tutorialCompleted = this.loadTutorialCompletion();
    this.tutorialActive = false;
    this.tutorialStepIndex = 0;
    this.tutorialResumeAfter = false;
    this.tutorialHighlights = [];
    this.currentGameState = null;
    this.levelHintCounts = new Map();
    this.hintHistory = new Map();
    this.pendingHint = null;
    this.hintTarget = null;
    this.hintTargetTimer = null;
    this.observedGameStats = { score: 0, movesUsed: 0, bonusMovesEarned: 0, exactMatches: 0 };
    this.processedCompletionIds = new Set();
    this.notificationTimer = null;
    this.notificationExitTimer = null;
    this.notificationPriority = 0;
    this.notificationSignature = null;
    this.achievementNotifications = [];
    this.objectiveLevelId = null;
    this.matchedColumns = new Set();
    this.latestMatchedColumn = null;
    this.lastScore = null;
    this.currentGameLevelId = null;
    this.levelTransitionTimer = null;
    this.lastBonusSequence = 0;
    this.bonusTimer = null;
    this.pauseMenuReturn = false;
    this.lastGameStatus = null;
    this.lastGameMessage = null;
    this.lastMagneticPhase = null;
    this.screens = [...document.querySelectorAll(".screen")];
    this.levelList = document.getElementById("level-list");
    if (this.progressNeedsRepair) this.saveProgress();
    this.renderLevelSelection();
    this.bindNavigation();
    document.addEventListener("keydown", event => this.handlePauseMenuKeydown(event));
    document.addEventListener("keydown", event => this.handleTutorialKeydown(event));
    this.syncSettings();
  }

  loadTutorialCompletion() {
    try {
      return localStorage.getItem("cobalt-tutorial-completed") === "true";
    } catch (error) {
      console.warn("Unable to read cobalt tutorial progress.", error);
      return false;
    }
  }

  initializeLevelProgress() {
    return this.loadSavedProgress();
  }

  loadSavedProgress() {
    const defaults = {
      version: 2,
      highestUnlockedLevel: 1,
      completedLevels: [],
      bestScores: {},
      totals: { score: 0, movesUsed: 0, bonusMovesEarned: 0 },
      statistics: { gamesStarted: 0, levelsCompleted: 0, exactColumnMatches: 0 },
      achievements: [],
      currentLevel: 1
    };
    let serialized;
    try {
      serialized = localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (serialized === null) {
        const legacyValue = localStorage.getItem(LEGACY_UNLOCK_STORAGE_KEY);
        if (legacyValue !== null) {
          const legacyIndex = Number(legacyValue);
          if (Number.isInteger(legacyIndex) && legacyIndex >= 0 && legacyIndex < LEVELS.length) {
            defaults.highestUnlockedLevel = legacyIndex + 1;
            defaults.completedLevels = Array.from({ length: legacyIndex }, (_, index) => index + 1);
            defaults.currentLevel = defaults.highestUnlockedLevel;
            this.progressNeedsRepair = true;
          }
        }
        return defaults;
      }
    } catch (error) {
      this.progressLoadWarning = "Saved progress is unavailable. Progress will remain for this session only.";
      console.warn("Unable to read saved cobalt progress.", error);
      return defaults;
    }

    let saved;
    try {
      saved = JSON.parse(serialized);
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new TypeError("Progress data must be an object.");
    } catch (error) {
      this.progressLoadWarning = "Saved progress was damaged and has been reset.";
      this.progressNeedsRepair = true;
      console.warn("Saved cobalt progress was invalid; using fresh progress.", error);
      return defaults;
    }

    const validLevel = value => Number.isInteger(value) && value >= 1 && value <= LEVELS.length;
    const completedLevels = Array.isArray(saved.completedLevels)
      ? [...new Set(saved.completedLevels.filter(validLevel))].sort((a, b) => a - b)
      : [];
    const recordedCompletions = new Set(completedLevels);
    const sequentialCompletions = [];
    for (let levelId = 1; levelId <= LEVELS.length && recordedCompletions.has(levelId); levelId += 1) {
      sequentialCompletions.push(levelId);
    }
    completedLevels.splice(0, completedLevels.length, ...sequentialCompletions);
    const bestScores = {};
    if (saved.bestScores && typeof saved.bestScores === "object" && !Array.isArray(saved.bestScores)) {
      Object.entries(saved.bestScores).forEach(([levelId, score]) => {
        const id = Number(levelId);
        if (validLevel(id) && Number.isFinite(score) && score >= 0) bestScores[id] = Math.floor(score);
      });
    }
    const savedTotals = saved.totals && typeof saved.totals === "object" ? saved.totals : {};
    const readTotal = value => Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
    const highestUnlockedLevel = Math.min(LEVELS.length, completedLevels.length + 1);
    const savedStatistics = saved.statistics && typeof saved.statistics === "object" ? saved.statistics : {};
    const exactMatchesFromCompletedLevels = completedLevels.reduce((total, levelId) => {
      const level = LEVELS.find(candidate => candidate.id === levelId);
      return total + (level ? level.columns.length : 0);
    }, 0);
    const statistics = {
      gamesStarted: readTotal(savedStatistics.gamesStarted),
      levelsCompleted: Math.max(readTotal(savedStatistics.levelsCompleted), completedLevels.length),
      exactColumnMatches: Math.max(
        readTotal(savedStatistics.exactColumnMatches),
        saved.version === 2 ? 0 : exactMatchesFromCompletedLevels
      )
    };
    const savedAchievements = Array.isArray(saved.achievements)
      ? [...new Set(saved.achievements.filter(id => ACHIEVEMENT_IDS.has(id)))]
      : [];
    if (readTotal(savedTotals.movesUsed) > 0) savedAchievements.push("first-bead");
    if (statistics.exactColumnMatches > 0) savedAchievements.push("perfect-column");
    if (completedLevels.includes(2)) savedAchievements.push("crystal-explorer");
    if (completedLevels.includes(3)) savedAchievements.push("magnetic-survivor");
    if (completedLevels.includes(4)) savedAchievements.push("deep-core-expert");
    if (completedLevels.includes(5)) savedAchievements.push("cobalt-master");
    if (completedLevels.length === LEVELS.length) savedAchievements.push("five-level-champion");
    const achievements = [...new Set(savedAchievements)].filter(id => ACHIEVEMENT_IDS.has(id));

    const normalized = {
      version: 2,
      highestUnlockedLevel,
      completedLevels,
      bestScores,
      totals: {
        score: readTotal(savedTotals.score),
        movesUsed: readTotal(savedTotals.movesUsed),
        bonusMovesEarned: readTotal(savedTotals.bonusMovesEarned)
      },
      statistics,
      achievements,
      currentLevel: validLevel(saved.currentLevel) && saved.currentLevel <= highestUnlockedLevel
        ? saved.currentLevel
        : highestUnlockedLevel
    };
    if (JSON.stringify(saved) !== JSON.stringify(normalized)) this.progressNeedsRepair = true;
    return normalized;
  }

  saveProgress() {
    try {
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(this.progress));
      return true;
    } catch (error) {
      this.levelSelectionFeedback = "Progress could not be saved in this browser.";
      console.warn("Unable to save cobalt progress.", error);
      return false;
    }
  }

  beginProgressRun() {
    this.observedGameStats = { score: 0, movesUsed: 0, bonusMovesEarned: 0, exactMatches: 0 };
    this.processedCompletionIds.clear();
    this.levelHintCounts.clear();
    this.hintHistory.clear();
    this.closeHintPanel();
  }

  startInteractiveTutorialIfNeeded(levelNumber) {
    if (levelNumber !== 1 || this.tutorialCompleted) return false;
    return this.startInteractiveTutorial();
  }

  startInteractiveTutorial(force = false) {
    const state = this.currentGameState;
    if (
      (!force && this.tutorialCompleted)
      || !state
      || document.getElementById("game-screen").hidden
      || state.transitioning
      || state.status === "COMPLETE"
      || state.status === "FAILED"
    ) return false;

    this.tutorialResumeAfter = state.status !== "PAUSED";
    this.tutorialActive = true;
    this.tutorialStepIndex = 0;
    this.closeHintPanel();
    if (this.actions.setTutorialBlocked) this.actions.setTutorialBlocked(true);
    document.getElementById("tutorial-overlay").hidden = false;
    if (this.tutorialResumeAfter && this.actions.onTutorialPause) this.actions.onTutorialPause();
    else if (this.currentGameState) this.updateGame(this.currentGameState);
    this.showTutorialStep(0);
    return true;
  }

  showTutorialStep(stepIndex) {
    if (!this.tutorialActive) return;
    const storedStep = TUTORIAL_STEPS[stepIndex];
    if (!storedStep) return;
    const isTrainingLevel = this.currentGameState && this.currentGameState.level.id === 1;
    const step = !isTrainingLevel && stepIndex === 3
      ? { ...storedStep, description: "Tap or click a bead to select it. The selected bead is outlined on the board; selecting it does not spend a move." }
      : (!isTrainingLevel && stepIndex === TUTORIAL_STEPS.length - 1
        ? {
          ...storedStep,
          title: "Complete this puzzle",
          description: "Balance every column, then press CHECK GOAL. You decide every bead move; this tutorial changes no positions. Use HINT if you need a small clue."
        }
        : storedStep);
    this.tutorialStepIndex = stepIndex;
    document.getElementById("tutorial-step-count").textContent =
      `STEP ${stepIndex + 1} / ${TUTORIAL_STEPS.length}`;
    document.getElementById("tutorial-title").textContent = step.title;
    document.getElementById("tutorial-description").textContent = step.description;
    document.getElementById("tutorial-back").disabled = stepIndex === 0;
    const nextButton = document.getElementById("tutorial-next");
    nextButton.innerHTML = stepIndex === TUTORIAL_STEPS.length - 1
      ? 'START PLAYING <span aria-hidden="true">↗</span>'
      : 'NEXT <span aria-hidden="true">↗</span>';
    this.clearTutorialHighlights();
    this.tutorialHighlights = step.targets
      .map(selector => document.querySelector(selector))
      .filter(Boolean);
    this.tutorialHighlights.forEach(target => target.classList.add("tutorial-highlight"));
    nextButton.focus();
  }

  nextTutorialStep() {
    if (this.tutorialStepIndex >= TUTORIAL_STEPS.length - 1) {
      this.completeTutorial();
      return;
    }
    this.showTutorialStep(this.tutorialStepIndex + 1);
  }

  previousTutorialStep() {
    if (this.tutorialStepIndex > 0) this.showTutorialStep(this.tutorialStepIndex - 1);
  }

  clearTutorialHighlights() {
    this.tutorialHighlights.forEach(target => target.classList.remove("tutorial-highlight"));
    this.tutorialHighlights = [];
  }

  completeTutorial() {
    if (!this.tutorialActive) return;
    const resumeGame = this.tutorialResumeAfter;
    this.tutorialActive = false;
    this.tutorialResumeAfter = false;
    this.clearTutorialHighlights();
    document.getElementById("tutorial-overlay").hidden = true;
    this.tutorialCompleted = true;
    try {
      localStorage.setItem("cobalt-tutorial-completed", "true");
    } catch (error) {
      console.warn("Unable to save cobalt tutorial progress.", error);
    }
    if (this.actions.setTutorialBlocked) this.actions.setTutorialBlocked(false);
    if (resumeGame && this.actions.onTutorialResume) {
      this.actions.onTutorialResume();
      document.getElementById("pause-button").focus();
    } else if (this.currentGameState) {
      this.updateGame(this.currentGameState);
      document.getElementById("pause-resume-button").focus();
    }
  }

  replayTutorial() {
    if (document.getElementById("game-screen").hidden) {
      if (this.actions.onReplayTutorial) this.actions.onReplayTutorial();
      return;
    }
    if (!this.startInteractiveTutorial(true)) {
      this.showProgressMessage("The tutorial is unavailable during a level transition or after a level ends.");
    }
  }

  handleTutorialKeydown(event) {
    if (!this.tutorialActive) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.completeTutorial();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      this.nextTutorialStep();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      this.previousTutorialStep();
    }
  }

  generateContextualHint(state = this.currentGameState) {
    if (!state || !Array.isArray(state.columns) || !Array.isArray(state.beads)) return null;
    const levelId = state.level.id;
    const history = this.hintHistory.get(levelId) || new Set();
    const boardKey = state.columns.map(column => column.sum).join("-");
    const mismatched = state.columns
      .map((column, columnIndex) => ({ ...column, columnIndex }))
      .filter(column => !column.matched);
    const candidates = [];
    if (!mismatched.length) {
      const key = `goal:${levelId}:${boardKey}`;
      if (history.has(key)) return null;
      return {
        key,
        text: "Every column currently matches its target. Press CHECK GOAL to submit the balanced board.",
        columnName: null
      };
    }

    const sumSummary = state.columns.map(column => `${column.name} ${column.sum}/${column.target}`).join(" · ");
    let levelLead = {
      1: "Start with one simple column.",
      2: `Compare all three current sums (${sumSummary}).`,
      3: "Plan around the magnetic activity.",
      4: `Work efficiently across four columns (${sumSummary}).`,
      5: `Prioritize five targets with a limited move budget (${sumSummary}).`
    }[levelId] || `Compare the current sums (${sumSummary}).`;
    const tremorPhase = state.magneticTremor && state.magneticTremor.phase;
    const phaseKey = levelId === 3 ? `:${tremorPhase}` : "";
    if (levelId === 3 && tremorPhase === "warning") {
      levelLead = "A magnetic warning is active; use this moment to plan before controls pause.";
    } else if (levelId === 3 && tremorPhase === "active") {
      levelLead = "The tremor has paused controls. Bead positions are unchanged; wait for stabilization before moving.";
    }

    mismatched.forEach(column => {
      const gap = column.target - column.sum;
      const gapDescription = gap > 0 ? `${gap}-point gap` : `${Math.abs(gap)}-point overage`;
      const columnBeads = state.beads.filter(bead => bead.columnIndex === column.columnIndex);
      if (state.moves > 0) {
        if (gap > 0) {
          columnBeads
            .filter(bead => !bead.active && bead.value <= gap)
            .forEach(bead => {
              candidates.push({
                key: `add:${column.name}:${bead.rowId}:${boardKey}${phaseKey}`,
                columnName: column.name,
                text: `${levelLead} Column ${column.name} is ${column.sum}/${column.target}. Consider activating its resting row ${bead.rowId + 1} bead (value ${bead.value}); it narrows the ${gap}-point gap without overshooting.`
              });
            });
          columnBeads
            .filter(bead => bead.active)
            .forEach(activeBead => {
              const reducedSum = column.sum - activeBead.value;
              const replacement = columnBeads.find(bead =>
                !bead.active
                && bead.value !== activeBead.value
                && reducedSum + bead.value <= column.target
                && Math.abs(column.target - (reducedSum + bead.value)) < gap
              );
              if (replacement) {
                candidates.push({
                  key: `swap:${column.name}:${activeBead.rowId}:${boardKey}${phaseKey}`,
                  columnName: column.name,
                  text: `${levelLead} Column ${column.name} is ${column.sum}/${column.target}. Consider resting its active row ${activeBead.rowId + 1} bead (value ${activeBead.value}), then activating resting row ${replacement.rowId + 1} (value ${replacement.value}) to move closer without overshooting.`
                });
              }
            });
        } else if (gap < 0) {
          columnBeads
            .filter(bead => bead.active && bead.value < Math.abs(gap) * 2)
            .forEach(bead => {
              candidates.push({
                key: `reduce:${column.name}:${bead.rowId}:${boardKey}${phaseKey}`,
                columnName: column.name,
                text: `${levelLead} Column ${column.name} is ${column.sum}/${column.target}, a ${gapDescription}. Resting its active row ${bead.rowIndex + 1} bead (value ${bead.value}) would bring the sum closer to its target.`
              });
            });
        }
      }
      candidates.push({
        key: `compare:${column.name}:${boardKey}${phaseKey}`,
        columnName: column.name,
        text: `${levelLead} Column ${column.name} is ${column.sum}/${column.target}, with a ${gapDescription}. Check its active and resting bead values before committing a move.`
      });
    });

    const hint = candidates.find(candidate => !history.has(candidate.key));
    if (!hint) return null;
    return {
      ...hint,
      columnIndex: state.columns.findIndex(column => column.name === hint.columnName)
    };
  }

  showHint() {
    const state = this.currentGameState;
    if (
      !state
      || document.getElementById("game-screen").hidden
      || this.tutorialActive
      || state.transitioning
      || state.status === "COMPLETE"
      || state.status === "FAILED"
    ) return;
    const hint = this.generateContextualHint(state);
    if (!hint) {
      this.pendingHint = null;
      this.renderHintPanel(
        "NO NEW CLUE",
        "The available clues for this board have been shown. Make a valid move to reveal a fresh clue.",
        "No score or moves were spent.",
        false
      );
      return;
    }
    const used = this.levelHintCounts.get(state.level.id) || 0;
    if (used < HINT_RULES.freeHintsPerLevel) {
      this.revealHint(hint, 0);
      return;
    }
    const cost = Math.min(HINT_RULES.additionalHintScorePenalty, state.score);
    this.pendingHint = { levelId: state.level.id, cost };
    this.renderHintPanel(
      "CONFIRM HINT COST",
      `Your next hint costs ${cost} points. Confirm to reveal a clue based on the current board.`,
      cost > 0 ? `${cost} POINTS WILL BE DEDUCTED · NO MOVES WILL BE SPENT` : "NO SCORE AVAILABLE TO DEDUCT",
      true
    );
    const confirmButton = document.getElementById("hint-confirm");
    confirmButton.textContent = cost > 0 ? `USE HINT · −${cost}` : "REVEAL HINT";
  }

  confirmHint() {
    if (!this.pendingHint) return;
    const state = this.currentGameState;
    if (
      !state
      || state.level.id !== this.pendingHint.levelId
      || state.transitioning
      || state.status === "COMPLETE"
      || state.status === "FAILED"
    ) {
      this.closeHintPanel();
      return;
    }
    const hint = this.generateContextualHint(state);
    if (!hint) {
      this.pendingHint = null;
      this.renderHintPanel("NO NEW CLUE", "This board has no unseen clue. Make a valid move before asking again.", "No score or moves were spent.", false);
      return;
    }
    const cost = Math.min(HINT_RULES.additionalHintScorePenalty, state.score);
    if (cost !== this.pendingHint.cost) {
      this.pendingHint.cost = cost;
      this.renderHintPanel(
        "CONFIRM HINT COST",
        `Your next hint costs ${cost} points. Confirm to reveal a clue based on the current board.`,
        cost > 0 ? `${cost} POINTS WILL BE DEDUCTED · NO MOVES WILL BE SPENT` : "NO SCORE AVAILABLE TO DEDUCT",
        true
      );
      document.getElementById("hint-confirm").textContent = cost > 0 ? `USE HINT · −${cost}` : "REVEAL HINT";
      return;
    }
    const penalty = cost > 0 && this.actions.onHintPenalty ? this.actions.onHintPenalty(cost) : 0;
    this.revealHint(hint, penalty || 0);
  }

  revealHint(hint, penalty) {
    const levelId = this.currentGameState.level.id;
    const used = this.levelHintCounts.get(levelId) || 0;
    this.levelHintCounts.set(levelId, used + 1);
    if (!this.hintHistory.has(levelId)) this.hintHistory.set(levelId, new Set());
    this.hintHistory.get(levelId).add(hint.key);
    this.pendingHint = null;
    this.renderHintPanel(
      `LEVEL ${levelId} · HINT ${used + 1}`,
      hint.text,
      penalty > 0 ? `−${penalty} SCORE · NO MOVES SPENT` : "FREE HINT · NO MOVES SPENT",
      false
    );
    this.highlightHintTarget(hint.columnName);
  }

  renderHintPanel(title, message, cost, confirming) {
    document.getElementById("hint-panel-title").textContent = title;
    document.getElementById("hint-panel-message").textContent = message;
    document.getElementById("hint-panel-cost").textContent = cost;
    document.getElementById("hint-confirm").hidden = !confirming;
    document.getElementById("hint-panel").hidden = false;
  }

  highlightHintTarget(columnName) {
    this.clearHintHighlight();
    if (!columnName) return;
    const target = [...document.querySelectorAll("#objective-columns .objective-target")]
      .find(card => card.dataset.columnName === columnName);
    if (!target) return;
    target.classList.add("hint-target-highlight");
    this.hintTarget = target;
    this.hintTargetTimer = window.setTimeout(() => this.clearHintHighlight(), 4200);
  }

  clearHintHighlight() {
    if (this.hintTargetTimer !== null) window.clearTimeout(this.hintTargetTimer);
    this.hintTargetTimer = null;
    if (this.hintTarget) this.hintTarget.classList.remove("hint-target-highlight");
    this.hintTarget = null;
  }

  closeHintPanel() {
    this.pendingHint = null;
    const panel = document.getElementById("hint-panel");
    if (panel) panel.hidden = true;
    this.clearHintHighlight();
  }

  recordGameStarted() {
    this.progress.statistics.gamesStarted += 1;
    this.savePlayerStatistics();
    this.renderStatisticsScreen();
  }

  recordPlayerStatistics(state) {
    const current = {
      score: Math.max(0, Number.isFinite(state.score) ? state.score : 0),
      movesUsed: Math.max(0, Number.isFinite(state.totalMovesUsed) ? state.totalMovesUsed : 0),
      bonusMovesEarned: Math.max(0, Number.isFinite(state.totalBonusMovesEarned) ? state.totalBonusMovesEarned : 0),
      exactMatches: Math.max(0, Number.isFinite(state.totalExactMatches) ? state.totalExactMatches : 0)
    };
    const deltas = {
      score: current.score - this.observedGameStats.score,
      movesUsed: Math.max(0, current.movesUsed - this.observedGameStats.movesUsed),
      bonusMovesEarned: Math.max(0, current.bonusMovesEarned - this.observedGameStats.bonusMovesEarned),
      exactMatches: Math.max(0, current.exactMatches - this.observedGameStats.exactMatches)
    };
    this.observedGameStats = current;
    if (!Object.values(deltas).some(delta => delta !== 0)) return false;

    this.progress.totals.score = Math.max(0, this.progress.totals.score + deltas.score);
    this.progress.totals.movesUsed += deltas.movesUsed;
    this.progress.totals.bonusMovesEarned += deltas.bonusMovesEarned;
    this.progress.statistics.exactColumnMatches += deltas.exactMatches;
    this.savePlayerStatistics();
    this.checkAchievementUnlocks();
    this.renderStatisticsScreen();
    return true;
  }

  savePlayerStatistics() {
    return this.saveProgress();
  }

  checkAchievementUnlocks(completion = null) {
    const earned = [];
    if (this.progress.totals.movesUsed > 0) earned.push("first-bead");
    if (this.progress.statistics.exactColumnMatches > 0) earned.push("perfect-column");
    if (completion) {
      if (completion.movesRemaining >= SCORING_RULES.efficiencyMoveThreshold) earned.push("move-saver");
      if (completion.levelId === 2) earned.push("crystal-explorer");
      if (completion.levelId === 3) earned.push("magnetic-survivor");
      if (completion.levelId === 4) earned.push("deep-core-expert");
      if (completion.levelId === 5) earned.push("cobalt-master");
      if (this.progress.completedLevels.length === LEVELS.length) earned.push("five-level-champion");
    }
    return earned.map(id => this.unlockAchievement(id)).filter(Boolean);
  }

  unlockAchievement(achievementId) {
    const achievement = ACHIEVEMENTS.find(candidate => candidate.id === achievementId);
    if (!achievement || this.progress.achievements.includes(achievementId)) return false;
    this.progress.achievements.push(achievementId);
    this.savePlayerStatistics();
    this.showAchievementNotification(achievement);
    this.renderStatisticsScreen();
    return true;
  }

  showAchievementNotification(achievement) {
    this.achievementNotifications.push(achievement);
    if (!this.notificationTimer || this.notificationPriority < 3) {
      this.displayNextAchievementNotification();
    }
  }

  displayNextAchievementNotification() {
    const achievement = this.achievementNotifications.shift();
    if (!achievement) return;
    this.showNotification("ACHIEVEMENT UNLOCKED", `${achievement.name} · ${achievement.description}`, "achievement", 3000, 3);
    this.audio.playSoundEffect("achievement-unlocked");
  }

  renderStatisticsScreen() {
    const statisticsScreen = document.getElementById("statistics-screen");
    if (!statisticsScreen) return;
    const bestScores = Object.values(this.progress.bestScores);
    const bestLevelScore = bestScores.length ? Math.max(...bestScores) : 0;
    const unlockedAchievements = this.progress.achievements.length;
    document.getElementById("stats-games-started").textContent =
      String(this.progress.statistics.gamesStarted).padStart(2, "0");
    document.getElementById("stats-levels-completed").textContent =
      String(this.progress.statistics.levelsCompleted).padStart(2, "0");
    document.getElementById("stats-highest-level").textContent = `LEVEL ${this.progress.highestUnlockedLevel}`;
    document.getElementById("stats-total-score").textContent = String(this.progress.totals.score).padStart(4, "0");
    document.getElementById("stats-best-level-score").textContent = String(bestLevelScore).padStart(4, "0");
    document.getElementById("stats-total-moves").textContent = String(this.progress.totals.movesUsed).padStart(2, "0");
    document.getElementById("stats-total-bonus").textContent = String(this.progress.totals.bonusMovesEarned).padStart(2, "0");
    document.getElementById("stats-exact-matches").textContent =
      String(this.progress.statistics.exactColumnMatches).padStart(2, "0");
    document.getElementById("stats-achievements-count").textContent =
      `${unlockedAchievements} / ${ACHIEVEMENTS.length}`;

    const levelProgress = Math.round((this.progress.completedLevels.length / LEVELS.length) * 100);
    document.getElementById("stats-level-progress-label").textContent =
      `${this.progress.completedLevels.length} / ${LEVELS.length} SECTORS`;
    document.getElementById("stats-level-progress-fill").style.width = `${levelProgress}%`;
    document.getElementById("stats-level-progress-fill").parentElement.setAttribute("aria-valuenow", String(levelProgress));
    const achievementProgress = Math.round((unlockedAchievements / ACHIEVEMENTS.length) * 100);
    document.getElementById("stats-achievement-progress-label").textContent =
      `${unlockedAchievements} / ${ACHIEVEMENTS.length} BADGES`;
    document.getElementById("stats-achievement-progress-fill").style.width = `${achievementProgress}%`;
    document.getElementById("stats-achievement-progress-fill").parentElement.setAttribute("aria-valuenow", String(achievementProgress));

    document.getElementById("stats-best-levels").innerHTML = LEVELS.map(level => {
      const score = this.progress.bestScores[level.id];
      return `<div><span>LEVEL ${level.id} · ${level.name}</span><strong>${score === undefined ? "—" : String(score).padStart(4, "0")}</strong></div>`;
    }).join("");
    const unlocked = new Set(this.progress.achievements);
    document.getElementById("achievement-list").innerHTML = ACHIEVEMENTS.map(achievement => {
      const earned = unlocked.has(achievement.id);
      return `
        <article class="achievement-card${earned ? " unlocked" : " locked"}">
          <span class="achievement-icon" aria-hidden="true">${achievement.icon}</span>
          <div class="achievement-copy">
            <div class="achievement-title-row"><h3>${achievement.name}</h3><span>${earned ? "UNLOCKED" : "LOCKED"}</span></div>
            <p>${achievement.description}</p>
            <small>${achievement.condition}</small>
          </div>
        </article>
      `;
    }).join("");
  }

  setCurrentLevel(levelNumber) {
    if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > LEVELS.length) return;
    this.currentLevelId = levelNumber;
    if (!document.getElementById("levels-screen").hidden) this.renderLevelSelection();
  }

  startSelectedLevel(index) {
    if (this.actions.canStartLevel && !this.actions.canStartLevel()) {
      this.showProgressMessage("A level transition is in progress. Please wait before selecting a sector.");
      return;
    }
    if (!this.isLevelUnlocked(index)) {
      const requiredLevel = Math.max(1, index);
      this.showProgressMessage(`LEVEL ${index + 1} LOCKED. COMPLETE LEVEL ${requiredLevel} TO UNLOCK IT.`);
      return;
    }
    this.setCurrentLevel(index + 1);
    if (this.actions.onSelectLevel) this.actions.onSelectLevel(index);
  }

  continueToHighestUnlocked() {
    this.startSelectedLevel(this.progress.highestUnlockedLevel - 1);
  }

  updateBestScore(levelNumber, score) {
    if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > LEVELS.length
      || !Number.isFinite(score) || score < 0) return false;
    const bestScore = this.progress.bestScores[levelNumber];
    if (bestScore !== undefined && score <= bestScore) return false;
    this.progress.bestScores[levelNumber] = Math.floor(score);
    return true;
  }

  unlockNextLevel(levelNumber) {
    if (!this.progress.completedLevels.includes(levelNumber)) return false;
    const nextLevel = levelNumber + 1;
    if (nextLevel > LEVELS.length || nextLevel <= this.progress.highestUnlockedLevel) return false;
    if (levelNumber !== this.progress.highestUnlockedLevel) return false;
    this.progress.highestUnlockedLevel = nextLevel;
    return true;
  }

  markLevelCompleted(levelNumber, completion) {
    if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > LEVELS.length || !completion) return false;
    const completionId = completion.completionId || `${levelNumber}:${completion.levelScore}:${completion.movesUsed}`;
    if (this.processedCompletionIds.has(completionId)) return false;
    this.processedCompletionIds.add(completionId);

    if (!this.progress.completedLevels.includes(levelNumber)) {
      this.progress.completedLevels.push(levelNumber);
      this.progress.completedLevels.sort((a, b) => a - b);
    }
    this.progress.statistics.levelsCompleted += 1;
    this.updateBestScore(levelNumber, completion.levelScore);
    const unlocked = this.unlockNextLevel(levelNumber);
    this.currentLevelId = completion.nextLevel ? completion.nextLevel.id : levelNumber;
    this.progress.currentLevel = this.currentLevelId;
    const saved = this.savePlayerStatistics();
    if (unlocked) {
      const nextName = LEVELS[levelNumber].name;
      const saveNotice = saved ? "" : " Progress could not be saved in this browser.";
      this.levelSelectionFeedback = `NEW LEVEL UNLOCKED! ${nextName.toUpperCase()}.${saveNotice}`;
      document.getElementById("level-selection-feedback").textContent = this.levelSelectionFeedback;
      this.showNotification(
        "NEW LEVEL UNLOCKED",
        `Level ${levelNumber} completed. ${nextName} is ready.${saveNotice}`,
        "unlock",
        4200,
        4
      );
    } else if (!completion.nextLevel) {
      this.showNotification(
        "LEVEL COMPLETED",
        `${completion.levelName || LEVELS[levelNumber - 1].name} is balanced. Preparing the final expedition report.`,
        "success",
        3600,
        4
      );
    }
    this.checkAchievementUnlocks(completion);
    this.renderLevelSelection();
    this.renderStatisticsScreen();
    document.getElementById("scoreboard-level-best").textContent =
      String(this.progress.bestScores[levelNumber] || 0).padStart(4, "0");
    if (!saved && !unlocked) this.showProgressMessage(this.levelSelectionFeedback);
    return true;
  }

  resetSavedProgress() {
    try {
      localStorage.removeItem(PROGRESS_STORAGE_KEY);
      localStorage.removeItem(LEGACY_UNLOCK_STORAGE_KEY);
    } catch (error) {
      this.levelSelectionFeedback = "Saved progress could not be reset in this browser.";
      console.warn("Unable to reset saved cobalt progress.", error);
      this.renderLevelSelection();
      this.showProgressMessage(this.levelSelectionFeedback);
      return false;
    }

    this.progress = {
      version: 2,
      highestUnlockedLevel: 1,
      completedLevels: [],
      bestScores: {},
      totals: { score: 0, movesUsed: 0, bonusMovesEarned: 0 },
      statistics: { gamesStarted: 0, levelsCompleted: 0, exactColumnMatches: 0 },
      achievements: [],
      currentLevel: 1
    };
    if (this.notificationTimer !== null) window.clearTimeout(this.notificationTimer);
    if (this.notificationExitTimer !== null) window.clearTimeout(this.notificationExitTimer);
    this.notificationTimer = null;
    this.notificationExitTimer = null;
    this.notificationPriority = 0;
    this.notificationSignature = null;
    this.achievementNotifications = [];
    const notificationToast = document.getElementById("notification-toast");
    notificationToast.hidden = true;
    notificationToast.classList.remove("notification-toast-visible", "notification-toast-exit");
    this.currentLevelId = 1;
    this.levelSelectionFeedback = "Progress reset. Level 1 is ready for a fresh descent.";
    this.beginProgressRun();
    this.renderLevelSelection();
    this.renderStatisticsScreen();
    this.showProgressMessage(this.levelSelectionFeedback);
    return true;
  }

  showProgressMessage(message) {
    this.levelSelectionFeedback = message;
    const feedback = document.getElementById("level-selection-feedback");
    if (feedback) feedback.textContent = message;
    this.showNotification("EXPEDITION UPDATE", message, "info", 3600, 1);
  }

  showNotification(title, message, type = "info", duration = 3000, priority = 1) {
    const toast = document.getElementById("notification-toast");
    if (!toast) return false;
    const signature = `${type}:${title}:${message}`;
    if (this.notificationTimer && priority < this.notificationPriority) return false;
    if (this.notificationTimer && signature === this.notificationSignature) return true;
    if (this.notificationTimer !== null) window.clearTimeout(this.notificationTimer);
    if (this.notificationExitTimer !== null) window.clearTimeout(this.notificationExitTimer);
    this.notificationExitTimer = null;
    this.notificationPriority = priority;
    this.notificationSignature = signature;
    toast.dataset.type = type;
    document.getElementById("notification-toast-title").textContent = title;
    document.getElementById("notification-toast-message").textContent = message;
    const icon = document.getElementById("notification-toast-icon");
    icon.textContent = type === "achievement" ? "✦"
      : type === "bonus" || type === "match" ? "◈"
        : type === "warning" ? "ϟ"
          : type === "danger" ? "!" : "✓";
    toast.hidden = false;
    toast.classList.remove("notification-toast-visible", "notification-toast-exit");
    void toast.offsetWidth;
    toast.classList.add("notification-toast-visible");
    this.notificationTimer = window.setTimeout(() => {
      toast.classList.remove("notification-toast-visible");
      toast.classList.add("notification-toast-exit");
      this.notificationExitTimer = window.setTimeout(() => {
        toast.hidden = true;
        toast.classList.remove("notification-toast-exit");
        this.notificationTimer = null;
        this.notificationExitTimer = null;
        this.notificationPriority = 0;
        this.notificationSignature = null;
        this.displayNextAchievementNotification();
      }, 200);
    }, duration);
    return true;
  }

  bindNavigation() {
    document.addEventListener("click", event => {
      const actionButton = event.target.closest("[data-action]");
      if (actionButton) {
        const action = actionButton.dataset.action;
        if (action !== "sound-toggle") this.audio.playSoundEffect("button-click");
        if (action === "tutorial-next") {
          this.nextTutorialStep();
        } else if (action === "tutorial-back") {
          this.previousTutorialStep();
        } else if (action === "tutorial-skip") {
          this.completeTutorial();
        } else if (action === "hint") {
          this.showHint();
        } else if (action === "hint-confirm") {
          this.confirmHint();
        } else if (action === "hint-close") {
          this.closeHintPanel();
        } else if (action === "replay-tutorial") {
          this.replayTutorial();
        } else if (action === "home") {
          if (this.actions.onReturnHome) this.actions.onReturnHome();
          this.pauseMenuReturn = false;
          document.body.classList.remove("pause-menu-open");
          this.show("home");
        } else if (action === "how-to-play") {
          this.openHowToPlay(false);
        } else if (action === "pause-how-to-play") {
          this.openHowToPlay(true);
        } else if (action === "settings") {
          this.openSettingsMenu(false);
        } else if (action === "pause-settings") {
          this.openSettingsMenu(true);
        } else if (action === "back-to-pause") {
          this.returnToPauseMenu();
        } else if (action === "pause-restart") {
          this.showRestartConfirmation();
        } else if (action === "cancel-restart") {
          this.hideRestartConfirmation();
        } else if (action === "confirm-restart") {
          this.confirmRestartLevel();
        } else if (action === "level-select") {
          if (this.actions.canStartLevel && !this.actions.canStartLevel()) {
            this.showProgressMessage("A level transition is in progress. Please wait before opening sector selection.");
            return;
          }
          this.pauseMenuReturn = false;
          this.renderLevelSelection();
          this.show("level-select");
        } else if (action === "statistics") {
          this.renderStatisticsScreen();
          this.show("statistics");
        } else if (action === "achievements") {
          this.renderStatisticsScreen();
          this.show("statistics");
          const achievements = document.getElementById("achievements-section");
          if (achievements) {
            achievements.focus();
            achievements.scrollIntoView({ behavior: this.isMotionEnabled() ? "smooth" : "auto", block: "start" });
          }
        } else if (action === "continue") {
          this.continueToHighestUnlocked();
        } else if (action === "reset-progress") {
          if (window.confirm("Reset all saved Cobalt Abacus progress? This cannot be undone.")) {
            this.resetSavedProgress();
          }
        } else if (action === "play" && this.actions.onPlay) {
          if (this.actions.canStartLevel && !this.actions.canStartLevel()) {
            this.showProgressMessage("A level transition is in progress. Please wait before starting another level.");
            return;
          }
          this.pauseMenuReturn = false;
          this.beginProgressRun();
          this.actions.onPlay();
        } else if (action === "sound-toggle") {
          this.toggleSound();
        }
      }
      const levelButton = event.target.closest("[data-level]");
      if (levelButton && this.levelList.contains(levelButton)) {
        this.audio.playSoundEffect("button-click");
        this.startSelectedLevel(Number(levelButton.dataset.levelIndex));
      }
    });

    document.getElementById("sound-toggle").addEventListener("click", () => this.toggleSound());
    document.getElementById("music-toggle").addEventListener("click", () => {
      this.audio.playSoundEffect("button-click");
      this.audio.setMusicEnabled(!this.audio.musicEnabled);
      this.syncSettings();
    });
    document.getElementById("master-volume").addEventListener("input", event => {
      this.audio.setMasterVolume(Number(event.currentTarget.value) / 100);
      this.updateAudioSettings();
    });
    document.getElementById("animation-toggle").addEventListener("click", () => {
      this.animationEnabled = !this.animationEnabled;
      try {
        localStorage.setItem("cobalt-animation", this.animationEnabled ? "on" : "off");
      } catch (error) {
        console.warn("Unable to save cobalt animation settings.", error);
        this.showProgressMessage("Animation settings could not be saved in this browser.");
      }
      this.syncSettings();
      if (this.actions.onMotionPreferenceChange) this.actions.onMotionPreferenceChange();
    });
  }

  openPauseMenu() {
    if (!this.pauseMenuReturn) this.hideRestartConfirmation();
    this.pauseMenuReturn = true;
  }

  openSettingsMenu(fromPause = false) {
    this.pauseMenuReturn = fromPause;
    document.body.classList.remove("pause-menu-open");
    document.getElementById("settings-return-home").hidden = fromPause;
    document.getElementById("settings-back-home").hidden = fromPause;
    document.getElementById("settings-back-pause").hidden = !fromPause;
    this.syncSettings();
    this.show("settings");
  }

  openHowToPlay(fromPause = false) {
    this.pauseMenuReturn = fromPause;
    document.body.classList.remove("pause-menu-open");
    document.getElementById("guide-back-home").hidden = fromPause;
    document.getElementById("guide-start").hidden = fromPause;
    document.getElementById("guide-back-pause").hidden = !fromPause;
    document.getElementById("guide-replay-tutorial").hidden = fromPause;
    this.show("how-to-play");
  }

  returnToPauseMenu() {
    if (!this.pauseMenuReturn) {
      this.show("home");
      return;
    }
    this.show("game");
    document.body.classList.add("pause-menu-open");
    document.getElementById("pause-resume-button").focus();
  }

  showRestartConfirmation() {
    const confirmation = document.getElementById("restart-confirmation");
    confirmation.hidden = false;
    document.getElementById("confirm-restart-button").focus();
  }

  hideRestartConfirmation() {
    const confirmation = document.getElementById("restart-confirmation");
    const wasOpen = confirmation && !confirmation.hidden;
    if (confirmation) confirmation.hidden = true;
    if (wasOpen && document.getElementById("game-screen").contains(document.activeElement)) {
      document.getElementById("pause-restart-button").focus();
    }
  }

  confirmRestartLevel() {
    this.hideRestartConfirmation();
    this.pauseMenuReturn = false;
    if (this.actions.onRestartLevel) this.actions.onRestartLevel();
    document.getElementById("pause-button").focus();
  }

  handlePauseMenuKeydown(event) {
    const overlay = document.getElementById("pause-overlay");
    if (overlay.hidden) return;

    const confirmation = document.getElementById("restart-confirmation");
    if (event.key === "Escape" && !confirmation.hidden) {
      event.preventDefault();
      event.stopPropagation();
      this.hideRestartConfirmation();
      return;
    }
    if (event.key !== "Tab") return;

    const container = confirmation.hidden ? overlay.querySelector(".pause-menu-panel") : confirmation;
    const focusable = [...container.querySelectorAll("button:not(:disabled):not([hidden])")]
      .filter(button => button.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !container.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !container.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  renderLevelSelection() {
    if (!this.levelList) return;
    this.levelList.innerHTML = LEVELS.map((level, index) => {
      const unlocked = this.isLevelUnlocked(index);
      const completed = this.progress.completedLevels.includes(level.id);
      const current = this.currentLevelId === level.id;
      const bestScore = this.progress.bestScores[level.id];
      const levelStatus = completed ? "COMPLETED" : "NOT COMPLETED";
      return `
      <button class="level-card${unlocked ? "" : " locked"}${completed ? " completed" : ""}${current ? " current" : ""}" data-level="${level.id}" data-level-index="${index}" aria-label="Level ${level.id}, ${level.name}, ${unlocked ? "unlocked" : "locked"}, ${levelStatus}, difficulty ${level.difficulty}, best score ${bestScore === undefined ? "not set" : bestScore}">
        <span class="level-card-art" aria-hidden="true"><i></i><i></i></span>
        <span class="level-card-kicker">LEVEL ${level.id}<span class="level-lock">${unlocked ? "UNLOCKED" : '<i class="lock-icon" aria-hidden="true"></i> LOCKED'}</span></span>
        <strong>${level.name}</strong>
        <span class="level-difficulty">DIFFICULTY · ${level.difficulty}</span>
        <p class="level-description">${level.description}</p>
        <span class="level-target">${unlocked ? `TARGET SUM · ${level.target}` : "COMPLETE THE PREVIOUS LEVEL TO UNLOCK"}</span>
        <span class="level-card-meta"><span>BEST SCORE · ${bestScore === undefined ? "—" : String(bestScore).padStart(4, "0")}</span><span>${levelStatus}</span></span>
        <span class="level-current">${current ? "CURRENT SECTOR" : ""}</span>
      </button>
    `;
    }).join("");
    document.getElementById("progress-unlocked").textContent = `LEVEL ${this.progress.highestUnlockedLevel}`;
    document.getElementById("progress-completed").textContent =
      `${String(this.progress.completedLevels.length).padStart(2, "0")} / ${String(LEVELS.length).padStart(2, "0")}`;
    document.getElementById("progress-score").textContent = String(this.progress.totals.score).padStart(4, "0");
    document.getElementById("progress-moves").textContent = String(this.progress.totals.movesUsed).padStart(2, "0");
    document.getElementById("progress-bonus").textContent = String(this.progress.totals.bonusMovesEarned).padStart(2, "0");
    document.getElementById("progress-current").textContent = `LEVEL ${this.currentLevelId}`;
    document.getElementById("level-selection-feedback").textContent = this.levelSelectionFeedback;
  }

  show(name) {
    const map = {
      home: "home-screen",
      "how-to-play": "how-screen",
      "level-select": "levels-screen",
      settings: "settings-screen",
      statistics: "statistics-screen",
      game: "game-screen",
      victory: "victory-screen"
    };
    const target = document.getElementById(map[name]);
    if (!target) return;
    this.audio.setScene(name);
    if (name !== "game") this.closeHintPanel();
    if (name === "home" || name === "victory") {
      const gameScreen = document.getElementById("game-screen");
      gameScreen.classList.remove("level-transitioning", "level-entering");
      if (this.levelTransitionTimer) window.clearTimeout(this.levelTransitionTimer);
      this.levelTransitionTimer = null;
    }
    this.screens.forEach(screen => {
      const active = screen === target;
      screen.classList.toggle("active", active);
      screen.hidden = !active;
    });
    if (name === "game" && this.currentGameState) this.updateHintAvailability(this.currentGameState);
  }

  updateScoreboard(state) {
    document.getElementById("scoreboard-level-score").textContent = String(state.levelScore).padStart(4, "0");
    document.getElementById("scoreboard-total-score").textContent = String(state.score).padStart(4, "0");
    document.getElementById("scoreboard-level-best").textContent =
      String(this.progress.bestScores[state.level.id] || 0).padStart(4, "0");
    document.getElementById("scoreboard-total-moves").textContent = String(state.totalMovesUsed).padStart(2, "0");
    document.getElementById("scoreboard-total-bonus").textContent =
      String(state.totalBonusMovesEarned).padStart(2, "0");
    document.getElementById("scoreboard-levels-completed").textContent =
      `${state.levelsCompleted} / ${state.levelCount}`;
    document.getElementById("scoreboard-exact-matches").textContent = String(state.totalExactMatches).padStart(2, "0");
  }

  updateGame(state) {
    const previousStatus = this.lastGameStatus;
    this.currentGameState = state;
    this.recordPlayerStatistics(state);
    this.updateScoreboard(state);
    this.updateHintAvailability(state);
    if (state.transitioning || state.status === "COMPLETE" || state.status === "FAILED") {
      this.closeHintPanel();
    }
    const paused = state.status === "PAUSED";
    const enteringPause = paused && this.lastGameStatus !== "PAUSED";
    if (!document.getElementById("game-screen").hidden && this.currentLevelId !== state.level.id) {
      this.currentLevelId = state.level.id;
      if (!document.getElementById("levels-screen").hidden) this.renderLevelSelection();
    }
    if (paused) this.openPauseMenu();
    else {
      this.pauseMenuReturn = false;
      this.hideRestartConfirmation();
    }
    const completionOverlay = document.getElementById("level-complete-overlay");
    if (state.status !== "COMPLETE") {
      completionOverlay.hidden = true;
      completionOverlay.classList.remove("transition-out");
    }
    if (this.currentGameLevelId !== state.level.id) {
      const previousLevelId = this.currentGameLevelId;
      this.currentGameLevelId = state.level.id;
      const gameScreen = document.getElementById("game-screen");
      gameScreen.classList.remove("level-transitioning", "level-entering");
      if (this.levelTransitionTimer) window.clearTimeout(this.levelTransitionTimer);
      this.levelTransitionTimer = null;
      this.lastMagneticPhase = null;
      if (previousLevelId !== null) {
        void gameScreen.offsetWidth;
        gameScreen.classList.add("level-entering");
        this.levelTransitionTimer = window.setTimeout(() => {
          gameScreen.classList.remove("level-entering");
          this.levelTransitionTimer = null;
        }, 720);
      }
      this.lastBonusSequence = state.bonusSequence;
      this.closeHintPanel();
      const bonus = document.getElementById("move-bonus");
      bonus.hidden = true;
      bonus.classList.remove("bonus-pop");
      if (this.bonusTimer) window.clearTimeout(this.bonusTimer);
    }
    if (state.movesUsed === 0) {
      this.lastBonusSequence = state.bonusSequence;
      const bonus = document.getElementById("move-bonus");
      bonus.hidden = true;
      bonus.classList.remove("bonus-pop");
      if (this.bonusTimer) window.clearTimeout(this.bonusTimer);
      this.bonusTimer = null;
    }
    document.querySelectorAll(".control-groups [data-control]").forEach(button => {
      button.disabled = !state.availableActions[button.dataset.control];
    });
    document.querySelectorAll('.game-actions [data-control="check"]').forEach(button => {
      button.disabled = !state.availableActions.check;
    });
    document.querySelectorAll('.game-actions [data-control="restart"]').forEach(button => {
      button.disabled = !state.availableActions.restart;
    });
    document.querySelectorAll('[data-control="pause"]').forEach(button => {
      button.disabled = !state.availableActions.pause;
    });
    const pauseButton = document.getElementById("pause-button");
    pauseButton.disabled = !state.availableActions.pause;
    pauseButton.setAttribute("aria-label", state.status === "PAUSED" ? "Resume game" : "Pause game");
    pauseButton.textContent = state.status === "PAUSED" ? "▶" : "Ⅱ";
    const pauseLabel = document.querySelector("[data-pause-label]");
    const pauseIcon = document.querySelector("[data-pause-icon]");
    if (pauseLabel && pauseIcon) {
      pauseLabel.textContent = state.status === "PAUSED" ? "RESUME" : "PAUSE";
      pauseIcon.textContent = state.status === "PAUSED" ? "▶" : "Ⅱ";
    }
    document.getElementById("game-chapter").textContent = `SECTOR ${String(state.level.id).padStart(2, "0")} / ${String(state.levelCount).padStart(2, "0")}`;
    document.getElementById("game-level-label").textContent = `LEVEL ${state.level.id}`;
    document.getElementById("game-level-title").textContent = state.level.name;
    this.latestMatchedColumn = null;
    this.updateObjectiveDisplay(state);
    this.updateLevelProgress(state);
    document.getElementById("hud-target").textContent = String(state.level.target).padStart(2, "0");
    document.getElementById("hud-sum").textContent = String(state.sum).padStart(2, "0");
    document.getElementById("hud-starting-moves").textContent = String(state.startingMoves).padStart(2, "0");
    document.getElementById("hud-moves").textContent = String(state.moves).padStart(2, "0");
    document.getElementById("hud-moves-used").textContent = String(state.movesUsed).padStart(2, "0");
    document.getElementById("hud-bonus-moves").textContent =
      String(state.levelBonusMovesEarned).padStart(2, "0");
    const movesItem = document.getElementById("hud-moves").closest(".hud-item");
    movesItem.classList.toggle("moves-low", state.moves > 0 && state.moves <= Math.ceil(state.startingMoves * .2));
    movesItem.classList.toggle("moves-empty", state.moves === 0);
    this.showMoveBonus(state);
    const score = document.getElementById("hud-score");
    score.textContent = String(state.score).padStart(4, "0");
    if (this.lastScore !== null && state.score > this.lastScore) {
      score.classList.remove("score-pop");
      void score.offsetWidth;
      score.classList.add("score-pop");
    }
    this.lastScore = state.score;
    const status = document.getElementById("hud-status");
    status.textContent = state.status;
    status.classList.toggle("status-failed", state.status === "FAILED");
    status.classList.toggle("status-tremor", state.status === "TREMOR ACTIVE");
    const magneticAlert = document.getElementById("magnetic-alert");
    const magneticDetails = {
      detected: "Magnetic activity in this sector.",
      warning: "Movement pauses briefly during the surge.",
      active: "Hold position — bead controls are paused.",
      stabilized: "Controls restored. Continue balancing."
    };
    magneticAlert.hidden = !state.magneticTremor.message;
    magneticAlert.dataset.phase = state.magneticTremor.phase;
    document.getElementById("magnetic-alert-title").textContent = state.magneticTremor.message;
    document.getElementById("magnetic-alert-detail").textContent =
      magneticDetails[state.magneticTremor.phase] || "";
    if (state.magneticTremor.phase === "warning" && this.lastMagneticPhase !== "warning") {
      this.showNotification(
        "MAGNETIC TREMOR WARNING",
        "A magnetic surge is approaching. Movement will pause briefly.",
        "warning",
        3200,
        3
      );
    }
    this.lastMagneticPhase = state.magneticTremor.phase;
    document.getElementById("game-over-score").textContent = String(state.score).padStart(4, "0");
    document.getElementById("game-over-overlay").hidden = state.status !== "FAILED";
    if (typeof state.message === "string"
      && state.message !== this.lastGameMessage
      && state.message.startsWith("INVALID POSITION")) {
      this.showNotification("INVALID MOVE", state.message, "warning", 2300, 2);
    }
    this.lastGameMessage = state.message;
    if (state.status === "FAILED" && previousStatus !== "FAILED") {
      this.achievementNotifications = [];
      this.showNotification("GAME OVER", "Out of moves. Restart this level or return home to regroup.", "danger", 4200, 5);
    }
    const message = document.getElementById("game-message");
    if (message.textContent !== state.message) {
      message.textContent = state.message;
      message.classList.remove("message-pop");
      void message.offsetWidth;
      message.classList.add("message-pop");
    }
    const pauseOverlay = document.getElementById("pause-overlay");
    pauseOverlay.hidden = !paused || this.tutorialActive;
    document.body.classList.toggle(
      "pause-menu-open",
      paused && !this.tutorialActive && !document.getElementById("game-screen").hidden
    );
    if (enteringPause && !document.getElementById("game-screen").hidden) {
      document.getElementById("pause-resume-button").focus();
    }
    this.lastGameStatus = state.status;
    message.classList.toggle("success-message", state.status === "COMPLETE");
    message.classList.toggle("failure-message", state.status === "FAILED");
  }

  updateHintAvailability(state) {
    const button = document.getElementById("hint-button");
    if (!button) return;
    button.disabled = Boolean(
      !state
      || document.getElementById("game-screen").hidden
      || this.tutorialActive
      || state.transitioning
      || state.status === "COMPLETE"
      || state.status === "FAILED"
    );
  }

  showMoveBonus(state) {
    if (state.bonusSequence <= this.lastBonusSequence) return;
    this.lastBonusSequence = state.bonusSequence;
    const bonus = document.getElementById("move-bonus");
    bonus.textContent = `+${state.lastBonusMoves} MOVES`;
    const matchMessage = this.latestMatchedColumn
      ? `Exact match in Column ${this.latestMatchedColumn}. +${state.lastBonusMoves} moves added.`
      : `${state.lastBonusMoves} bonus moves added to your budget.`;
    this.showNotification("BONUS MOVES", matchMessage, "bonus", 3200, 4);
    this.latestMatchedColumn = null;
    bonus.hidden = false;
    bonus.classList.remove("bonus-pop");
    void bonus.offsetWidth;
    bonus.classList.add("bonus-pop");
    if (this.bonusTimer) window.clearTimeout(this.bonusTimer);
    this.bonusTimer = window.setTimeout(() => {
      bonus.hidden = true;
      bonus.classList.remove("bonus-pop");
      this.bonusTimer = null;
    }, 1900);
  }

  updateObjectiveDisplay(state) {
    document.getElementById("game-objective").textContent = state.level.objective;
    document.getElementById("objective-level-label").textContent = `LEVEL ${state.level.id} OBJECTIVE`;
    document.getElementById("objective-summary").textContent = state.level.objective;
    this.renderObjectiveColumns(state.level.id, state.columns);
  }

  updateLevelProgress(state) {
    const matched = state.columns.filter(column => column.matched).length;
    const total = state.columns.length;
    const percentage = total ? Math.round((matched / total) * 100) : 0;
    const label = document.getElementById("level-progress-label");
    const track = document.querySelector(".game-progress-track");
    label.textContent = `${matched} / ${total} MATCHED`;
    track.setAttribute("aria-valuenow", String(percentage));
    track.setAttribute("aria-valuetext", `${matched} of ${total} columns balanced`);
    document.getElementById("level-progress-fill").style.width = `${percentage}%`;
  }

  renderObjectiveColumns(levelId, columns) {
    if (this.objectiveLevelId !== levelId) {
      this.objectiveLevelId = levelId;
      this.matchedColumns = new Set(columns.filter(column => column.matched).map(column => column.name));
    }
    const currentMatches = new Set();
    const container = document.getElementById("objective-columns");
    const cards = columns.map(column => {
      const card = document.createElement("div");
      card.dataset.columnName = column.name;
      const newlyMatched = column.matched && !this.matchedColumns.has(column.name);
      card.className = `objective-target${column.matched ? " balanced" : ""}${newlyMatched ? " match-pop" : ""}`;
      if (newlyMatched) {
        this.latestMatchedColumn = column.name;
        this.showNotification(
          "EXACT MATCH",
          `Column ${column.name} reached its target sum of ${column.target}.`,
          "match",
          2700,
          4
        );
      }
      if (column.matched) currentMatches.add(column.name);
      const label = document.createElement("span");
      label.textContent = `COLUMN ${column.name}`;
      const targetLabel = document.createElement("span");
      targetLabel.className = "objective-target-label";
      targetLabel.textContent = "TARGET SUM";
      const target = document.createElement("strong");
      target.textContent = String(column.target);
      const current = document.createElement("small");
      current.className = "objective-current";
      current.textContent = `CURRENT SUM ${column.sum}`;
      const status = document.createElement("small");
      status.className = "objective-status";
      status.textContent = column.status;
      card.append(label, targetLabel, target, current, status);
      return card;
    });
    container.replaceChildren(...cards);
    this.matchedColumns = currentMatches;
  }

  showLevelCompleteScreen(completion) {
    if (!completion) return;
    const nextLevelAlreadyUnlocked = completion.nextLevel
      && this.progress.highestUnlockedLevel >= completion.nextLevel.id;
    this.markLevelCompleted(completion.levelId, completion);
    if (!completion.nextLevel || nextLevelAlreadyUnlocked) {
      this.showNotification(
        "LEVEL COMPLETED",
        `${completion.levelName} is balanced. Preparing the final expedition report.`,
        "success",
        3600,
        4
      );
    }
    document.getElementById("completion-level-label").textContent =
      `LEVEL ${completion.levelId} / ${LEVELS.length} COMPLETE`;
    document.getElementById("completion-level-name").textContent = completion.levelName.toUpperCase();
    document.getElementById("completion-score").textContent = String(completion.score).padStart(4, "0");
    document.getElementById("completion-moves-used").textContent = String(completion.movesUsed).padStart(2, "0");
    document.getElementById("completion-moves-remaining").textContent = String(completion.movesRemaining).padStart(2, "0");
    document.getElementById("completion-bonus-moves").textContent = String(completion.bonusMovesEarned).padStart(2, "0");
    document.getElementById("completion-next").textContent = completion.nextLevel
      ? "NEXT SECTOR LOADING AUTOMATICALLY..."
      : "FINAL CORE SECURED · PREPARING EXPEDITION SUMMARY...";
    const overlay = document.getElementById("level-complete-overlay");
    overlay.classList.remove("transition-out");
    overlay.hidden = false;
  }

  showLevelComplete(level, completion) {
    if (completion) {
      this.showLevelCompleteScreen(completion);
      return;
    }
    document.getElementById("hud-status").textContent = "COMPLETE";
  }

  showLevelTransition(nextLevel) {
    if (!nextLevel) return;
    this.showNotification(
      "NEXT LEVEL",
      `Descending to Level ${nextLevel.id}: ${nextLevel.name}.`,
      "info",
      2600,
      3
    );
    document.getElementById("game-screen").classList.add("level-transitioning");
    document.getElementById("completion-level-name").textContent =
      `NEXT SECTOR · ${nextLevel.name.toUpperCase()}`;
    document.getElementById("completion-next").textContent =
      `DESCENDING TO LEVEL ${nextLevel.id} · ${nextLevel.name.toUpperCase()}`;
    document.getElementById("level-complete-overlay").classList.add("transition-out");
  }

  isLevelUnlocked(index) {
    return Number.isInteger(index) && index >= 0 && index < this.progress.highestUnlockedLevel;
  }

  showFinalVictoryScreen(summary) {
    const result = summary || {};
    document.getElementById("final-score").textContent = String(result.score || 0).padStart(4, "0");
    document.getElementById("final-moves-used").textContent = String(result.totalMovesUsed || 0).padStart(2, "0");
    document.getElementById("final-bonus-moves").textContent = String(result.totalBonusMovesEarned || 0).padStart(2, "0");
    document.getElementById("level-complete-overlay").hidden = true;
    this.show("victory");
  }

  showVictory(score, summary) {
    this.showFinalVictoryScreen(summary || { score });
  }

  toggleSound() {
    this.audio.setEnabled(!this.audio.enabled);
    this.syncSettings();
    if (this.audio.enabled) this.audio.playSoundEffect("button-click");
  }

  syncSettings() {
    const soundText = this.audio.enabled ? "SOUND ON" : "SOUND OFF";
    const soundToggle = document.getElementById("sound-toggle");
    soundToggle.textContent = soundText;
    soundToggle.setAttribute("aria-pressed", String(this.audio.enabled));
    const soundMenuButton = document.getElementById("sound-menu-button");
    soundMenuButton.querySelector(".menu-label").textContent = soundText;
    soundMenuButton.setAttribute("aria-pressed", String(this.audio.enabled));
    const music = document.getElementById("music-toggle");
    music.textContent = this.audio.musicEnabled ? "MUSIC ON" : "MUSIC OFF";
    music.setAttribute("aria-pressed", String(this.audio.musicEnabled));
    const animation = document.getElementById("animation-toggle");
    animation.textContent = this.animationEnabled ? "ANIMATION ON" : "ANIMATION OFF";
    animation.setAttribute("aria-pressed", String(this.animationEnabled));
    document.documentElement.classList.toggle("motion-off", !this.animationEnabled);
    this.updateAudioSettings();
  }

  updateAudioSettings() {
    const volume = Math.round(this.audio.masterVolume * 100);
    const slider = document.getElementById("master-volume");
    slider.value = String(volume);
    slider.setAttribute("aria-valuetext", `${volume}%`);
    document.getElementById("master-volume-value").textContent = `${volume}%`;
  }

  isMotionEnabled() {
    return this.animationEnabled;
  }

  dismissLoadingScreen() {
    const loadingScreen = document.getElementById("loading-screen");
    if (!loadingScreen) return;
    if (!this.isMotionEnabled() || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      loadingScreen.hidden = true;
      return;
    }
    requestAnimationFrame(() => {
      loadingScreen.classList.add("loading-screen-exit");
      window.setTimeout(() => {
        loadingScreen.hidden = true;
        loadingScreen.classList.remove("loading-screen-exit");
      }, 280);
    });
  }
}
