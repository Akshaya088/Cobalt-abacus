import { LEVELS, SCORING_RULES, validateLevelConfiguration } from "./levels.js";

export class Game {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.backgroundCanvas = document.createElement("canvas");
    this.backgroundCtx = this.backgroundCanvas.getContext("2d");
    this.backgroundCacheReady = false;
    this.backgroundCacheWidth = 0;
    this.backgroundCacheHeight = 0;
    this.callbacks = callbacks;
    this.levelIndex = 0;
    this.score = 0;
    this.levelScore = 0;
    this.levelExactMatches = 0;
    this.totalExactMatches = 0;
    this.runCompletedLevels = new Set();
    this.runSequence = 0;
    this.totalMovesUsed = 0;
    this.totalBonusMovesEarned = 0;
    this.levelBonusMovesEarned = 0;
    this.scoreAwards = new Set();
    this.lastColumnMatches = [];
    this.refundedColumns = new Set();
    this.bonusSequence = 0;
    this.lastBonusMoves = 0;
    this.matchEffects = [];
    this.matchParticleSeeds = Array.from({ length: 14 }, (_, index) => ({
      angle: (Math.PI * 2 * index) / 14,
      speed: 20 + (index % 4) * 7,
      size: 1.4 + (index % 3) * 0.45
    }));
    this.bonusEffect = null;
    this.invalidFeedback = null;
    this.paused = false;
    this.tutorialBlocked = false;
    this.finished = false;
    this.failed = false;
    this.beadY = [];
    this.beadX = [];
    this.boardLayoutCache = null;
    this.beadSpriteCache = new Map();
    this.drag = null;
    this.suppressClickUntil = 0;
    this.parallax = { x: 0, y: 0 };
    this.animationFrame = null;
    this.magneticConfig = null;
    this.magneticTimer = null;
    this.magneticTimerGeneration = 0;
    this.magneticDeadline = 0;
    this.magneticRemainingMs = 0;
    this.magneticNextAction = null;
    this.magneticSuspended = false;
    this.magneticStopped = false;
    this.magneticPhase = "disabled";
    this.magneticMessage = "";
    this.magneticPhaseStartedAt = 0;
    this.magneticPulse = 0.5;
    this.magneticParticles = [];
    this.transitioning = false;
    this.transitionTimer = null;
    this.transitionGeneration = 0;
    this.completionSummary = null;
    this.particles = Array.from({ length: 36 }, (_, index) => ({
      x: (index * 67 + 29) % 997 / 997,
      y: (index * 43 + 17) % 613 / 613,
      radius: 0.7 + (index % 4) * 0.35,
      speed: 0.00006 + (index % 5) * 0.000025,
      phase: index * 1.7
    }));
    this.animate = time => {
      this.animationFrame = null;
      if (this.paused || document.hidden || !this.canvas.getClientRects().length) return;
      this.draw(time);
      if (this.isMotionEnabled()) this.animationFrame = requestAnimationFrame(this.animate);
    };
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.canvas.addEventListener("click", event => this.handleCanvasClick(event));
    this.canvas.addEventListener("pointerdown", event => this.handlePointerDown(event));
    this.canvas.addEventListener("pointermove", event => {
      this.updateParallax(event);
      this.handlePointerMove(event);
    });
    this.canvas.addEventListener("pointerup", event => this.handlePointerUp(event));
    this.canvas.addEventListener("pointercancel", event => this.cancelPointerDrag(event));
    this.canvas.addEventListener("lostpointercapture", event => this.cancelPointerDrag(event));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.stopAnimation();
      else this.startAnimation();
    });
    this.resize();
    this.draw();
    this.startAnimation();
  }

  loadLevel(index, resetScore = false) {
    if (!Number.isInteger(index) || index < 0 || index >= LEVELS.length) {
      throw new RangeError(`Unknown level index: ${index}`);
    }
    validateLevelConfiguration(LEVELS[index]);
    this.clearProgressionTimer();
    this.resetMagneticTremors();
    this.tutorialBlocked = false;
    this.transitioning = false;
    this.completionSummary = null;
    const nextLevelIndex = index;
    if (resetScore) {
      this.runSequence += 1;
      this.score = 0;
      this.levelScore = 0;
      this.levelExactMatches = 0;
      this.totalExactMatches = 0;
      this.runCompletedLevels.clear();
      this.scoreAwards.clear();
      this.totalMovesUsed = 0;
      this.totalBonusMovesEarned = 0;
    }
    if (this.levelIndex !== nextLevelIndex) {
      this.levelScore = 0;
      this.levelExactMatches = 0;
    }
    this.levelIndex = nextLevelIndex;
    this.level = LEVELS[this.levelIndex];
    this.columns = this.level.columns.map((column, columnIndex) => {
      const columnId = `level-${this.level.id}-column-${columnIndex + 1}`;
      return {
        id: columnId,
        name: column.name,
        target: column.target,
        beads: column.values.map((value, rowIndex) => ({
          id: `${columnId}-bead-${rowIndex + 1}`,
          columnId,
          columnIndex,
          rowId: rowIndex,
          rowIndex,
          value,
          active: column.active[rowIndex],
          railOffset: 0,
          selected: false,
          disabled: false,
          currentPosition: { x: null, y: null, lane: column.active[rowIndex] ? "active" : "resting" },
          movementState: "idle",
          visualMoveAt: 0
        }))
      };
    });
    this.boardLayoutCache = null;
    this.beadSpriteCache.clear();
    this.matchEffects = this.columns.map(() => 0);
    this.bonusEffect = null;
    this.invalidFeedback = null;
    this.initializeMoveBudget();
    this.resetLevelProgress();
    const selected = this.getBeads()[this.selectedIndex];
    this.message = `BEAD SELECTED · Column ${this.columns[selected.columnIndex].name}, row ${selected.rowIndex + 1} · value ${selected.value}. Use LEFT/RIGHT to slide, PUSH to toggle, and FORWARD/BACK to navigate rows.`;
    this.initializeMagneticTremors();
    this.draw();
    this.emit();
    this.startAnimation();
  }

  resetLevelProgress() {
    this.selectedIndex = 0;
    this.resetPauseState();
    this.finished = false;
    this.failed = false;
    this.transitioning = false;
    this.completionSummary = null;
    this.beadY = [];
    this.beadX = [];
    this.drag = null;
    this.lastColumnMatches = this.calculateAllColumnSums().map((sum, columnIndex) =>
      sum === this.columns[columnIndex].target
    );
    this.syncBeadStates();
  }

  resetPauseState() {
    this.paused = false;
    if (this.magneticSuspended) this.resumeMagneticTremors();
  }

  clearProgressionTimer() {
    if (this.transitionTimer !== null) window.clearTimeout(this.transitionTimer);
    this.transitionTimer = null;
    this.transitionGeneration += 1;
  }

  scheduleProgressionTimer(callback, delay) {
    this.clearProgressionTimer();
    const generation = this.transitionGeneration;
    this.transitionTimer = window.setTimeout(() => {
      if (generation !== this.transitionGeneration) return;
      this.transitionTimer = null;
      callback();
    }, delay);
  }

  initializeMoveBudget() {
    this.startingMoves = this.level.moves;
    this.maxMoves = this.level.maxMoves === undefined ? this.startingMoves : this.level.maxMoves;
    if (!Number.isInteger(this.startingMoves) || this.startingMoves < 1) {
      throw new RangeError(`Invalid starting move budget for Level ${this.level.id}.`);
    }
    if (!Number.isInteger(this.maxMoves) || this.maxMoves < this.startingMoves) {
      throw new RangeError(`Invalid maximum move limit for Level ${this.level.id}.`);
    }
    if (!Number.isInteger(this.level.exactMatchBonusMoves) || this.level.exactMatchBonusMoves < 0) {
      throw new RangeError(`Invalid exact-match bonus for Level ${this.level.id}.`);
    }
    this.resetMoveCounter();
  }

  resetMoveCounter() {
    this.moves = this.startingMoves;
    this.movesUsed = 0;
    this.levelBonusMovesEarned = 0;
    this.refundedColumns.clear();
    this.lastBonusMoves = 0;
  }

  canMakeMove() {
    return this.canPlay() && this.moves > 0;
  }

  consumeMove() {
    if (!this.canMakeMove()) return false;
    this.moves -= 1;
    this.movesUsed += 1;
    this.totalMovesUsed += 1;
    return true;
  }

  refundBonusMoves(columnIndex) {
    const column = this.columns[columnIndex];
    if (!column) throw new RangeError(`Unknown column index: ${columnIndex}`);
    const refundKey = `${this.level.id}:${column.name}`;
    if (!this.checkColumnMatch(columnIndex) || this.refundedColumns.has(refundKey)) return 0;

    this.refundedColumns.add(refundKey);
    const refund = Math.min(this.level.exactMatchBonusMoves, Math.max(0, this.maxMoves - this.moves));
    this.moves += refund;
    this.lastBonusMoves = refund;
    this.levelBonusMovesEarned += refund;
    this.totalBonusMovesEarned += refund;
    if (refund > 0) this.bonusSequence += 1;
    return refund;
  }

  resetMagneticTremors() {
    if (this.magneticTimer !== null) window.clearTimeout(this.magneticTimer);
    this.magneticTimerGeneration += 1;
    this.magneticConfig = null;
    this.magneticTimer = null;
    this.magneticDeadline = 0;
    this.magneticRemainingMs = 0;
    this.magneticNextAction = null;
    this.magneticSuspended = false;
    this.magneticStopped = false;
    this.magneticPhase = "disabled";
    this.magneticMessage = "";
    this.magneticPhaseStartedAt = 0;
    this.magneticPulse = 0.5;
    this.magneticParticles = [];
  }

  initializeMagneticTremors() {
    const config = this.level.magneticTremors || { enabled: false, difficulty: "none", intensity: 0 };
    this.magneticConfig = config;
    if (!config.enabled) {
      this.magneticPhase = "disabled";
      return;
    }

    const durations = [
      config.initialDelayMs,
      config.intervalMinMs,
      config.intervalMaxMs,
      config.warningDurationMs,
      config.activeDurationMs,
      config.stabilizedDurationMs
    ];
    if (durations.some(duration => !Number.isInteger(duration) || duration < 1)
      || config.intervalMaxMs < config.intervalMinMs
      || !Number.isFinite(config.intensity) || config.intensity < 0 || config.intensity > 1
      || !Number.isFinite(config.shakePixels) || config.shakePixels < 0
      || !Number.isInteger(config.particleCount) || config.particleCount < 0) {
      throw new RangeError(`Invalid magnetic tremor configuration for Level ${this.level.id}.`);
    }

    this.magneticPhase = "detected";
    this.magneticMessage = "MAGNETIC ENERGY DETECTED!";
    this.magneticPhaseStartedAt = performance.now();
    this.magneticParticles = Array.from({ length: config.particleCount }, (_, index) => ({
      phase: index * 2.399 + Math.random() * 0.4,
      radius: 1 + (index % 3) * 0.65,
      columnIndex: index % this.columns.length,
      side: index % 2 === 0 ? -1 : 1
    }));
    this.scheduleMagneticTremor(config.initialDelayMs);
  }

  scheduleMagneticTremor(delayMs = null) {
    if (!this.isMagneticTremorEligible()) return;
    const delay = delayMs === null
      ? this.magneticConfig.intervalMinMs
        + Math.floor(Math.random() * (this.magneticConfig.intervalMaxMs - this.magneticConfig.intervalMinMs + 1))
      : delayMs;
    if (this.magneticPhase !== "detected") {
      this.magneticPhase = "waiting";
      this.magneticMessage = "";
    }
    this.setMagneticTimer(delay, "warn");
  }

  setMagneticTimer(delayMs, action) {
    if (!this.isMagneticTremorEligible()) return;
    if (this.magneticTimer !== null) window.clearTimeout(this.magneticTimer);
    const delay = Math.max(0, delayMs);
    const generation = ++this.magneticTimerGeneration;
    this.magneticNextAction = action;
    this.magneticRemainingMs = delay;
    this.magneticDeadline = Date.now() + delay;
    this.magneticTimer = window.setTimeout(() => {
      if (generation !== this.magneticTimerGeneration) return;
      this.magneticTimer = null;
      this.magneticDeadline = 0;
      this.magneticRemainingMs = 0;
      this.magneticNextAction = null;
      if (!this.isMagneticTremorEligible()) return;
      if (action === "warn") this.showMagneticWarning();
      else if (action === "start") this.startMagneticTremor();
      else if (action === "end") this.endMagneticTremor();
      else if (action === "schedule") {
        this.scheduleMagneticTremor();
        this.draw();
        this.emit();
      }
    }, delay);
  }

  showMagneticWarning() {
    if (!this.isMagneticTremorEligible() || this.magneticPhase === "active") return;
    this.magneticPhase = "warning";
    this.magneticMessage = "TREMOR APPROACHING!";
    this.magneticPhaseStartedAt = performance.now();
    this.playSoundEffect("magnetic-warning");
    this.setMagneticTimer(this.magneticConfig.warningDurationMs, "start");
    this.draw();
    this.emit();
  }

  startMagneticTremor() {
    if (!this.isMagneticTremorEligible() || this.magneticPhase !== "warning") return;
    this.cancelActiveDragForTremor();
    this.magneticPhase = "active";
    this.magneticMessage = "MAGNETIC TREMOR ACTIVE!";
    this.magneticPhaseStartedAt = performance.now();
    this.magneticPulse = 0.5;
    this.playSoundEffect("magnetic-activation");
    this.setMagneticTimer(this.magneticConfig.activeDurationMs, "end");
    this.draw();
    this.emit();
  }

  cancelActiveDragForTremor() {
    this.cancelActiveDrag();
  }

  cancelActiveDrag() {
    if (!this.drag) return;
    const drag = this.drag;
    const bead = this.getBeads()[drag.beadIndex];
    this.drag = null;
    if (this.canvas.hasPointerCapture(drag.pointerId)) this.canvas.releasePointerCapture(drag.pointerId);
    if (!bead) return;
    const layout = this.getBoardLayout();
    const index = drag.beadIndex;
    const targetX = layout.centers[bead.columnIndex] + bead.railOffset;
    const targetY = layout.rowsTop + bead.rowIndex * layout.rowSpacing
      + (bead.active ? -layout.beadOffset : layout.beadOffset);
    this.beadX[index] = targetX;
    this.beadY[index] = targetY;
    bead.currentPosition.x = targetX;
    bead.currentPosition.y = targetY;
    bead.movementState = "idle";
    this.suppressClickUntil = performance.now() + 500;
  }

  updateMagneticTremor(time) {
    if (this.paused || this.magneticPhase !== "active" || !this.isMotionEnabled()) {
      this.magneticPulse = 0.5;
      return;
    }
    this.magneticPulse = 0.5 + 0.5 * Math.sin((time - this.magneticPhaseStartedAt) * 0.045);
  }

  endMagneticTremor() {
    if (!this.isMagneticTremorEligible() || this.magneticPhase !== "active") return;
    this.magneticPhase = "stabilized";
    this.magneticMessage = "SYSTEM STABILIZED!";
    this.magneticPhaseStartedAt = performance.now();
    this.setMagneticTimer(this.magneticConfig.stabilizedDurationMs, "schedule");
    this.draw();
    this.emit();
  }

  drawMagneticEffects(ctx, time) {
    const config = this.magneticConfig;
    if (!config || !config.enabled || this.paused || this.finished || this.failed) return;
    if (!["detected", "warning", "active", "stabilized"].includes(this.magneticPhase)) return;

    const stabilizedProgress = this.magneticPhase === "stabilized"
      ? Math.min(1, Math.max(0, (time - this.magneticPhaseStartedAt) / this.magneticConfig.stabilizedDurationMs))
      : 0;
    const phaseStrength = this.magneticPhase === "active"
      ? 0.62 + this.magneticPulse * 0.38
      : (this.magneticPhase === "warning"
        ? 0.3
        : (this.magneticPhase === "stabilized" ? 0.2 * (1 - stabilizedProgress) : 0.16));
    const strength = config.intensity * phaseStrength;
    const layout = this.getBoardLayout();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineWidth = 1 + strength;
    ctx.strokeStyle = `rgba(74, 226, 255, ${0.14 + strength * 0.35})`;
    ctx.shadowColor = "#33d8ff";
    ctx.shadowBlur = this.width < 600 ? 3 + strength * 5 : 3 + strength * 12;

    this.columns.forEach((column, columnIndex) => {
      const cellLeft = layout.innerLeft + columnIndex * layout.columnWidth;
      ctx.strokeRect(
        cellLeft + 3,
        layout.top + 5,
        layout.columnWidth - 6,
        layout.bottom - layout.top - 10
      );
      for (const side of [-1, 1]) {
        const edgeX = side < 0 ? cellLeft + 7 : cellLeft + layout.columnWidth - 7;
        ctx.beginPath();
        for (let step = 0; step <= 12; step += 1) {
          const progress = step / 12;
          const y = layout.rowsTop - 8 + progress * (layout.rowSpacing * Math.max(1, layout.maxRows - 1) + 16);
          const wave = this.isMotionEnabled() && this.magneticPhase === "active"
            ? Math.sin(time * 0.018 + progress * 12 + columnIndex) * strength * 3
            : 0;
          if (step === 0) ctx.moveTo(edgeX + wave, y);
          else ctx.lineTo(edgeX + wave, y);
        }
        ctx.stroke();
      }
    });

    const mobileScale = this.width < 600 ? 0.6 : 1;
    const visibleParticles = Math.ceil(config.particleCount * (this.magneticPhase === "active" ? 1 : 0.45) * mobileScale);
    for (let index = 0; index < visibleParticles; index += 1) {
      const particle = this.magneticParticles[index];
      if (!particle) continue;
      const columnWidth = layout.columnWidth;
      const centerX = layout.centers[particle.columnIndex];
      const drift = this.isMotionEnabled() && this.magneticPhase === "active"
        ? Math.sin(time * 0.006 + particle.phase) * columnWidth * 0.04 * config.intensity
        : 0;
      const edgeX = centerX + particle.side * columnWidth * 0.42;
      const rowSpan = Math.max(1, layout.maxRows - 1) * layout.rowSpacing;
      const y = layout.rowsTop + ((particle.phase * 17 + (this.magneticPhase === "active" ? time * 0.012 : 0)) % Math.max(1, rowSpan));
      ctx.beginPath();
      ctx.arc(edgeX + drift, y, particle.radius * (1 + strength * 0.45), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(132, 250, 255, ${0.18 + strength * 0.55})`;
      ctx.fill();
    }
    ctx.restore();
  }

  pauseMagneticTremors() {
    if (!this.magneticConfig || !this.magneticConfig.enabled || this.magneticStopped) return;
    this.magneticSuspended = true;
    if (this.magneticTimer !== null) {
      this.magneticRemainingMs = Math.max(0, this.magneticDeadline - Date.now());
      window.clearTimeout(this.magneticTimer);
      this.magneticTimer = null;
      this.magneticDeadline = 0;
      this.magneticTimerGeneration += 1;
    }
  }

  resumeMagneticTremors() {
    if (!this.magneticSuspended || this.magneticStopped) return;
    this.magneticSuspended = false;
    if (this.magneticNextAction !== null) {
      this.setMagneticTimer(this.magneticRemainingMs, this.magneticNextAction);
    }
  }

  stopMagneticTremors() {
    if (this.magneticTimer !== null) window.clearTimeout(this.magneticTimer);
    this.magneticTimerGeneration += 1;
    this.magneticTimer = null;
    this.magneticDeadline = 0;
    this.magneticRemainingMs = 0;
    this.magneticNextAction = null;
    this.magneticSuspended = false;
    this.magneticStopped = true;
    this.magneticPhase = "stopped";
    this.magneticMessage = "";
  }

  isMagneticTremorEligible() {
    return Boolean(
      this.magneticConfig
      && this.magneticConfig.enabled
      && !this.magneticSuspended
      && !this.magneticStopped
      && !this.paused
      && !this.finished
      && !this.failed
    );
  }

  isMagneticTremorActive() {
    return this.magneticPhase === "active" && !this.paused && !this.finished && !this.failed;
  }

  calculateColumnSum(columnIndex) {
    const column = this.columns[columnIndex];
    if (!column) throw new RangeError(`Unknown column index: ${columnIndex}`);
    return column.beads.reduce((sum, bead) => sum + (bead.active ? bead.value : 0), 0);
  }

  calculateAllColumnSums() {
    return this.columns.map((_, columnIndex) => this.calculateColumnSum(columnIndex));
  }

  checkColumnMatch(columnIndex) {
    const column = this.columns[columnIndex];
    if (!column) throw new RangeError(`Unknown column index: ${columnIndex}`);
    return this.calculateColumnSum(columnIndex) === column.target;
  }

  checkLevelCompletion() {
    return Boolean(
      this.columns
      && this.columns.length > 0
      && !this.paused
      && !this.failed
      && !this.isMagneticTremorActive()
      && this.columns.every((_, columnIndex) => this.checkColumnMatch(columnIndex))
    );
  }

  calculateEfficiencyBonus(movesRemaining = this.moves) {
    if (!Number.isFinite(movesRemaining)) throw new RangeError("Remaining moves must be a finite number.");
    return Math.max(0, Math.floor(movesRemaining) - SCORING_RULES.efficiencyMoveThreshold)
      * SCORING_RULES.efficiencyPointsPerMove;
  }

  calculateLevelScore(movesRemaining = this.moves, expeditionComplete = false) {
    return SCORING_RULES.levelCompletionPoints
      + this.calculateEfficiencyBonus(movesRemaining)
      + (expeditionComplete ? SCORING_RULES.finalCompletionPoints : 0);
  }

  updateTotalScore(pointsAwarded) {
    if (!Number.isFinite(pointsAwarded) || pointsAwarded < 0) {
      throw new RangeError("Awarded score must be a non-negative finite number.");
    }
    this.score += pointsAwarded;
    this.levelScore += pointsAwarded;
  }

  applyHintPenalty(points) {
    if (!Number.isFinite(points) || points < 0) {
      throw new RangeError("Hint penalty must be a non-negative finite number.");
    }
    if (this.finished || this.failed || this.transitioning) return 0;
    const penalty = Math.min(points, this.score);
    if (penalty === 0) return 0;
    this.score = Math.max(0, this.score - penalty);
    this.levelScore = Math.max(0, this.levelScore - penalty);
    this.message = `HINT USED · -${penalty} POINTS. No moves were spent.`;
    this.emit();
    return penalty;
  }

  updateScore(levelCompleted = false, expeditionComplete = false) {
    const sums = this.calculateAllColumnSums();
    let pointsAwarded = 0;
    sums.forEach((sum, columnIndex) => {
      const column = this.columns[columnIndex];
      const matched = sum === column.target;
      const awardKey = `${this.level.id}:column:${column.name}`;
      if (matched && !this.lastColumnMatches[columnIndex] && !this.scoreAwards.has(awardKey)) {
        this.scoreAwards.add(awardKey);
        pointsAwarded += SCORING_RULES.columnMatchPoints;
        this.levelExactMatches += 1;
        this.totalExactMatches += 1;
      }
      this.lastColumnMatches[columnIndex] = matched;
    });

    const completionKey = `${this.level.id}:completion`;
    if (levelCompleted && this.checkLevelCompletion() && !this.scoreAwards.has(completionKey)) {
      this.scoreAwards.add(completionKey);
      pointsAwarded += this.calculateLevelScore(this.moves, expeditionComplete);
    }
    this.updateTotalScore(pointsAwarded);
    return pointsAwarded;
  }

  get columnSums() {
    return this.calculateAllColumnSums();
  }

  get sum() {
    return this.columnSums.reduce((total, value) => total + value, 0);
  }

  get allColumnsCorrect() {
    return this.checkLevelCompletion();
  }

  getBeads() {
    return this.columns.flatMap(column => column.beads);
  }

  playSoundEffect(soundName) {
    if (this.callbacks.onSoundEffect) this.callbacks.onSoundEffect(soundName);
  }

  triggerMatchEffect(columnIndex) {
    this.matchEffects[columnIndex] = performance.now();
  }

  triggerBonusEffect(columnIndex, moves) {
    this.bonusEffect = { columnIndex, moves, startedAt: performance.now() };
  }

  triggerInvalidMove(bead) {
    this.invalidFeedback = { beadId: bead.id, startedAt: performance.now() };
  }

  animateBeadMovement(bead, time) {
    if (!this.isMotionEnabled() || !bead.visualMoveAt) {
      bead.visualMoveAt = 0;
      return 0;
    }
    const elapsed = time - bead.visualMoveAt - 120;
    if (elapsed < 0) return 0;
    const progress = elapsed / 320;
    if (progress >= 1) {
      bead.visualMoveAt = 0;
      return 0;
    }
    return -Math.sin(Math.max(0, progress) * Math.PI) * Math.exp(-progress * 2.4) * 5;
  }

  syncBeadStates() {
    if (!this.columns) return;
    this.getBeads().forEach((bead, index) => {
      bead.selected = index === this.selectedIndex;
      bead.disabled = !this.canPlay();
    });
  }

  emit() {
    this.syncBeadStates();
    if (this.callbacks.onUpdate) this.callbacks.onUpdate(this.getState());
  }

  getState() {
    const selected = this.getBeads()[this.selectedIndex] || null;
    const selectedColumn = selected ? this.columns[selected.columnIndex] : null;
    const layout = this.width && this.height ? this.getBoardLayout() : null;
    const maxOffset = layout ? Math.max(0, (layout.columnWidth - layout.beadWidth) / 2 - 2) : Infinity;
    const selectedSum = selected ? this.columnSums[selected.columnIndex] : 0;
    const canControl = this.canPlay() && Boolean(selected);
    return {
      level: this.level,
      levelIndex: this.levelIndex,
      levelCount: LEVELS.length,
      selectedIndex: this.selectedIndex,
      selectedBeadId: selected ? selected.id : null,
      selectedColumn: selected ? this.columns[selected.columnIndex].name : null,
      selectedRow: selected ? selected.rowId : null,
      availableActions: {
        left: canControl && this.moves > 0 && selected.railOffset > -maxOffset + 1,
        right: canControl && this.moves > 0 && selected.railOffset < maxOffset - 1,
        push: canControl && this.moves > 0 && (selected.active || selectedSum + selected.value <= selectedColumn.target),
        forward: canControl && selected.rowIndex < selectedColumn.beads.length - 1,
        back: canControl && selected.rowIndex > 0,
        check: canControl,
        restart: !this.finished && !this.paused,
        pause: !this.finished && !this.failed
      },
      beads: this.getBeads().map(bead => ({
        id: bead.id,
        columnId: bead.columnId,
        columnIndex: bead.columnIndex,
        rowId: bead.rowId,
        value: bead.value,
        active: bead.active,
        railOffset: bead.railOffset,
        selected: bead.selected,
        disabled: bead.disabled,
        currentPosition: { ...bead.currentPosition },
        movementState: bead.movementState
      })),
      columns: this.columns.map((column, index) => {
        const sum = this.calculateColumnSum(index);
        const matched = sum === column.target;
        return {
          name: column.name,
          target: column.target,
          sum,
          matched,
          status: matched ? "MATCHED" : "NOT MATCHED"
        };
      }),
      sum: this.sum,
      levelScore: this.levelScore,
      levelExactMatches: this.levelExactMatches,
      totalExactMatches: this.totalExactMatches,
      levelsCompleted: this.runCompletedLevels.size,
      moves: this.moves,
      movesRemaining: this.moves,
      startingMoves: this.startingMoves,
      maxMoves: this.maxMoves,
      movesUsed: this.movesUsed,
      totalMovesUsed: this.totalMovesUsed,
      levelBonusMovesEarned: this.levelBonusMovesEarned,
      totalBonusMovesEarned: this.totalBonusMovesEarned,
      bonusSequence: this.bonusSequence,
      lastBonusMoves: this.lastBonusMoves,
      score: this.score,
      transitioning: this.transitioning,
      completionSummary: this.completionSummary,
      magneticTremor: {
        enabled: Boolean(this.magneticConfig && this.magneticConfig.enabled),
        difficulty: this.magneticConfig ? this.magneticConfig.difficulty : "none",
        phase: this.paused && this.magneticConfig && this.magneticConfig.enabled ? "paused" : this.magneticPhase,
        message: this.paused || this.finished || this.failed ? "" : this.magneticMessage,
        intensity: this.magneticConfig ? this.magneticConfig.intensity : 0,
        active: this.isMagneticTremorActive()
      },
      status: this.paused
        ? "PAUSED"
        : (this.finished
          ? "COMPLETE"
          : (this.failed ? "FAILED" : (this.isMagneticTremorActive() ? "TREMOR ACTIVE" : "IN PROGRESS"))),
      message: this.message
    };
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      this.stopAnimation();
      return;
    }
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (rect.width === this.width && rect.height === this.height && ratio === this.pixelRatio) {
      this.startAnimation();
      return;
    }
    if (this.drag) this.cancelActiveDrag();
    this.canvas.width = Math.round(rect.width * ratio);
    this.canvas.height = Math.round(rect.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.width = rect.width;
    this.height = rect.height;
    this.pixelRatio = ratio;
    this.boardLayoutCache = null;
    this.beadSpriteCache.clear();
    this.beadY = [];
    this.beadX = [];
    if (this.columns) {
      this.columns.forEach(column => column.beads.forEach(bead => {
        bead.currentPosition.x = null;
        bead.currentPosition.y = null;
        bead.movementState = "idle";
      }));
    }
    this.draw();
    if (this.level) this.emit();
    this.startAnimation();
  }

  startAnimation() {
    if (!this.paused && this.animationFrame === null && !document.hidden && this.canvas.getClientRects().length) {
      this.animationFrame = requestAnimationFrame(this.animate);
    }
  }

  stopAnimation() {
    if (this.animationFrame !== null) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
  }

  updateParallax(event) {
    if (!this.width || !this.height || !this.isMotionEnabled()) return;
    const bounds = this.canvas.getBoundingClientRect();
    this.parallax.x = ((event.clientX - bounds.left) / bounds.width - .5) * 2;
    this.parallax.y = ((event.clientY - bounds.top) / bounds.height - .5) * 2;
  }

  isMotionEnabled() {
    return !this.callbacks.motionEnabled || this.callbacks.motionEnabled();
  }

  select(delta) {
    if (!this.canPlay()) return;
    const beadCount = this.getBeads().length;
    this.selectedIndex = (this.selectedIndex + delta + beadCount) % beadCount;
    const bead = this.getBeads()[this.selectedIndex];
    this.message = `BEAD SELECTED · Column ${this.columns[bead.columnIndex].name}, row ${bead.rowIndex + 1} · value ${bead.value}.`;
    this.playSoundEffect("bead-select");
    this.emit();
    this.draw();
  }

  selectAt(index, label = "BEAD SELECTED") {
    if (!this.canPlay() || index < 0 || index >= this.getBeads().length) return;
    this.selectedIndex = index;
    const bead = this.getBeads()[index];
    this.message = `${label} · Column ${this.columns[bead.columnIndex].name}, row ${bead.rowIndex + 1} · value ${bead.value}.`;
    this.playSoundEffect("bead-select");
    this.emit();
    this.draw();
  }

  moveSelectedHorizontally(direction) {
    if (!this.canMakeMove()) return false;
    const bead = this.getBeads()[this.selectedIndex];
    const layout = this.getBoardLayout();
    const maxOffset = Math.max(0, (layout.columnWidth - layout.beadWidth) / 2 - 2);
    if (maxOffset <= 1) {
      this.message = "INVALID POSITION · There is no room to move this bead farther on its rail.";
      this.triggerInvalidMove(bead);
      this.playSoundEffect("invalid-movement");
      this.emit();
      this.draw();
      return false;
    }
    const step = Math.min(14, maxOffset);
    const nextOffset = Math.max(-maxOffset, Math.min(maxOffset, bead.railOffset + step * Math.sign(direction)));
    if (Math.abs(nextOffset - bead.railOffset) <= 1) {
      this.message = `INVALID POSITION · Bead is at the ${direction < 0 ? "left" : "right"} end of its rail.`;
      this.triggerInvalidMove(bead);
      this.playSoundEffect("invalid-movement");
      this.emit();
      this.draw();
      return false;
    }
    return this.moveSelectedTo(bead.active, nextOffset, "slide");
  }

  navigateRow(direction) {
    if (!this.canPlay()) return false;
    const bead = this.getBeads()[this.selectedIndex];
    const column = this.columns[bead.columnIndex];
    const rowIndex = bead.rowIndex + Math.sign(direction);
    if (rowIndex < 0 || rowIndex >= column.beads.length) {
      this.message = `INVALID POSITION · No ${direction < 0 ? "previous" : "next"} row in Column ${column.name}.`;
      this.emit();
      this.draw();
      return false;
    }
    const index = this.getBeads().findIndex(candidate =>
      candidate.columnIndex === bead.columnIndex && candidate.rowIndex === rowIndex
    );
    this.selectAt(index, "ROW NAVIGATED · BEAD SELECTED");
    return true;
  }

  toggleSelected() {
    const bead = this.getBeads()[this.selectedIndex];
    if (bead) this.moveSelectedTo(!bead.active, null, "push");
  }

  setSelected(active) {
    this.moveSelectedTo(active, null, "push");
  }

  moveSelectedTo(active, railOffset = null, source = "control") {
    if (!this.canMakeMove()) return false;
    const bead = this.getBeads()[this.selectedIndex];
    const column = this.columns[bead.columnIndex];
    const currentColumnSum = this.calculateColumnSum(bead.columnIndex);
    const wasMatched = this.checkColumnMatch(bead.columnIndex);
    const nextOffset = railOffset === null ? bead.railOffset : railOffset;
    const layout = this.getBoardLayout();
    const maxOffset = Math.max(0, (layout.columnWidth - layout.beadWidth) / 2 - 2);
    const positionChanged = Math.abs(nextOffset - bead.railOffset) > 1;
    if (nextOffset < -maxOffset - 1 || nextOffset > maxOffset + 1) {
      this.message = `INVALID POSITION · Bead must stay inside Column ${column.name}.`;
      this.triggerInvalidMove(bead);
      this.playSoundEffect("invalid-movement");
      this.emit();
      this.draw();
      return false;
    }
    if (bead.active === active && !positionChanged) {
      this.message = "INVALID POSITION · Bead did not reach a new position. No move used.";
      this.triggerInvalidMove(bead);
      this.playSoundEffect("invalid-movement");
      this.emit();
      this.draw();
      return false;
    }
    const nextColumnSum = currentColumnSum + (bead.active === active ? 0 : (active ? bead.value : -bead.value));
    if (!bead.active && active && nextColumnSum > column.target) {
      this.message = `INVALID POSITION · Moving this bead would exceed Column ${column.name}'s target of ${column.target}.`;
      this.triggerInvalidMove(bead);
      this.playSoundEffect("invalid-movement");
      this.emit();
      this.draw();
      return false;
    }
    if (!this.consumeMove()) return false;

    bead.active = active;
    bead.railOffset = nextOffset;
    bead.currentPosition.lane = active ? "active" : "resting";
    bead.movementState = "moving";
    bead.visualMoveAt = performance.now();
    this.playSoundEffect(source === "push" ? "bead-push" : "bead-move");
    this.lastBonusMoves = 0;
    const scoreAwarded = this.updateScore();
    const matched = this.checkColumnMatch(bead.columnIndex);
    const refunded = !wasMatched && matched ? this.refundBonusMoves(bead.columnIndex) : 0;
    if (!wasMatched && matched) {
      this.triggerMatchEffect(bead.columnIndex);
      this.playSoundEffect("column-match");
    }
    if (refunded > 0) {
      this.triggerBonusEffect(bead.columnIndex, refunded);
      this.playSoundEffect("bonus-refund");
    }
    if (this.checkMoveLimit()) {
      return true;
    }

    if (!wasMatched && matched) {
      this.message = `TARGET REACHED · COLUMN MATCHED · Column ${column.name} is balanced at ${column.target}.${refunded ? ` EXACT MATCH! +${refunded} BONUS MOVES.` : ""}`;
    } else if (matched) {
      this.message = `MOVE SUCCESSFUL · Column ${column.name} remains matched at ${column.target}.`;
    } else {
      this.message = `MOVE SUCCESSFUL · Column ${column.name}: ${this.calculateColumnSum(bead.columnIndex)}/${column.target}.`;
    }
    if (scoreAwarded > 0) this.message += ` +${scoreAwarded} points.`;
    if (this.allColumnsCorrect && !this.failed) this.message += " All column targets reached. CHECK GOAL to complete.";
    this.message += ` Moves remaining: ${this.moves}.`;
    this.draw();
    this.emit();
    return true;
  }

  checkMoveLimit() {
    if (this.moves > 0) return false;
    if (this.checkLevelCompletion()) {
      this.completeCurrentLevel();
      return true;
    }
    this.handleOutOfMoves();
    return true;
  }

  handleOutOfMoves() {
    if (this.checkLevelCompletion()) return false;
    this.stopMagneticTremors();
    this.moves = 0;
    this.failed = true;
    this.message = `OUT OF MOVES! Final score: ${this.score}. Restart the level or return home.`;
    this.playSoundEffect("game-over");
    this.draw();
    this.emit();
    return true;
  }

  checkGoal() {
    if (!this.canPlay()) return false;
    const sums = this.calculateAllColumnSums();
    if (!this.checkLevelCompletion()) {
      const matched = [];
      const needsAdjustment = [];
      this.columns.forEach((column, index) => {
        const detail = `Column ${column.name} (${sums[index]}/${column.target})`;
        (this.checkColumnMatch(index) ? matched : needsAdjustment).push(detail);
      });
      this.message = `GOAL CHECK · MATCHED: ${matched.join(", ") || "NONE"} · NEEDS ADJUSTMENT: ${needsAdjustment.join(", ")}.`;
      this.emit();
      return false;
    }
    return this.completeCurrentLevel();
  }

  getRunSummary() {
    return {
      score: this.score,
      totalMovesUsed: this.totalMovesUsed,
      totalBonusMovesEarned: this.totalBonusMovesEarned,
      totalExactMatches: this.totalExactMatches,
      levelsCompleted: this.runCompletedLevels.size
    };
  }

  completeCurrentLevel() {
    if (
      this.finished
      || this.transitioning
      || this.paused
      || this.failed
      || this.isMagneticTremorActive()
      || !this.checkLevelCompletion()
    ) return false;

    this.stopMagneticTremors();
    this.finished = true;
    this.transitioning = true;
    this.runCompletedLevels.add(this.level.id);
    const expeditionComplete = this.runCompletedLevels.size === LEVELS.length;
    const efficiencyBonus = this.calculateEfficiencyBonus(this.moves);
    const finalCompletionBonus = expeditionComplete ? SCORING_RULES.finalCompletionPoints : 0;
    const pointsAwarded = this.updateScore(true, expeditionComplete);
    const completedIndex = this.levelIndex;
    const nextLevel = LEVELS[completedIndex + 1] || null;
    this.completionSummary = {
      levelId: this.level.id,
      levelName: this.level.name,
      completionId: `${this.runSequence}:${this.level.id}`,
      score: this.score,
      levelScore: this.levelScore,
      pointsAwarded,
      efficiencyBonus,
      finalCompletionBonus,
      movesUsed: this.movesUsed,
      movesRemaining: this.moves,
      bonusMovesEarned: this.levelBonusMovesEarned,
      totalMovesUsed: this.totalMovesUsed,
      totalBonusMovesEarned: this.totalBonusMovesEarned,
      totalExactMatches: this.totalExactMatches,
      levelsCompleted: this.runCompletedLevels.size,
      nextLevel,
      isFinalLevel: nextLevel === null
    };
    this.message = `LEVEL COMPLETED! All column targets balanced. +${pointsAwarded} points awarded.`;
    this.playSoundEffect("level-completion");
    this.emit();
    this.draw();
    if (this.callbacks.onLevelComplete) this.callbacks.onLevelComplete(nextLevel, this.completionSummary);
    this.scheduleProgressionTimer(() => this.transitionToNextLevel(), 2000);
    return true;
  }

  completeLevel() {
    return this.completeCurrentLevel();
  }

  transitionToNextLevel() {
    if (!this.finished || !this.transitioning || this.transitionTimer !== null || this.failed || this.paused) return false;
    const nextLevel = LEVELS[this.levelIndex + 1];
    if (!nextLevel) return this.loadNextLevel();
    if (this.callbacks.onLevelTransition) this.callbacks.onLevelTransition(nextLevel);
    this.scheduleProgressionTimer(() => this.loadNextLevel(), 380);
    return true;
  }

  loadNextLevel() {
    if (!this.finished || !this.transitioning || this.failed || this.paused) return false;
    if (this.levelIndex >= LEVELS.length - 1) {
      this.transitioning = false;
      this.playSoundEffect("final-victory");
      if (this.callbacks.onVictory) this.callbacks.onVictory(this.score, this.getRunSummary());
      return true;
    }
    this.loadLevel(this.levelIndex + 1);
    return true;
  }

  restartCurrentLevel() {
    if (this.finished || this.transitioning) return false;
    this.loadLevel(this.levelIndex);
    return true;
  }

  restart() {
    return this.restartCurrentLevel();
  }

  pauseGame() {
    if (this.paused || this.finished || this.failed || this.transitioning) return false;
    this.cancelActiveDrag();
    this.pauseMagneticTremors();
    this.paused = true;
    this.message = "Expedition paused.";
    this.stopAnimation();
    this.draw();
    this.emit();
    return true;
  }

  resumeGame() {
    if (!this.paused || this.finished || this.failed || this.transitioning) return false;
    this.paused = false;
    this.resumeMagneticTremors();
    this.message = "Back to the abacus.";
    this.draw();
    this.emit();
    this.startAnimation();
    return true;
  }

  togglePause() {
    return this.paused ? this.resumeGame() : this.pauseGame();
  }

  canPlay() {
    return Boolean(
      this.level
      && this.columns
      && this.getBeads()[this.selectedIndex]
      && !this.paused
      && !this.finished
      && !this.failed
      && !this.isMagneticTremorActive()
    );
  }

  getCanvasPoint(event) {
    const bounds = this.canvas.getBoundingClientRect();
    return {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top
    };
  }

  getBeadAt(x, y, layout = this.getBoardLayout()) {
    if (x < layout.innerLeft || x > layout.innerRight) return null;
    const columnIndex = Math.min(layout.columnCount - 1, Math.floor((x - layout.innerLeft) / layout.columnWidth));
    const column = this.columns[columnIndex];
    if (!column) return null;
    const rowIndex = Math.round((y - layout.rowsTop) / layout.rowSpacing);
    if (rowIndex < 0 || rowIndex >= column.beads.length) return null;
    const bead = column.beads[rowIndex];
    const beadIndex = this.getBeads().findIndex(current => current.id === bead.id);
    const centerX = bead.currentPosition.x ?? layout.centers[columnIndex] + bead.railOffset;
    const centerY = this.getBeadY(beadIndex, bead, layout);
    const hitWidth = Math.min(layout.columnWidth * .48, Math.max(layout.beadWidth * .65, 16));
    const hitHeight = Math.max(layout.beadHeight * .75, 12);
    if (Math.abs(x - centerX) > hitWidth || Math.abs(y - centerY) > hitHeight) return null;
    return { bead, beadIndex, layout, centerX, centerY };
  }

  handlePointerDown(event) {
    if (!this.canPlay() || !event.isPrimary || event.button !== 0 || this.drag) return;
    const point = this.getCanvasPoint(event);
    const hit = this.getBeadAt(point.x, point.y);
    if (!hit) return;
    this.selectAt(hit.beadIndex);
    this.drag = {
      pointerId: event.pointerId,
      beadId: hit.bead.id,
      beadIndex: hit.beadIndex,
      startX: point.x,
      startY: point.y,
      x: hit.centerX,
      y: hit.centerY,
      offsetX: hit.centerX - point.x,
      offsetY: hit.centerY - point.y,
      moved: false,
      outsideColumn: false,
      outsideBoard: false,
      invalidLane: false,
      targetActive: hit.bead.active
    };
    this.suppressClickUntil = performance.now() + 500;
    if (event.isTrusted) this.canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  handlePointerMove(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const drag = this.drag;
    const point = this.getCanvasPoint(event);
    if (!drag.moved && Math.hypot(point.x - drag.startX, point.y - drag.startY) < 5) return;

    drag.moved = true;
    const bead = this.getBeads()[drag.beadIndex];
    const layout = this.getBoardLayout();
    const cellLeft = layout.innerLeft + bead.columnIndex * layout.columnWidth;
    const minX = cellLeft + layout.beadWidth / 2 + 2;
    const maxX = cellLeft + layout.columnWidth - layout.beadWidth / 2 - 2;
    const requestedX = point.x + drag.offsetX;
    const requestedY = point.y + drag.offsetY;
    drag.outsideColumn = requestedX < minX || requestedX > maxX;
    drag.x = Math.min(maxX, Math.max(minX, requestedX));
    const minY = layout.top + 10 + layout.beadHeight / 2;
    const maxY = layout.bottom - 10 - layout.beadHeight / 2;
    drag.outsideBoard = requestedY < minY || requestedY > maxY;
    drag.y = Math.min(maxY, Math.max(minY, requestedY));
    const rowY = layout.rowsTop + bead.rowIndex * layout.rowSpacing;
    drag.targetActive = drag.y < rowY;
    const targetY = rowY + (drag.targetActive ? -layout.beadOffset : layout.beadOffset);
    const laneTolerance = Math.max(layout.beadOffset + 4, layout.beadHeight * .55);
    drag.invalidLane = Math.abs(drag.y - targetY) > laneTolerance;
    this.beadX[drag.beadIndex] = drag.x;
    bead.currentPosition.x = drag.x;
    bead.currentPosition.y = drag.y;
    bead.movementState = "dragging";
    this.emit();
    this.draw();
    event.preventDefault();
  }

  handlePointerUp(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const drag = this.drag;
    const bead = this.getBeads()[drag.beadIndex];
    this.drag = null;
    this.suppressClickUntil = performance.now() + 500;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    if (!drag.moved) {
      this.message = `BEAD SELECTED · Column ${this.columns[bead.columnIndex].name}, row ${bead.rowIndex + 1} · value ${bead.value}.`;
      this.emit();
      this.draw();
      return;
    }
    if (drag.outsideColumn || drag.outsideBoard || drag.invalidLane) {
      bead.movementState = "idle";
      this.message = `INVALID POSITION · Keep this bead on its assigned rail in Column ${this.columns[bead.columnIndex].name}.`;
      this.triggerInvalidMove(bead);
      this.playSoundEffect("invalid-movement");
      this.draw();
      this.emit();
      return;
    }
    const layout = this.getBoardLayout();
    const railOffset = drag.x - layout.centers[bead.columnIndex];
    this.moveSelectedTo(drag.targetActive, railOffset, "drag");
  }

  cancelPointerDrag(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const bead = this.getBeads()[this.drag.beadIndex];
    this.drag = null;
    bead.movementState = "idle";
    this.suppressClickUntil = performance.now() + 500;
    this.draw();
    this.emit();
  }

  handleCanvasClick(event) {
    if (!this.canPlay() || !this.width) return;
    if (event.detail > 0 && performance.now() < this.suppressClickUntil) return;
    const point = this.getCanvasPoint(event);
    const hit = this.getBeadAt(point.x, point.y);
    if (hit) this.selectAt(hit.beadIndex);
  }

  getBoardLayout() {
    if (this.boardLayoutCache) return this.boardLayoutCache;
    const left = Math.max(24, this.width * .1);
    const right = Math.min(this.width - 24, this.width * .9);
    const top = Math.max(20, this.height * .075);
    const bottom = this.height - top;
    const innerLeft = left + 10;
    const innerRight = right - 10;
    const columnCount = this.columns ? this.columns.length : 2;
    const columnWidth = (innerRight - innerLeft) / columnCount;
    let maxRows = 4;
    if (this.columns) {
      maxRows = 0;
      this.columns.forEach(column => {
        maxRows = Math.max(maxRows, column.beads.length);
      });
    }
    const rowsTop = top + 98;
    const rowsBottom = bottom - 44;
    const rowSpacing = maxRows > 1 ? (rowsBottom - rowsTop) / (maxRows - 1) : 0;
    this.boardLayoutCache = {
      left,
      right,
      top,
      bottom,
      innerLeft,
      innerRight,
      columnCount,
      columnWidth,
      rowsTop,
      rowSpacing,
      beadOffset: Math.min(11, rowSpacing * .12),
      beadHeight: rowSpacing ? Math.min(25, rowSpacing * .62) : 25,
      maxRows,
      centers: Array.from({ length: columnCount }, (_, index) => innerLeft + columnWidth * (index + .5)),
      beadWidth: Math.min(72, columnWidth * .68)
    };
    return this.boardLayoutCache;
  }

  getBeadY(index, bead, layout) {
    const baseY = layout.rowsTop + bead.rowIndex * layout.rowSpacing;
    const targetY = baseY + (bead.active ? -layout.beadOffset : layout.beadOffset);
    if (this.paused && this.beadY[index] !== undefined) {
      bead.movementState = "paused";
      bead.currentPosition.y = this.beadY[index];
      return this.beadY[index];
    }
    if (this.beadY[index] === undefined) {
      this.beadY[index] = targetY;
      bead.currentPosition.y = targetY;
      bead.movementState = "idle";
    }
    if (this.isMotionEnabled()) {
      this.beadY[index] += (targetY - this.beadY[index]) * .24;
      if (Math.abs(targetY - this.beadY[index]) < .35) {
        this.beadY[index] = targetY;
        bead.movementState = "idle";
      } else {
        bead.movementState = "moving";
      }
    } else {
      this.beadY[index] = targetY;
      bead.movementState = "idle";
    }
    bead.currentPosition.y = this.beadY[index];
    return this.beadY[index];
  }

  getBeadX(index, bead, layout) {
    const targetX = layout.centers[bead.columnIndex] + bead.railOffset;
    if (this.paused && this.beadX[index] !== undefined) {
      bead.movementState = "paused";
      bead.currentPosition.x = this.beadX[index];
      return this.beadX[index];
    }
    if (this.beadX[index] === undefined) this.beadX[index] = targetX;
    if (this.isMotionEnabled()) {
      this.beadX[index] += (targetX - this.beadX[index]) * .24;
      if (Math.abs(targetX - this.beadX[index]) < .35) this.beadX[index] = targetX;
    } else {
      this.beadX[index] = targetX;
    }
    bead.currentPosition.x = this.beadX[index];
    return this.beadX[index];
  }

  draw(time = performance.now()) {
    if (!this.ctx || !this.width || !this.height) return;
    const ctx = this.ctx;
    const width = this.width;
    const height = this.height;
    const sceneTime = this.isMotionEnabled() ? time : 0;
    this.updateMagneticTremor(sceneTime);
    ctx.clearRect(0, 0, width, height);
    this.drawMineBackground(ctx, width, height, sceneTime);
    this.drawParticles(ctx, width, height, sceneTime);
    ctx.save();
    if (this.isMagneticTremorActive() && this.isMotionEnabled()) {
      const shake = this.magneticConfig.shakePixels * (0.25 + this.magneticPulse * 0.75);
      ctx.translate(
        Math.sin(sceneTime * 0.09) * shake,
        Math.cos(sceneTime * 0.12) * shake * 0.38
      );
    }
    this.drawEnhancedAbacus(ctx, width, height);
    ctx.restore();
    const layout = this.getBoardLayout();
    this.drawMatchEffects(ctx, layout);
    this.drawBonusEffects(ctx, layout);
    this.drawTremorEffect(ctx, sceneTime);
    this.drawLevelCompletionEffects(ctx, sceneTime);
  }

  drawMineBackground(ctx, width, height, time) {
    if (!this.backgroundCtx) {
      const background = ctx.createLinearGradient(0, 0, 0, height);
      background.addColorStop(0, "#0b1b2a");
      background.addColorStop(1, "#07121d");
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
      this.drawCave(ctx, width, height, time);
      return;
    }

    if (
      !this.backgroundCacheReady
      || this.backgroundCanvas.width !== this.canvas.width
      || this.backgroundCanvas.height !== this.canvas.height
      || this.backgroundCacheWidth !== width
      || this.backgroundCacheHeight !== height
    ) {
      this.backgroundCanvas.width = this.canvas.width;
      this.backgroundCanvas.height = this.canvas.height;
      this.backgroundCtx.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
      const background = this.backgroundCtx.createLinearGradient(0, 0, 0, height);
      background.addColorStop(0, "#0b1b2a");
      background.addColorStop(1, "#07121d");
      this.backgroundCtx.fillStyle = background;
      this.backgroundCtx.fillRect(0, 0, width, height);
      const light = this.backgroundCtx.createRadialGradient(width * 0.5, height * 0.42, 4, width * 0.5, height * 0.45, width * 0.68);
      light.addColorStop(0, "rgba(17, 103, 150, .19)");
      light.addColorStop(1, "rgba(8, 20, 32, 0)");
      this.backgroundCtx.fillStyle = light;
      this.backgroundCtx.fillRect(0, 0, width, height);
      this.drawCave(this.backgroundCtx, width, height, 0);
      this.backgroundCacheWidth = width;
      this.backgroundCacheHeight = height;
      this.backgroundCacheReady = true;
    }

    const parallaxX = this.isMotionEnabled() ? this.parallax.x * 2.5 : 0;
    const parallaxY = this.isMotionEnabled() ? this.parallax.y * 1.8 : 0;
    ctx.fillStyle = "#07121d";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(this.backgroundCanvas, -parallaxX, -parallaxY, width, height);
    if (this.isMotionEnabled()) this.drawCaveLighting(ctx, width, height, time);
  }

  drawCaveLighting(ctx, width, height, time) {
    const pulseA = 0.5 + 0.5 * Math.sin(time * 0.0016);
    const pulseB = 0.5 + 0.5 * Math.sin(time * 0.0012 + 1.7);
    this.drawCaveGlow(ctx, width * 0.055, height * 0.2, 25, 0.055 + pulseA * 0.045);
    this.drawCaveGlow(ctx, width * 0.945, height * 0.19, 25, 0.055 + pulseB * 0.045);
    this.drawCaveGlow(ctx, width * 0.045, height * 0.82, Math.min(width, height) * 0.11, 0.025 + pulseB * 0.025);
    this.drawCaveGlow(ctx, width * 0.955, height * 0.8, Math.min(width, height) * 0.1, 0.025 + pulseA * 0.025);
  }

  drawCaveGlow(ctx, x, y, radius, strength) {
    const glow = ctx.createRadialGradient(x, y, 1, x, y, radius);
    glow.addColorStop(0, `rgba(79, 230, 255, ${strength})`);
    glow.addColorStop(1, "rgba(25, 122, 207, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  drawEnhancedAbacus(ctx, width, height) {
    this.drawAbacusBoard(ctx, width, height);
  }

  drawTremorEffect(ctx, time) {
    this.drawMagneticEffects(ctx, time);
  }

  drawMatchEffects(ctx, layout) {
    const now = performance.now();
    const particleCount = this.width < 600 ? 8 : this.matchParticleSeeds.length;
    this.matchEffects.forEach((startedAt, columnIndex) => {
      const elapsed = now - startedAt;
      if (!startedAt || elapsed < 0 || elapsed > 1050) return;
      const progress = elapsed / 850;
      const centerX = layout.centers[columnIndex];
      const centerY = layout.rowsTop + layout.rowSpacing * Math.max(0, layout.maxRows - 1) * 0.5;
      if (this.isMotionEnabled() && progress < 1) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(94, 255, 232, ${1 - progress})`;
        ctx.shadowColor = "#62fff0";
        ctx.shadowBlur = this.width < 600 ? 7 : 12;
        for (let index = 0; index < particleCount; index += 1) {
          const particle = this.matchParticleSeeds[index];
          const distance = particle.speed * progress;
          ctx.beginPath();
          ctx.arc(
            centerX + Math.cos(particle.angle) * distance,
            centerY + Math.sin(particle.angle) * distance * 0.7,
            particle.size * (1 - progress * 0.45),
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      }
    });
  }

  drawBonusEffects(ctx, layout) {
    if (!this.bonusEffect) return;
    const elapsed = performance.now() - this.bonusEffect.startedAt;
    if (elapsed < 0 || elapsed > 1000) {
      if (elapsed > 1000) this.bonusEffect = null;
      return;
    }
    const progress = elapsed / 1000;
    const centerX = layout.centers[this.bonusEffect.columnIndex];
    const centerY = layout.rowsTop + layout.rowSpacing * Math.max(0, layout.maxRows - 1) * 0.5;
    if (this.isMotionEnabled()) {
      const particleCount = this.width < 600 ? 8 : this.matchParticleSeeds.length;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(105, 243, 255, ${1 - progress})`;
      ctx.shadowColor = "#51eaff";
      ctx.shadowBlur = this.width < 600 ? 7 : 11;
      for (let index = 0; index < particleCount; index += 1) {
        const particle = this.matchParticleSeeds[index];
        const distance = particle.speed * progress * 1.15;
        ctx.beginPath();
        ctx.arc(
          centerX + Math.cos(particle.angle + Math.PI) * distance,
          centerY + Math.sin(particle.angle + Math.PI) * distance * 0.7,
          particle.size * (1 - progress * 0.5),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawLevelCompletionEffects(ctx, time) {
    if (!this.finished || !this.completionSummary) return;
    const layout = this.getBoardLayout();
    const pulse = this.isMotionEnabled() ? .5 + .5 * Math.sin(time * .004) : .55;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(100, 243, 255, ${.25 + pulse * .32})`;
    ctx.lineWidth = 2;
    ctx.shadowColor = "#48dfff";
    ctx.shadowBlur = 10 + pulse * 12;
    this.columns.forEach((column, index) => {
      const center = layout.centers[index];
      ctx.strokeRect(
        center - layout.columnWidth * .44,
        layout.top + 10,
        layout.columnWidth * .88,
        layout.bottom - layout.top - 20
      );
    });
    const crystalSize = Math.max(7, Math.min(15, Math.min(this.width, this.height) * .03));
    [
      [layout.left - 5, layout.top + 16],
      [layout.right + 5, layout.top + 16],
      [layout.left - 5, layout.bottom - 16],
      [layout.right + 5, layout.bottom - 16]
    ].forEach(([x, y], index) => {
      this.drawCrystal(ctx, x, y, crystalSize, time + index * 480);
      this.drawSparkle(ctx, x + (index % 2 ? -10 : 10), y + (index < 2 ? 18 : -18), time + index * 620);
    });
    ctx.restore();
  }

  drawCave(ctx, width, height, time) {
    const parallaxX = this.isMotionEnabled() ? this.parallax.x * 6 : 0;
    const parallaxY = this.isMotionEnabled() ? this.parallax.y * 4 : 0;
    const wall = ctx.createLinearGradient(0, 0, width, height);
    wall.addColorStop(0, "rgba(13, 30, 43, .9)");
    wall.addColorStop(.5, "rgba(13, 30, 43, .02)");
    wall.addColorStop(1, "rgba(7, 18, 30, .88)");
    ctx.fillStyle = wall;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width * .18, 0);
    ctx.lineTo(width * .13 + parallaxX, height * .13);
    ctx.lineTo(width * .2 + parallaxX, height * .29);
    ctx.lineTo(width * .1 + parallaxX, height * .45);
    ctx.lineTo(width * .14 + parallaxX, height * .72);
    ctx.lineTo(width * .05, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(width, 0);
    ctx.lineTo(width * .82, 0);
    ctx.lineTo(width * .87 - parallaxX, height * .17);
    ctx.lineTo(width * .79 - parallaxX, height * .33);
    ctx.lineTo(width * .91 - parallaxX, height * .55);
    ctx.lineTo(width * .85 - parallaxX, height * .77);
    ctx.lineTo(width * .96, height);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(3, 10, 17, .42)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width * .31, 0);
    ctx.lineTo(width * .25 + parallaxX, height * .06 + parallaxY);
    ctx.lineTo(width * .16 + parallaxX, height * .04 + parallaxY);
    ctx.lineTo(width * .1, height * .12);
    ctx.lineTo(0, height * .1);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(width, 0);
    ctx.lineTo(width * .69, 0);
    ctx.lineTo(width * .75 - parallaxX, height * .06 + parallaxY);
    ctx.lineTo(width * .84 - parallaxX, height * .04 + parallaxY);
    ctx.lineTo(width * .9, height * .12);
    ctx.lineTo(width, height * .1);
    ctx.closePath();
    ctx.fill();

    this.drawTunnel(ctx, width * .025 + parallaxX, height * .49 + parallaxY, width * .22, height * .34);
    this.drawTunnel(ctx, width * .975 - parallaxX, height * .45 + parallaxY, width * .22, height * .34);
    this.drawMiningRig(ctx, width * .018, height * .21, Math.max(20, width * .068), height * .43, time);
    this.drawMiningRig(ctx, width * .914, height * .24, Math.max(20, width * .068), height * .4, time + 900);
    this.drawLamp(ctx, width * .055 + parallaxX, height * .2 + parallaxY, time);
    this.drawLamp(ctx, width * .945 - parallaxX, height * .19 + parallaxY, time + 1200);
    this.drawOreVeins(ctx, width, height, time);
    this.drawCobaltCrystals(ctx, width, height, parallaxX, parallaxY, time);

    const platformY = height * .95;
    const platform = ctx.createLinearGradient(0, platformY - 5, 0, platformY + 6);
    platform.addColorStop(0, "#829aa5");
    platform.addColorStop(.2, "#344c5a");
    platform.addColorStop(.55, "#172d3a");
    platform.addColorStop(1, "#536b76");
    ctx.fillStyle = platform;
    ctx.fillRect(0, platformY - 3, width, 8);
    ctx.fillStyle = "rgba(165, 203, 215, .34)";
    for (let x = 12; x < width; x += 38) {
      ctx.fillRect(x, platformY - 1, 3, 2);
    }

    const ambient = ctx.createRadialGradient(width * .5, height * .48, 2, width * .5, height * .48, width * .56);
    ambient.addColorStop(0, "rgba(24, 136, 177, .08)");
    ambient.addColorStop(1, "rgba(8, 20, 30, 0)");
    ctx.fillStyle = ambient;
    ctx.fillRect(0, 0, width, height);
  }

  drawOreVeins(ctx, width, height, time) {
    const pulse = this.isMotionEnabled() ? 0.7 + 0.3 * Math.sin(time * 0.0014) : 0.65;
    ctx.save();
    ctx.lineWidth = this.width < 600 ? 1 : 1.4;
    ctx.strokeStyle = `rgba(59, 190, 239, ${0.08 * pulse})`;
    ctx.shadowColor = "#1c9de0";
    ctx.shadowBlur = this.width < 600 ? 3 : 6;
    for (let sideIndex = 0; sideIndex < 2; sideIndex += 1) {
      const side = sideIndex === 0 ? -1 : 1;
      for (let vein = 0; vein < 3; vein += 1) {
        const startX = side < 0 ? 0 : width;
        const endX = side < 0 ? width * (0.12 + vein * 0.025) : width * (0.88 - vein * 0.025);
        const startY = height * (0.32 + vein * 0.18);
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(side < 0 ? width * 0.07 : width * 0.93, startY + height * 0.025);
        ctx.lineTo(endX, startY + height * 0.075);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawCobaltCrystals(ctx, width, height, parallaxX, parallaxY, time) {
    const crystalSize = Math.min(width, height) * 0.105;
    this.drawCrystalCluster(ctx, width * 0.045 + parallaxX, height * 0.82 + parallaxY, crystalSize, time);
    this.drawCrystalCluster(ctx, width * 0.955 - parallaxX, height * 0.8 + parallaxY, crystalSize * 0.9, time + 700);
    this.drawCrystalCluster(ctx, width * 0.075 + parallaxX, height * 0.96, crystalSize * 0.55, time + 1500);
    this.drawCrystalCluster(ctx, width * 0.925 - parallaxX, height * 0.96, crystalSize * 0.62, time + 2100);
  }

  drawTunnel(ctx, x, y, radiusX, radiusY) {
    ctx.save();
    const depth = ctx.createRadialGradient(x, y, radiusX * .16, x, y, radiusX);
    depth.addColorStop(0, "rgba(1, 7, 12, .95)");
    depth.addColorStop(.68, "rgba(4, 17, 27, .88)");
    depth.addColorStop(1, "rgba(19, 51, 67, .42)");
    ctx.fillStyle = depth;
    ctx.beginPath();
    ctx.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(105, 150, 169, .27)";
    ctx.lineWidth = Math.max(2, radiusX * .045);
    ctx.stroke();
    ctx.strokeStyle = "rgba(56, 117, 143, .24)";
    ctx.lineWidth = Math.max(1, radiusX * .018);
    ctx.beginPath();
    ctx.ellipse(x, y, radiusX * .78, radiusY * .78, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawMiningRig(ctx, x, y, width, height, time) {
    ctx.save();
    const rail = ctx.createLinearGradient(x, y, x + width, y);
    rail.addColorStop(0, "#1c3544");
    rail.addColorStop(.45, "#9aabb2");
    rail.addColorStop(.7, "#344c5b");
    rail.addColorStop(1, "#182d3b");
    ctx.fillStyle = rail;
    ctx.fillRect(x, y, 4, height);
    ctx.fillRect(x + width - 4, y, 4, height);
    for (let rungY = y + 9; rungY < y + height; rungY += 20) {
      ctx.fillRect(x + 2, rungY, width - 4, 3);
    }
    this.roundRect(ctx, x + width * .13, y + height * .38, width * .74, height * .3, 3, "#314b5a", rail, 1);
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height * .29, Math.max(4, width * .23), 0, Math.PI * 2);
    ctx.fillStyle = "#132b3a";
    ctx.fill();
    ctx.strokeStyle = "#97aeb9";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height * .29, Math.max(2, width * .12), 0, Math.PI * 2);
    ctx.strokeStyle = "#39c5dc";
    ctx.lineWidth = 1;
    ctx.stroke();
    const indicator = .58 + .25 * Math.sin(time * .002);
    ctx.fillStyle = `rgba(93, 245, 249, ${indicator})`;
    ctx.shadowColor = "#37dff3";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height * .76, Math.max(2, width * .07), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawLamp(ctx, x, y, time) {
    const pulse = this.isMotionEnabled() ? .72 + .28 * Math.sin(time * .0025) : .8;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 24);
    glow.addColorStop(0, `rgba(102, 255, 255, ${.36 * pulse})`);
    glow.addColorStop(.35, `rgba(42, 174, 231, ${.17 * pulse})`);
    glow.addColorStop(1, "rgba(13, 83, 135, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 24, y - 24, 48, 48);
    ctx.save();
    ctx.shadowColor = "#5efaff";
    ctx.shadowBlur = 8 * pulse;
    ctx.fillStyle = `rgba(164, 255, 255, ${pulse})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 5, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawCrystalCluster(ctx, x, y, size, time) {
    this.drawCrystal(ctx, x - size * .48, y + size * .28, size * .62, time + 500);
    this.drawCrystal(ctx, x + size * .42, y + size * .2, size * .72, time + 1200);
    this.drawCrystal(ctx, x, y - size * .05, size, time);
    this.drawSparkle(ctx, x - size * .78, y - size * .55, time);
    this.drawSparkle(ctx, x + size * .73, y - size * .4, time + 1700);
  }

  drawSparkle(ctx, x, y, time) {
    const shimmer = this.isMotionEnabled() ? .35 + .65 * (.5 + .5 * Math.sin(time * .004)) : .55;
    ctx.save();
    ctx.strokeStyle = `rgba(185, 251, 255, ${shimmer})`;
    ctx.lineWidth = 1;
    ctx.shadowColor = "#8ffbff";
    ctx.shadowBlur = 7 * shimmer;
    ctx.beginPath();
    ctx.moveTo(x - 3, y);
    ctx.lineTo(x + 3, y);
    ctx.moveTo(x, y - 3);
    ctx.lineTo(x, y + 3);
    ctx.stroke();
    ctx.restore();
  }

  drawCrystal(ctx, x, y, size, time = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.shadowColor = "#1da9ff";
    const pulse = this.isMotionEnabled() ? .5 + .5 * Math.sin(time * .002 + x * .02) : .5;
    ctx.globalAlpha = .7 + pulse * .24;
    ctx.shadowBlur = this.width < 600 ? 6 + pulse * 8 : 10 + pulse * 13;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * .55, -size * .25);
    ctx.lineTo(size * .38, size * .72);
    ctx.lineTo(0, size);
    ctx.lineTo(-size * .42, size * .55);
    ctx.lineTo(-size * .5, -size * .2);
    ctx.closePath();
    const crystal = ctx.createLinearGradient(-size * .5, 0, size * .5, size * .2);
    crystal.addColorStop(0, "#1262a4");
    crystal.addColorStop(.38, "#68f0f3");
    crystal.addColorStop(.68, "#1177c3");
    crystal.addColorStop(1, "#123767");
    ctx.fillStyle = crystal;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(0, size);
    ctx.lineTo(-size * .42, size * .55);
    ctx.lineTo(-size * .5, -size * .2);
    ctx.closePath();
    ctx.fillStyle = "rgba(191, 255, 255, .24)";
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(size * 0.12, -size * 0.48);
    ctx.lineTo(size * 0.4, -size * 0.18);
    ctx.lineTo(size * 0.23, size * 0.54);
    ctx.closePath();
    ctx.fillStyle = "rgba(210, 255, 255, .16)";
    ctx.fill();
    ctx.restore();
  }

  drawParticles(ctx, width, height, time) {
    if (!this.isMotionEnabled()) return;
    const count = this.width < 600 ? Math.ceil(this.particles.length * 0.5) : this.particles.length;
    for (let index = 0; index < count; index += 1) {
      const particle = this.particles[index];
      const drift = (time * particle.speed) % 1;
      const x = particle.x * width + Math.sin(time * .00035 + particle.phase) * 6;
      const y = ((particle.y * height - drift * 18 + height) % height);
      ctx.beginPath();
      ctx.arc(x, y, particle.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(99, 215, 231, ${.16 + .15 * Math.sin(time * .001 + particle.phase)})`;
      ctx.fill();
    }
  }

  drawAbacusBoard(ctx, width, height) {
    if (!this.level) return;
    const layout = this.getBoardLayout();
    const mobile = width < 600;
    const frame = ctx.createLinearGradient(layout.left, layout.top, layout.right, layout.bottom);
    frame.addColorStop(0, "#96b0bb");
    frame.addColorStop(.12, "#314b5d");
    frame.addColorStop(.28, "#6d8897");
    frame.addColorStop(.5, "#20394b");
    frame.addColorStop(.73, "#78929d");
    frame.addColorStop(.88, "#243c4c");
    frame.addColorStop(1, "#607c8a");
    ctx.save();
    ctx.shadowColor = "rgba(25, 167, 224, .38)";
    ctx.shadowBlur = mobile ? 8 : 15;
    this.roundRect(ctx, layout.left, layout.top, layout.right - layout.left, layout.bottom - layout.top, 11, "#142b3a", frame, 1.5);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(214, 249, 255, .28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(layout.left + 12, layout.top + 2);
    ctx.lineTo(layout.right - 12, layout.top + 2);
    ctx.moveTo(layout.left + 12, layout.bottom - 2);
    ctx.lineTo(layout.right - 12, layout.bottom - 2);
    ctx.stroke();
    const innerTop = layout.top + 10;
    const innerBottom = layout.bottom - 10;
    this.roundRect(ctx, layout.innerLeft, innerTop, layout.innerRight - layout.innerLeft, innerBottom - innerTop, 5, "#102535", "rgba(5, 17, 28, .94)", 1);
    const rivets = [
      [layout.left + 8, layout.top + 8],
      [layout.right - 8, layout.top + 8],
      [layout.left + 8, layout.bottom - 8],
      [layout.right - 8, layout.bottom - 8]
    ];
    rivets.forEach(([x, y]) => {
      const rivet = ctx.createLinearGradient(x - 3, y - 3, x + 3, y + 3);
      rivet.addColorStop(0, "#efffff");
      rivet.addColorStop(.4, "#6e91a1");
      rivet.addColorStop(1, "#1a3546");
      ctx.beginPath();
      ctx.arc(x, y, mobile ? 2 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = rivet;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 0.6, y - 0.6, 0.7, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(232, 255, 255, .8)";
      ctx.fill();
    });
    this.drawColumns(ctx, layout, innerTop, innerBottom);
    this.drawRails(ctx, layout);
    this.drawBeads(ctx, layout);

    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(142, 176, 193, .68)";
    ctx.font = "8px 'DM Mono', monospace";
    ctx.fillText("COBALT // ABACUS ARRAY", layout.left + 14, layout.bottom - 7);
    ctx.textAlign = "right";
    const beadCount = this.columns.reduce((count, column) => count + column.beads.length, 0);
    ctx.fillText(`${layout.columnCount} COLUMNS · ${beadCount} BEADS`, layout.right - 14, layout.bottom - 7);
    ctx.restore();
  }

  drawColumns(ctx, layout, innerTop, innerBottom) {
    const sums = this.calculateAllColumnSums();
    const now = performance.now();
    const labelFontSize = Math.max(7, Math.min(11, layout.columnWidth * .18));
    const detailFontSize = Math.max(6, Math.min(9, layout.columnWidth * .14));
    this.columns.forEach((column, columnIndex) => {
      const cellLeft = layout.innerLeft + columnIndex * layout.columnWidth;
      const center = layout.centers[columnIndex];
      const balanced = this.checkColumnMatch(columnIndex);
      ctx.fillStyle = balanced ? "rgba(41, 178, 165, .11)" : (columnIndex % 2 ? "rgba(27, 86, 126, .08)" : "rgba(33, 117, 153, .08)");
      ctx.fillRect(cellLeft + 1, innerTop + 1, layout.columnWidth - 2, innerBottom - innerTop - 2);
      if (balanced) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = "rgba(104, 255, 224, .62)";
        ctx.shadowColor = "#48f5d6";
        ctx.shadowBlur = this.width < 600 ? 5 : 10;
        ctx.lineWidth = 1;
        ctx.strokeRect(cellLeft + 3, innerTop + 3, layout.columnWidth - 6, innerBottom - innerTop - 6);
        ctx.restore();
        this.roundRect(
          ctx,
          center - layout.columnWidth * 0.34,
          layout.top + 32,
          layout.columnWidth * 0.68,
          14,
          4,
          "rgba(111, 255, 226, .42)",
          "rgba(26, 118, 112, .22)",
          1
        );
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#b7d2de";
      ctx.font = `bold ${labelFontSize}px 'DM Mono', monospace`;
      ctx.fillText(`COLUMN ${column.name}`, center, layout.top + 26);
      ctx.fillStyle = balanced ? "#78f5dc" : "#61e3eb";
      ctx.font = `${detailFontSize}px 'DM Mono', monospace`;
      ctx.fillText(`CURRENT ${sums[columnIndex]}`, center, layout.top + 43);
      ctx.fillText(`TARGET ${column.target}`, center, layout.top + 57);
      ctx.fillStyle = balanced ? "#78f5dc" : "rgba(147, 171, 184, .86)";
      const recentMatch = this.isMotionEnabled()
        && this.matchEffects[columnIndex] > 0
        && now - this.matchEffects[columnIndex] < 850;
      ctx.font = recentMatch
        ? `bold ${Math.max(5, detailFontSize * .78)}px 'DM Mono', monospace`
        : `${detailFontSize}px 'DM Mono', monospace`;
      ctx.fillText(recentMatch ? "TARGET MATCHED!" : (balanced ? "MATCHED" : "NOT MATCHED"), center, layout.top + 72);

      if (columnIndex < layout.columnCount - 1) {
        const dividerX = cellLeft + layout.columnWidth;
        ctx.beginPath();
        ctx.moveTo(dividerX, innerTop + 5);
        ctx.lineTo(dividerX, innerBottom - 5);
        ctx.strokeStyle = "rgba(138, 177, 192, .5)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(dividerX - 1, innerTop + 5);
        ctx.lineTo(dividerX - 1, innerBottom - 5);
        ctx.strokeStyle = "rgba(4, 12, 20, .64)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    });
  }

  drawRails(ctx, layout) {
    let remainingIndex = this.selectedIndex;
    let selected = null;
    for (const column of this.columns) {
      if (remainingIndex < column.beads.length) {
        selected = column.beads[remainingIndex];
        break;
      }
      remainingIndex -= column.beads.length;
    }
    for (let rowIndex = 0; rowIndex < layout.maxRows; rowIndex += 1) {
      const y = layout.rowsTop + rowIndex * layout.rowSpacing;
      const rail = ctx.createLinearGradient(0, y - 4, 0, y + 5);
      rail.addColorStop(0, "#d0e1e6");
      rail.addColorStop(.17, "#6a8492");
      rail.addColorStop(.42, "#1a3446");
      rail.addColorStop(.7, "#243f51");
      rail.addColorStop(1, "#9aafb8");
      this.roundRect(ctx, layout.innerLeft + 5, y - 4, layout.innerRight - layout.innerLeft - 10, 9, 4, "#526d79", rail, 1);
      ctx.strokeStyle = "rgba(214, 249, 255, .48)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(layout.innerLeft + 10, y - 2.8);
      ctx.lineTo(layout.innerRight - 10, y - 2.8);
      ctx.stroke();
      for (let columnIndex = 0; columnIndex < this.columns.length; columnIndex += 1) {
        const segmentWidth = layout.columnWidth * 0.88;
        const segmentX = layout.centers[columnIndex] - segmentWidth / 2;
        this.roundRect(
          ctx,
          segmentX,
          y - 2.1,
          segmentWidth,
          4.2,
          2,
          "rgba(147, 195, 207, .52)",
          "rgba(5, 18, 30, .68)",
          0.7
        );
        this.roundRect(ctx, segmentX + 0.5, y - 5, 2, 10, 1, "#8caab5", "#344e5d", 0.7);
        this.roundRect(ctx, segmentX + segmentWidth - 2.5, y - 5, 2, 10, 1, "#8caab5", "#344e5d", 0.7);
      }
      if (selected && selected.rowIndex === rowIndex) {
        const segmentLeft = layout.innerLeft + selected.columnIndex * layout.columnWidth + 5;
        ctx.save();
        ctx.strokeStyle = "rgba(89, 231, 244, .6)";
        ctx.shadowColor = "#48dced";
        ctx.shadowBlur = this.width < 600 ? 4 : 7;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(segmentLeft, y + 5);
        ctx.lineTo(segmentLeft + layout.columnWidth - 10, y + 5);
        ctx.stroke();
        ctx.restore();
      }
      [layout.innerLeft + 7, layout.innerRight - 7].forEach(x => {
        ctx.beginPath();
        ctx.arc(x, y + .5, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(191, 224, 232, .64)";
        ctx.fill();
      });
    }
  }

  drawBeads(ctx, layout) {
    const now = performance.now();
    let index = 0;
    this.columns.forEach((column, columnIndex) => {
      column.beads.forEach(bead => {
        let x = this.getBeadX(index, bead, layout);
        let y = this.getBeadY(index, bead, layout);
        const age = this.invalidFeedback && this.invalidFeedback.beadId === bead.id
          ? now - this.invalidFeedback.startedAt
          : Infinity;
        const invalidFlash = age >= 0 && age < 420;
        if (invalidFlash && this.isMotionEnabled() && !this.paused) {
          x += Math.sin(age * 0.09) * (1 - age / 420) * 3;
        }
        y += this.animateBeadMovement(bead, now);
        let active = bead.active;
        let invalid = invalidFlash;
        if (this.drag && this.drag.beadId === bead.id && this.drag.moved) {
          x = this.drag.x;
          y = this.drag.y;
          active = this.drag.targetActive;
          invalid = invalid || this.drag.outsideColumn || this.drag.outsideBoard || this.drag.invalidLane;
          bead.currentPosition.x = x;
          bead.currentPosition.y = y;
          bead.movementState = "dragging";
        }
        if (!this.drag || this.drag.beadId !== bead.id) {
          const targetX = layout.centers[columnIndex] + bead.railOffset;
          const targetY = layout.rowsTop + bead.rowIndex * layout.rowSpacing + (bead.active ? -layout.beadOffset : layout.beadOffset);
          bead.movementState = Math.abs(targetX - x) > .35 || Math.abs(targetY - y) > .35 ? "moving" : "idle";
        }
        if (bead.selected) this.drawSelectedBead(ctx, x, y, layout.beadWidth, layout.beadHeight, now);
        this.drawBead(
          ctx,
          x,
          y,
          layout.beadWidth,
          bead.value,
          bead.selected,
          active,
          bead.disabled,
          layout.beadHeight,
          invalid,
          bead.movementState,
          bead.id
        );
        index += 1;
      });
    });
  }

  drawSelectedBead(ctx, x, y, width, height, time) {
    const pulse = this.isMotionEnabled() ? 0.72 + 0.28 * Math.sin(time * 0.006) : 0.9;
    const radius = Math.max(width, height) * 1.15;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, radius);
    glow.addColorStop(0, `rgba(63, 227, 245, ${0.34 * pulse})`);
    glow.addColorStop(1, "rgba(63, 227, 245, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.shadowColor = "#5efaff";
    ctx.shadowBlur = this.width < 600 ? 5 : 9;
    this.roundRect(ctx, x - width / 2 - 3, y - height / 2 - 3, width + 6, height + 6, (height + 6) / 2, "#d4ffff", "rgba(15, 137, 174, .08)", 2);
    ctx.fillStyle = "#eaffff";
    ctx.beginPath();
    ctx.arc(x, y - height / 2 - 5, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawBead(ctx, x, y, width, value, selected, active, disabled, height, invalid = false, movementState = "idle", beadId = null) {
    const moving = movementState === "moving" || movementState === "dragging";
    if (beadId && !invalid && !moving && !this.drag) {
      const sprite = this.getBeadSprite(beadId, width, height, value, selected, active, disabled);
      ctx.drawImage(
        sprite.canvas,
        x - width / 2 - sprite.padding,
        y - height / 2 - sprite.padding,
        sprite.width,
        sprite.height
      );
      return;
    }
    this.drawBeadArt(ctx, x, y, width, value, selected, active, disabled, height, invalid, movementState);
  }

  getBeadSprite(beadId, width, height, value, selected, active, disabled) {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const key = `${beadId}:${width}:${height}:${pixelRatio}:${selected ? 1 : 0}:${active ? 1 : 0}:${disabled ? 1 : 0}`;
    const cached = this.beadSpriteCache.get(key);
    if (cached) return cached;

    const padding = this.width < 600 ? 18 : 24;
    const spriteWidth = width + padding * 2;
    const spriteHeight = height + padding * 2;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(spriteWidth * pixelRatio);
    canvas.height = Math.ceil(spriteHeight * pixelRatio);
    const spriteContext = canvas.getContext("2d");
    spriteContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    this.drawBeadArt(
      spriteContext,
      padding + width / 2,
      padding + height / 2,
      width,
      value,
      selected,
      active,
      disabled,
      height
    );
    const sprite = { canvas, padding, width: spriteWidth, height: spriteHeight };
    this.beadSpriteCache.set(key, sprite);
    return sprite;
  }

  drawBeadArt(ctx, x, y, width, value, selected, active, disabled, height, invalid = false, movementState = "idle") {
    ctx.save();
    const moving = movementState === "moving" || movementState === "dragging";
    const mobile = this.width < 600;
    ctx.shadowColor = invalid ? "#ff687e" : (disabled ? "#476b7b" : (selected ? "#54edf5" : "#249eff"));
    ctx.shadowBlur = invalid ? (mobile ? 5 : 9) : (disabled ? 1 : (moving ? 11 : (selected ? (mobile ? 9 : 15) : (active ? 7 : 4))));
    const bead = ctx.createLinearGradient(x - width / 2, y - height / 2, x + width / 2, y + height / 2);
    bead.addColorStop(0, invalid ? "#ffc2cb" : (disabled ? "#8298a1" : (selected ? "#f0ffff" : (active ? "#b7faff" : "#8ce1f0"))));
    bead.addColorStop(.18, invalid ? "#ee7182" : (disabled ? "#536c79" : (selected ? "#8deeff" : "#4b9fc2")));
    bead.addColorStop(.38, invalid ? "#c94d66" : (disabled ? "#344d5c" : (selected ? "#2cc2e8" : "#237ec8")));
    bead.addColorStop(.64, invalid ? "#9a344d" : (disabled ? "#344d5c" : (selected ? "#0876b7" : "#12497e")));
    bead.addColorStop(.84, invalid ? "#e77e90" : (disabled ? "#536c79" : (selected ? "#2795c2" : "#1a5b88")));
    bead.addColorStop(1, invalid ? "#ffbdc7" : (disabled ? "#718994" : (selected ? "#b2fbff" : "#6ce1ec")));
    const outline = invalid ? "#ff9dac" : (disabled ? "#607987" : (selected ? "#e4ffff" : "#71cfe2"));
    this.roundRect(ctx, x - width / 2, y - height / 2, width, height, height / 2, outline, bead, selected ? 1.8 : 1);
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(x - width * 0.31, y - height * 0.22);
    ctx.quadraticCurveTo(x, y - height * 0.44, x + width * 0.3, y - height * 0.2);
    ctx.strokeStyle = invalid ? "rgba(255, 242, 244, .72)" : "rgba(237, 255, 255, .62)";
    ctx.lineWidth = Math.max(0.7, height * 0.045);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y + height * 0.27, width * 0.31, height * 0.12, 0, 0, Math.PI);
    ctx.strokeStyle = "rgba(5, 24, 42, .48)";
    ctx.lineWidth = Math.max(0.7, height * 0.05);
    ctx.stroke();
    ctx.restore();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = disabled ? "#b3c2c9" : (selected ? "#efffff" : "#c2edf7");
    ctx.font = `bold ${Math.max(9, Math.min(12, width * .23))}px 'DM Mono', monospace`;
    ctx.fillText(String(value), x, y + .5);
    ctx.textBaseline = "alphabetic";
  }

  roundRect(ctx, x, y, width, height, radius, stroke, fill, lineWidth) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.stroke();
    }
  }
}
