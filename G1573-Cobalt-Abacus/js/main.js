import { LEVELS } from "./levels.js";
import { Game } from "./game.js";
import { Controls } from "./controls.js";
import { UI } from "./ui.js";
import { AudioManager } from "./audio.js";

const audio = new AudioManager();
let game;
const reducedMotionPreference = window.matchMedia
  ? window.matchMedia("(prefers-reduced-motion: reduce)")
  : null;
const ui = new UI(audio, {
  onPlay: () => startGame(0, true),
  onReplayTutorial: () => startGame(0, true, true),
  canStartLevel: () => !game || !game.transitioning,
  onTutorialPause: () => game.pauseGame(),
  onTutorialResume: () => game.resumeGame(),
  setTutorialBlocked: blocked => {
    if (game) game.tutorialBlocked = blocked;
  },
  onHintPenalty: points => game.applyHintPenalty(points),
  onMotionPreferenceChange: () => {
    if (game) game.startAnimation();
  },
  onReturnHome: () => {
    if (!document.getElementById("game-screen").hidden && !game.paused && !game.finished && !game.failed) {
      game.pauseGame();
    }
  },
  onRestartLevel: () => {
    game.restartCurrentLevel();
    ui.show("game");
  },
  onSelectLevel: index => {
    if (ui.isLevelUnlocked(index)) startGame(index, true);
  }
});

game = new Game(document.getElementById("game-canvas"), {
  onUpdate: state => {
    audio.setGameStatus(state.status);
    ui.updateGame(state);
  },
  onLevelComplete: (nextLevel, summary) => ui.showLevelComplete(nextLevel, summary),
  onLevelTransition: nextLevel => ui.showLevelTransition(nextLevel),
  onVictory: (score, summary) => ui.showFinalVictoryScreen(summary || { score }),
  onSoundEffect: soundName => audio.playSoundEffect(soundName),
  motionEnabled: () => ui.isMotionEnabled()
    && !(reducedMotionPreference && reducedMotionPreference.matches)
});
new Controls(game, audio);
if (reducedMotionPreference) {
  const resumeMotionIfAllowed = () => game.startAnimation();
  if (typeof reducedMotionPreference.addEventListener === "function") {
    reducedMotionPreference.addEventListener("change", resumeMotionIfAllowed);
  } else if (typeof reducedMotionPreference.addListener === "function") {
    reducedMotionPreference.addListener(resumeMotionIfAllowed);
  }
}
ui.dismissLoadingScreen();
document.body.dataset.appReady = "true";

function startGame(index, resetScore, replayTutorial = false) {
  if (game && game.transitioning) {
    ui.showProgressMessage("A level transition is in progress. Please wait before starting another level.");
    return false;
  }
  const levelIndex = Math.max(0, Math.min(index, LEVELS.length - 1));
  if (!ui.isLevelUnlocked(levelIndex)) {
    ui.showProgressMessage(`LEVEL ${levelIndex + 1} IS LOCKED. COMPLETE THE PREVIOUS LEVEL FIRST.`);
    return false;
  }
  if (resetScore) ui.beginProgressRun();
  game.loadLevel(levelIndex, resetScore);
  ui.setCurrentLevel(levelIndex + 1);
  if (resetScore) ui.recordGameStarted();
  ui.show("game");
  if (replayTutorial) ui.startInteractiveTutorial(true);
  else ui.startInteractiveTutorialIfNeeded(levelIndex + 1);
  return true;
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden && !game.paused && !document.getElementById("game-screen").hidden) {
    game.togglePause();
  }
});
