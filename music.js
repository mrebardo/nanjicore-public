// ═══════════════════════════════════════════════════════════════
// СИСТЕМА ЗВУКА, МУЗЫКИ И САУНДПАКОВ (AUDIO ENGINE & LO-FI SYNTH)
// Модуль: music.js (вынесен из nanj.html / accounts.js, Этап 3 модуляризации)
// Зависимости: Web Audio API, saveCurrentUserData (опционально)
// ═══════════════════════════════════════════════════════════════

// ─── Web Audio API & Procedural Lo-Fi Music Manager (100% Offline & Mobile Ready) ───
class ProceduralLoFiSynth {
  constructor(audioCtx, masterGainNode) {
    this.ctx = audioCtx;
    this.masterGain = masterGainNode;
    this.isPlaying = false;
    this.timer = null;
    this.step = 0;
    this.tempo = 66; // BPM (расслабляющий темп)
    this.sessionId = 0;
    this.nextBeatTime = 0;
    this.activeOscillators = new Set();
    this.activeNodes = new Set();
    
    // Красивая джазово-чиловая Lo-Fi гармония (частоты в Гц)
    this.chords = [
      // Dm9: D3, F3, A3, C4, E4
      { bass: 73.42, pad: [146.83, 220.00, 261.63, 329.63], arp: [261.63, 329.63, 392.00, 440.00] },
      // G13 / G7: G2, F3, B3, E4
      { bass: 98.00, pad: [174.61, 246.94, 293.66, 329.63], arp: [293.66, 329.63, 392.00, 493.88] },
      // Cmaj9: C3, E3, G3, B3, D4
      { bass: 65.41, pad: [130.81, 196.00, 246.94, 293.66], arp: [246.94, 293.66, 329.63, 392.00] },
      // Am9: A2, C3, E3, G3, B3
      { bass: 110.00, pad: [130.81, 164.81, 196.00, 246.94], arp: [196.00, 246.94, 293.66, 329.63] }
    ];
  }
  
  start() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.sessionId++;
    this.killAllActiveSounds();
    this.step = 0;
    this.nextBeatTime = this.ctx ? this.ctx.currentTime + 0.05 : 0;
    this.scheduleNextBeat(this.sessionId);
  }
  
  stop() {
    this.isPlaying = false;
    this.sessionId++;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.killAllActiveSounds();
  }

  killAllActiveSounds() {
    this.activeOscillators.forEach(osc => {
      try {
        osc.stop(0);
        osc.disconnect();
      } catch(e) {}
    });
    this.activeOscillators.clear();
    this.activeNodes.forEach(node => {
      try { node.disconnect(); } catch(e) {}
    });
    this.activeNodes.clear();
  }
  
  async scheduleNextBeat(mySession = this.sessionId) {
    if (!this.isPlaying || !this.ctx || mySession !== this.sessionId) return;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch(e) {}
      if (!this.isPlaying || !this.ctx || mySession !== this.sessionId || this.ctx.state !== 'running') {
        if (this.isPlaying && mySession === this.sessionId) {
          this.timer = setTimeout(() => this.scheduleNextBeat(mySession), 200);
        }
        return;
      }
    }
    
    const beatDuration = 60 / this.tempo;
    const now = this.ctx.currentTime;
    if (this.nextBeatTime < now + 0.02 || this.nextBeatTime > now + beatDuration * 2) {
      this.nextBeatTime = now + 0.04;
    }

    const scheduleAt = this.nextBeatTime;
    const chordIndex = Math.floor(this.step / 4) % this.chords.length;
    const chord = this.chords[chordIndex];
    const beatInBar = this.step % 4;
    
    // 1. Тёплый пэд и саб-бас в начале каждого такта
    if (beatInBar === 0) {
      this.playWarmPad(chord.pad, scheduleAt, beatDuration * 3.8);
      this.playSubBass(chord.bass, scheduleAt, beatDuration * 3.6);
    }
    
    // 2. Мягкие переливы Rhodes / Lo-Fi Piano
    const arpFreq = chord.arp[this.step % chord.arp.length];
    this.playPianoNote(arpFreq, scheduleAt, beatDuration * 0.9);
    
    // 3. Синкопа в середине такта
    if (beatInBar === 2) {
      const synFreq = chord.arp[(this.step + 2) % chord.arp.length];
      this.playPianoNote(synFreq, scheduleAt + beatDuration * 0.5, beatDuration * 0.85);
    }
    
    this.step++;
    this.nextBeatTime = scheduleAt + beatDuration;
    const delayMs = Math.max(25, (this.nextBeatTime - this.ctx.currentTime - 0.06) * 1000);
    this.timer = setTimeout(() => {
      if (this.isPlaying && mySession === this.sessionId) {
        this.scheduleNextBeat(mySession);
      }
    }, delayMs);
  }
  
  playWarmPad(freqs, time, duration) {
    if (!this.ctx || !this.masterGain) return;
    try {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(850, time);
      filter.Q.setValueAtTime(1.1, time);
      
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.18, time + duration * 0.3);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      
      gain.connect(filter);
      filter.connect(this.masterGain);
      this.activeNodes.add(gain);
      this.activeNodes.add(filter);
      
      let remaining = freqs.length;
      freqs.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq * (1 + (idx - 1.5) * 0.003), time);
        osc.connect(gain);
        this.activeOscillators.add(osc);
        osc.onended = () => {
          this.activeOscillators.delete(osc);
          try { osc.disconnect(); } catch(e) {}
          remaining--;
          if (remaining <= 0) {
            this.activeNodes.delete(gain);
            this.activeNodes.delete(filter);
            try { gain.disconnect(); filter.disconnect(); } catch(e) {}
          }
        };
        osc.start(time);
        osc.stop(time + duration);
      });
    } catch(e) {}
  }
  
  playSubBass(freq, time, duration) {
    if (!this.ctx || !this.masterGain) return;
    try {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(350, time);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.26, time + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      gain.connect(filter);
      filter.connect(this.masterGain);
      this.activeNodes.add(gain);
      this.activeNodes.add(filter);
      
      let remaining = 2;
      [freq, freq * 2].forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, time);
        osc.connect(gain);
        this.activeOscillators.add(osc);
        osc.onended = () => {
          this.activeOscillators.delete(osc);
          try { osc.disconnect(); } catch(e) {}
          remaining--;
          if (remaining <= 0) {
            this.activeNodes.delete(gain);
            this.activeNodes.delete(filter);
            try { gain.disconnect(); filter.disconnect(); } catch(e) {}
          }
        };
        osc.start(time);
        osc.stop(time + duration);
      });
    } catch(e) {}
  }
  
  playPianoNote(freq, time, duration) {
    if (!this.ctx || !this.masterGain) return;
    try {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, time);
      filter.frequency.exponentialRampToValueAtTime(350, time + duration);
      
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.22, time + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      
      this.activeOscillators.add(osc);
      this.activeNodes.add(gain);
      this.activeNodes.add(filter);
      osc.onended = () => {
        this.activeOscillators.delete(osc);
        this.activeNodes.delete(gain);
        this.activeNodes.delete(filter);
        try {
          osc.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch(e) {}
      };
      osc.start(time);
      osc.stop(time + duration);
    } catch(e) {}
  }
}

// ─── ГЛОБАЛЬНЫЙ МЕНЕДЖЕР ЗВУКОВ NANJICORE ───
const soundManager = {
  ctx: null,
  compressor: null,
  volumePercent: (() => {
    const raw = parseInt(localStorage.getItem('app_volume_percent') ?? (localStorage.getItem('sound_enabled') === 'false' ? '0' : '50'), 10);
    return Number.isFinite(raw) ? Math.max(0, Math.min(200, raw)) : 50;
  })(),
  musicGain: null,
  effectsGain: null,
  musicEngine: null,
  isMusicStarted: false,
  soundPack: localStorage.getItem('click_sound_pack') || 'classic',

  get enabled() {
    return this.volumePercent > 0;
  },

  init() {
    if (!this.ctx) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();

          this.compressor = this.ctx.createDynamicsCompressor();
          this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
          this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
          this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
          this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
          this.compressor.release.setValueAtTime(0.15, this.ctx.currentTime);
          this.compressor.connect(this.ctx.destination);

          this.musicGain = this.ctx.createGain();
          this.musicGain.connect(this.compressor);
          this.musicEngine = new ProceduralLoFiSynth(this.ctx, this.musicGain);

          this.effectsGain = this.ctx.createGain();
          this.effectsGain.connect(this.compressor);
        }
      } catch (e) {}
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.applyVolume();
  },

  ensureResumed() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  },

  initBgMusic() {
    this.init();
  },

  applyVolume() {
    const factor = (Number.isFinite(this.volumePercent) ? this.volumePercent : 50) / 100;
    const now = this.ctx ? this.ctx.currentTime : 0;

    if (this.musicGain && this.ctx) {
      try {
        this.musicGain.gain.setTargetAtTime(factor * 1.15, now, 0.015);
      } catch(e) {}
    }

    // Останавливаем движок только при полном отключении звука
    if (this.musicEngine && this.volumePercent === 0) {
      this.musicEngine.stop();
    }

    if (this.effectsGain && this.ctx) {
      try {
        this.effectsGain.gain.setTargetAtTime(factor, now, 0.015);
      } catch(e) {}
    }
  },

  startMusicOnUserGesture() {
    this.init();
    if (this.volumePercent > 0) {
      this.isMusicStarted = true;
      this.applyVolume();
      if (this.musicEngine) {
        this.musicEngine.start();
      }
    }
  },

  setVolume(val, skipSave = false) {
    const parsed = parseInt(val, 10);
    this.volumePercent = Number.isFinite(parsed) ? Math.max(0, Math.min(200, parsed)) : 0;
    localStorage.setItem('app_volume_percent', this.volumePercent);
    localStorage.setItem('sound_enabled', this.volumePercent > 0 ? 'true' : 'false');
    this.init();
    if (this.volumePercent > 0) {
      this.startMusicOnUserGesture();
    } else {
      if (this.musicEngine) this.musicEngine.stop();
      this.applyVolume();
    }
    if (typeof updateVolumeUI === 'function') updateVolumeUI();
    if (!skipSave) {
      if (typeof debouncedSaveUserVolume === 'function') {
        debouncedSaveUserVolume();
      } else if (typeof saveCurrentUserData === 'function') {
        saveCurrentUserData();
      }
    }
  },

  setSoundPack(pack) {
    this.soundPack = pack || 'classic';
    localStorage.setItem('click_sound_pack', this.soundPack);
    this.init();
  },

  playClick(overridePack) {
    if (this.volumePercent === 0) return;
    this.ensureResumed();
    if (!this.ctx) return;

    const pack = overridePack || this.soundPack || localStorage.getItem('click_sound_pack') || 'classic';
    const now = this.ctx.currentTime;
    const targetOutput = this.effectsGain || this.ctx.destination;
    const cleanup = (o, g) => {
      o.onended = () => {
        try {
          g.disconnect();
          o.disconnect();
        } catch(e) {}
      };
    };

    try {
      if (pack === 'arcade8bit') {
        // 8-Bit Retro Mario Chime (Тихий аркадный пинг)
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(659.25, now);
        osc.frequency.setValueAtTime(1318.51, now + 0.025);
        gain.gain.setValueAtTime(0.10, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.connect(gain);
        gain.connect(targetOutput);
        cleanup(osc, gain);
        osc.start(now);
        osc.stop(now + 0.08);
      } else if (pack === 'katana') {
        // Metallic Blade Slash (Тихий свист катаны)
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(2600, now);
        osc.frequency.exponentialRampToValueAtTime(280, now + 0.045);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.connect(gain);
        gain.connect(targetOutput);
        cleanup(osc, gain);
        osc.start(now);
        osc.stop(now + 0.055);
      } else if (pack === 'cyber') {
        // Cyberpunk Laser Pulse (Тихий неоновый импульс)
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(2800, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.04);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(gain);
        gain.connect(targetOutput);
        cleanup(osc, gain);
        osc.start(now);
        osc.stop(now + 0.045);
      } else if (pack === 'bubble') {
        // Bubble Pop (Тихий мягкий пузырёк)
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(260, now);
        osc.frequency.exponentialRampToValueAtTime(1150, now + 0.035);
        gain.gain.setValueAtTime(0.13, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        osc.connect(gain);
        gain.connect(targetOutput);
        cleanup(osc, gain);
        osc.start(now);
        osc.stop(now + 0.04);
      } else {
        // Classic Clean Pop (Тихий мягкий щелчок)
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(780, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.03);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        osc.connect(gain);
        gain.connect(targetOutput);
        cleanup(osc, gain);
        osc.start(now);
        osc.stop(now + 0.035);
      }
    } catch(e) {}
  },

  playTick() {
    // Колесо фортуны использует активный звуковой пак!
    this.playClick();
  },

  playWin() {
    if (this.volumePercent === 0) return;
    this.ensureResumed();
    if (!this.ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.50];
      const baseTime = this.ctx.currentTime;
      const targetOutput = this.effectsGain || this.ctx.destination;
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, baseTime + i * 0.07);
        gain.gain.setValueAtTime(0.18, baseTime + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, baseTime + i * 0.07 + 0.3);
        osc.connect(gain);
        gain.connect(targetOutput);
        osc.onended = () => {
          try {
            gain.disconnect();
            osc.disconnect();
          } catch(e) {}
        };
        osc.start(baseTime + i * 0.07);
        osc.stop(baseTime + i * 0.07 + 0.3);
      });
    } catch(e) {}
  },

  playUnlock() {
    if (this.volumePercent === 0) return;
    this.ensureResumed();
    if (!this.ctx) return;
    try {
      const notes = [440, 554.37, 659.25, 880, 1108.73];
      const baseTime = this.ctx.currentTime;
      const targetOutput = this.effectsGain || this.ctx.destination;
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, baseTime + i * 0.05);
        gain.gain.setValueAtTime(0.22, baseTime + i * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, baseTime + i * 0.05 + 0.35);
        osc.connect(gain);
        gain.connect(targetOutput);
        osc.onended = () => {
          try {
            gain.disconnect();
            osc.disconnect();
          } catch(e) {}
        };
        osc.start(baseTime + i * 0.05);
        osc.stop(baseTime + i * 0.05 + 0.35);
      });
    } catch(e) {}
  }
};

// ─── UI И ОБРАБОТЧИКИ ГРОМКОСТИ И САУНДПАКОВ ───

function updateVolumeUI() {
  const slider = document.getElementById('volumeRange');
  const label = document.getElementById('volumeValueLabel');
  if (slider) slider.value = soundManager.volumePercent;
  if (label) label.textContent = `${soundManager.volumePercent}%`;
}

let _volumeSaveTimer = null;
function debouncedSaveUserVolume() {
  if (_volumeSaveTimer) clearTimeout(_volumeSaveTimer);
  _volumeSaveTimer = setTimeout(() => {
    if (typeof saveCurrentUserData === 'function') {
      saveCurrentUserData();
    } else if (typeof window !== 'undefined' && typeof window.saveCurrentUserData === 'function') {
      window.saveCurrentUserData();
    }
  }, 150);
}

function handleVolumeChange(val) {
  soundManager.setVolume(val);
}

function setVolume(val) {
  soundManager.setVolume(val);
  if (typeof saveCurrentUserData === 'function') {
    saveCurrentUserData();
  } else if (typeof window !== 'undefined' && typeof window.saveCurrentUserData === 'function') {
    window.saveCurrentUserData();
  }
}

function selectSoundPack(pack) {
  if (typeof soundManager !== 'undefined' && soundManager) {
    soundManager.setSoundPack(pack);
    soundManager.playClick(pack);
  }
  localStorage.setItem('click_sound_pack', pack);
  if (typeof saveCurrentUserData === 'function') {
    saveCurrentUserData();
  } else if (typeof window.saveCurrentUserData === 'function') {
    window.saveCurrentUserData();
  }
  updateSoundPackUI();
}

function updateSoundPackUI() {
  const cur = (typeof soundManager !== 'undefined' && soundManager.soundPack) ? soundManager.soundPack : (localStorage.getItem('click_sound_pack') || 'classic');
  document.querySelectorAll('.sound-pack-btn').forEach(btn => {
    const pack = btn.getAttribute('data-sound-pack');
    if (pack === cur) {
      btn.className = 'sound-pack-btn px-2 py-1.5 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 bg-white dark:bg-gray-800 border-indigo-500 text-indigo-600 dark:text-indigo-400 shadow-sm';
    } else {
      btn.className = 'sound-pack-btn px-2 py-1.5 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 bg-white/60 dark:bg-gray-800/60 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700';
    }
  });
}

// ─── ЖИЗНЕННЫЙ ЦИКЛ АУДИО (АВТОСТАРТ И ПАУЗА В ФОНЕ) ───

// Автостарт фоновой музыки по первому клику/нажатию пользователя.
// Это обязательное требование браузерной Autoplay Policy — AudioContext нельзя
// запустить без user gesture. После первого жеста музыка стартует самостоятельно.
['click', 'keydown', 'touchstart'].forEach(evt => {
  window.addEventListener(evt, () => {
    soundManager.startMusicOnUserGesture();
  }, { once: true });
});

// Автоматическая пауза музыки при сворачивании Chrome, выключении экрана или смене вкладки.
// FIX 2 + FIX 4: убран дублирующий вызов musicEngine.start() после applyVolume().
// FIX 4: gain явно восстанавливается перед перезапуском движка.
let resumeAudioTimeout = null;

document.addEventListener('visibilitychange', () => {
  clearTimeout(resumeAudioTimeout);
  if (document.hidden) {
    // Вкладка скрыта — останавливаем движок и приостанавливаем ctx
    if (soundManager.musicEngine) {
      soundManager.musicEngine.stop(true);
    }
    if (soundManager.musicGain && soundManager.ctx) {
      try {
        soundManager.musicGain.gain.setTargetAtTime(0, soundManager.ctx.currentTime, 0.015);
      } catch(e) {}
    }
    if (soundManager.ctx && soundManager.ctx.state === 'running') {
      soundManager.ctx.suspend().catch(() => {});
    }
  } else {
    // Вкладка снова активна — восстанавливаем контекст и перезапускаем музыку
    if (soundManager.volumePercent > 0 && soundManager.isMusicStarted) {
      resumeAudioTimeout = setTimeout(async () => {
        if (document.hidden) return;
        // Шаг 1: восстанавливаем AudioContext из suspended
        if (soundManager.ctx && soundManager.ctx.state === 'suspended') {
          try { await soundManager.ctx.resume(); } catch(e) {}
        }
        if (soundManager.musicEngine) {
          // Шаг 2: чистим зависшие осцилляторы
          soundManager.musicEngine.killAllActiveSounds();
          // Шаг 3: плавно восстанавливаем gain
          if (soundManager.musicGain && soundManager.ctx) {
            try {
              const factor = (Number.isFinite(soundManager.volumePercent) ? soundManager.volumePercent : 50) / 100;
              soundManager.musicGain.gain.setTargetAtTime(factor * 1.15, soundManager.ctx.currentTime, 0.02);
            } catch(e) {}
          }
          // Шаг 4: запускаем движок — один раз
          soundManager.musicEngine.start();
        }
      }, 80);
    }
  }
});

window.addEventListener('pagehide', () => {
  if (soundManager.musicEngine) soundManager.musicEngine.stop(true);
  if (soundManager.ctx && soundManager.ctx.state === 'running') {
    soundManager.ctx.suspend().catch(() => {});
  }
});

window.addEventListener('freeze', () => {
  if (soundManager.musicEngine) soundManager.musicEngine.stop(true);
  if (soundManager.ctx && soundManager.ctx.state === 'running') {
    soundManager.ctx.suspend().catch(() => {});
  }
});

function initMusicUI() {
  updateVolumeUI();
  updateSoundPackUI();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMusicUI);
} else {
  initMusicUI();
}

// ─── ГЛОБАЛЬНЫЙ ЭКСПОРТ ДЛЯ ИНЛАЙН-ОБРАБОТЧИКОВ И ДРУГИХ МОДУЛЕЙ ───
window.soundManager = soundManager;
window.ProceduralLoFiSynth = ProceduralLoFiSynth;
window.selectSoundPack = selectSoundPack;
window.updateSoundPackUI = updateSoundPackUI;
window.updateVolumeUI = updateVolumeUI;
window.handleVolumeChange = handleVolumeChange;
window.setVolume = setVolume;
window.initMusicUI = initMusicUI;
