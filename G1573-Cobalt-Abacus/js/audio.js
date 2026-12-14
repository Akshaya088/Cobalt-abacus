const SOUND_EFFECTS = {
  "button-click": [
    { frequency: 740, duration: 0.045, volume: 0.025 }
  ],
  "bead-select": [
    { frequency: 1320, duration: 0.055, volume: 0.04, type: "triangle" },
    { frequency: 880, duration: 0.075, volume: 0.025, delay: 0.012 }
  ],
  "bead-move": [
    { frequency: 470, slideTo: 340, duration: 0.085, volume: 0.035, type: "triangle" }
  ],
  "bead-push": [
    { frequency: 360, slideTo: 210, duration: 0.12, volume: 0.045, type: "triangle" }
  ],
  "column-match": [
    { frequency: 523.25, duration: 0.2, volume: 0.035 },
    { frequency: 659.25, duration: 0.22, volume: 0.03, delay: 0.025 },
    { frequency: 783.99, duration: 0.25, volume: 0.028, delay: 0.05 }
  ],
  "achievement-unlocked": [
    { frequency: 659.25, duration: 0.15, volume: 0.035, type: "triangle" },
    { frequency: 880, duration: 0.2, volume: 0.03, delay: 0.09, type: "triangle" },
    { frequency: 1174.66, duration: 0.26, volume: 0.025, delay: 0.19, type: "triangle" }
  ],
  "bonus-refund": [
    { frequency: 659.25, duration: 0.15, volume: 0.035 },
    { frequency: 783.99, duration: 0.17, volume: 0.035, delay: 0.1 },
    { frequency: 987.77, duration: 0.22, volume: 0.03, delay: 0.2 }
  ],
  "invalid-movement": [
    { frequency: 190, slideTo: 145, duration: 0.12, volume: 0.03, type: "sawtooth" }
  ],
  "magnetic-warning": [
    { frequency: 390, duration: 0.19, volume: 0.04 },
    { frequency: 310, duration: 0.23, volume: 0.035, delay: 0.16 }
  ],
  "magnetic-activation": [
    { frequency: 125, slideTo: 92, duration: 0.27, volume: 0.055 },
    { frequency: 185, duration: 0.19, volume: 0.025, delay: 0.08 }
  ],
  "level-completion": [
    { frequency: 523.25, duration: 0.26, volume: 0.04 },
    { frequency: 659.25, duration: 0.3, volume: 0.035, delay: 0.12 },
    { frequency: 783.99, duration: 0.42, volume: 0.035, delay: 0.24 }
  ],
  "final-victory": [
    { frequency: 523.25, duration: 0.42, volume: 0.035 },
    { frequency: 659.25, duration: 0.46, volume: 0.032, delay: 0.1 },
    { frequency: 783.99, duration: 0.5, volume: 0.03, delay: 0.2 },
    { frequency: 1046.5, duration: 0.62, volume: 0.027, delay: 0.3 }
  ],
  "game-over": [
    { frequency: 330, slideTo: 220, duration: 0.33, volume: 0.04, type: "triangle" },
    { frequency: 165, duration: 0.38, volume: 0.025, delay: 0.17 }
  ]
};

const MUSIC_NOTES = [220, 261.63, 329.63, 261.63, 196, 246.94, 293.66, 246.94];

function saveAudioPreference(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn(`Unable to save cobalt audio setting "${key}".`, error);
  }
}

export class AudioManager {
  constructor() {
    let enabledSetting = null;
    let musicSetting = null;
    let storedVolume = null;
    try {
      enabledSetting = localStorage.getItem("cobalt-audio");
      musicSetting = localStorage.getItem("cobalt-music");
      storedVolume = localStorage.getItem("cobalt-master-volume");
    } catch (error) {
      console.warn("Unable to read saved cobalt audio settings.", error);
    }
    this.enabled = enabledSetting !== "off";
    this.musicEnabled = musicSetting !== "off";
    const savedVolume = storedVolume === null ? NaN : Number(storedVolume);
    this.masterVolume = Number.isFinite(savedVolume) ? Math.min(1, Math.max(0, savedVolume)) : 0.75;
    this.context = null;
    this.masterGain = null;
    this.effectsGain = null;
    this.musicGain = null;
    this.musicOscillators = [];
    this.musicTimer = null;
    this.musicStopTimer = null;
    this.musicStep = 0;
    this.musicTarget = 0;
    this.scene = "home";
    this.gameStatus = "";
    this.awaitingGesture = false;
    document.addEventListener("visibilitychange", () => this.handleVisibilityChange());
  }

  initializeAudio() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return null;

    if (!this.context) {
      this.context = new AudioContextConstructor();
      this.masterGain = this.context.createGain();
      this.effectsGain = this.context.createGain();
      this.musicGain = this.context.createGain();
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.context.currentTime);
      this.effectsGain.gain.setValueAtTime(this.enabled ? 1 : 0, this.context.currentTime);
      this.musicGain.gain.setValueAtTime(0, this.context.currentTime);
      this.effectsGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.context.destination);
    }

    if (this.context.state === "suspended") {
      const resumeRequest = this.context.resume();
      if (resumeRequest && typeof resumeRequest.catch === "function") {
        resumeRequest.catch(() => {
          this.awaitingGesture = true;
        });
      }
    }
    this.awaitingGesture = false;
    return this.context;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    saveAudioPreference("cobalt-audio", this.enabled ? "on" : "off");
    if (this.effectsGain && this.context) {
      const now = this.context.currentTime;
      this.effectsGain.gain.cancelScheduledValues(now);
      this.effectsGain.gain.setTargetAtTime(this.enabled ? 1 : 0, now, 0.025);
    }
  }

  setSoundEnabled(enabled) {
    this.setEnabled(enabled);
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    saveAudioPreference("cobalt-music", this.musicEnabled ? "on" : "off");
    this.syncMusic();
  }

  setMasterVolume(volume) {
    const numericVolume = Number(volume);
    if (!Number.isFinite(numericVolume)) throw new RangeError("Master volume must be a finite number.");
    this.masterVolume = Math.min(1, Math.max(0, numericVolume));
    saveAudioPreference("cobalt-master-volume", String(this.masterVolume));
    if (this.masterGain && this.context) {
      const now = this.context.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.masterVolume, now, 0.025);
    }
  }

  setScene(scene) {
    this.scene = scene;
    if (scene === "home" || scene === "victory") this.gameStatus = "";
    this.syncMusic();
  }

  setGameStatus(status) {
    this.gameStatus = status;
    this.syncMusic();
  }

  syncMusic() {
    const shouldPlay = this.musicEnabled
      && !document.hidden
      && this.scene !== "home"
      && this.scene !== "victory"
      && (this.scene === "game" || this.gameStatus === "PAUSED");
    if (!shouldPlay) {
      this.stopBackgroundMusic();
      return;
    }

    this.playBackgroundMusic();
  }

  playBackgroundMusic() {
    if (!this.musicEnabled) return false;
    const context = this.initializeAudio();
    if (!context) return false;
    if (this.musicStopTimer !== null) {
      window.clearTimeout(this.musicStopTimer);
      this.musicStopTimer = null;
    }
    if (!this.musicOscillators.length) this.startMusicSources(context);
    else if (this.musicTimer === null) this.scheduleMusicNote();
    const isActiveGame = this.gameStatus === "IN PROGRESS" || this.gameStatus === "TREMOR ACTIVE";
    this.fadeMusic(isActiveGame ? 0.18 : 0.045, isActiveGame ? 1100 : 550);
    return true;
  }

  startMusicSources(context) {
    [110, 164.81].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const voiceGain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, context.currentTime);
      oscillator.detune.setValueAtTime(index ? -4 : 3, context.currentTime);
      voiceGain.gain.setValueAtTime(index ? 0.025 : 0.035, context.currentTime);
      oscillator.connect(voiceGain);
      voiceGain.connect(this.musicGain);
      oscillator.start();
      this.musicOscillators.push({ oscillator, gain: voiceGain });
    });
    this.musicStep = 0;
    this.scheduleMusicNote();
  }

  scheduleMusicNote() {
    this.musicTimer = null;
    if (!this.musicOscillators.length || !this.musicEnabled || document.hidden) return;
    const context = this.context;
    const frequency = MUSIC_NOTES[this.musicStep % MUSIC_NOTES.length];
    this.musicStep += 1;
    const startAt = context.currentTime;
    const oscillator = context.createOscillator();
    const overtone = context.createOscillator();
    const envelope = context.createGain();
    const overtoneGain = context.createGain();
    oscillator.type = "sine";
    overtone.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, startAt);
    overtone.frequency.setValueAtTime(frequency * 2, startAt);
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(0.045, startAt + 0.045);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + 1.05);
    overtoneGain.gain.setValueAtTime(0.18, startAt);
    oscillator.connect(envelope);
    overtone.connect(overtoneGain);
    overtoneGain.connect(envelope);
    envelope.connect(this.musicGain);
    oscillator.start(startAt);
    overtone.start(startAt);
    oscillator.stop(startAt + 1.08);
    overtone.stop(startAt + 1.08);
    oscillator.onended = () => {
      oscillator.disconnect();
      overtone.disconnect();
      overtoneGain.disconnect();
      envelope.disconnect();
    };
    this.musicTimer = window.setTimeout(() => this.scheduleMusicNote(), 1250);
  }

  stopBackgroundMusic(duration = 650) {
    if (!this.musicGain || !this.musicOscillators.length) return;
    this.fadeMusic(0, duration);
    if (this.musicStopTimer !== null) window.clearTimeout(this.musicStopTimer);
    this.musicStopTimer = window.setTimeout(() => {
      this.musicStopTimer = null;
      if (this.musicTarget === 0) this.stopMusicSources();
    }, Math.max(0, duration) + 60);
  }

  stopMusicSources() {
    if (this.musicTimer !== null) window.clearTimeout(this.musicTimer);
    this.musicTimer = null;
    this.musicOscillators.forEach(({ oscillator, gain }) => {
      oscillator.stop();
      oscillator.disconnect();
      gain.disconnect();
    });
    this.musicOscillators = [];
  }

  fadeMusic(targetVolume, duration = 700) {
    const target = Number(targetVolume);
    const fadeDuration = Number(duration);
    if (!Number.isFinite(target) || !Number.isFinite(fadeDuration) || fadeDuration < 0) {
      throw new RangeError("Music fade requires a finite target and non-negative duration.");
    }
    const clampedTarget = Math.min(1, Math.max(0, target));
    if (!this.musicGain || !this.context) {
      this.musicTarget = clampedTarget;
      return false;
    }
    if (this.musicTarget === clampedTarget) return false;
    const now = this.context.currentTime;
    const gain = this.musicGain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(clampedTarget, now + fadeDuration / 1000);
    this.musicTarget = clampedTarget;
    return true;
  }

  playSoundEffect(soundName) {
    const notes = SOUND_EFFECTS[soundName];
    if (!notes) throw new RangeError(`Unknown sound effect: ${soundName}`);
    if (!this.enabled) return false;
    const context = this.initializeAudio();
    if (!context) return false;
    notes.forEach(note => this.playEffectNote(context, note));
    return true;
  }

  playEffectNote(context, note) {
    const startAt = context.currentTime + (note.delay || 0);
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = note.type || "sine";
    oscillator.frequency.setValueAtTime(note.frequency, startAt);
    if (note.slideTo) oscillator.frequency.exponentialRampToValueAtTime(note.slideTo, startAt + note.duration);
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(note.volume, startAt + Math.min(0.015, note.duration * 0.25));
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + note.duration);
    oscillator.connect(envelope);
    envelope.connect(this.effectsGain);
    oscillator.start(startAt);
    oscillator.stop(startAt + note.duration + 0.015);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
  }

  playTone(frequency = 480, duration = 0.07) {
    if (!this.enabled) return;
    const context = this.initializeAudio();
    if (!context) return;
    this.playEffectNote(context, { frequency, duration, volume: 0.035 });
  }

  handleVisibilityChange() {
    if (!this.context) return;
    if (document.hidden) {
      const suspendRequest = this.context.suspend();
      if (suspendRequest && typeof suspendRequest.catch === "function") {
        suspendRequest.catch(() => {
          this.awaitingGesture = true;
        });
      }
      return;
    }
    this.syncMusic();
  }
}
