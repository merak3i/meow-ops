function resolveAudioContextCtor() {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis;
  if (typeof g.AudioContext === 'function') return g.AudioContext;
  if (typeof g.webkitAudioContext === 'function') return g.webkitAudioContext;
  return null;
}

export function createParkAudio() {
  let enabled = false;
  let disposed = false;
  let ctx = null;

  function ensureContext() {
    if (disposed) return null;
    if (ctx) return ctx;
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function scheduleTone({
    freqStart,
    freqEnd,
    duration,
    type = 'sine',
    peakGain = 0.08,
    delay = 0,
  }) {
    if (!enabled || disposed || !ctx) return;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        void Promise.resolve(ctx.resume()).catch(() => {});
      }
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (
        freqEnd !== freqStart &&
        typeof osc.frequency.exponentialRampToValueAtTime === 'function'
      ) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // ignore autoplay or audio scheduling failures
    }
  }

  return {
    isEnabled() {
      return enabled && !disposed;
    },
    isSupported() {
      return resolveAudioContextCtor() !== null;
    },
    setEnabled(next) {
      if (disposed) return false;
      if (!next) {
        enabled = false;
        if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
          void Promise.resolve(ctx.suspend()).catch(() => {});
        }
        return false;
      }
      const activeCtx = ensureContext();
      if (!activeCtx) {
        enabled = false;
        return false;
      }
      enabled = true;
      if (activeCtx.state === 'suspended' && typeof activeCtx.resume === 'function') {
        void Promise.resolve(activeCtx.resume()).catch(() => {});
      }
      return true;
    },
    playPlace() {
      scheduleTone({
        freqStart: 420,
        freqEnd: 640,
        duration: 0.11,
        type: 'triangle',
        peakGain: 0.09,
      });
      scheduleTone({
        freqStart: 880,
        freqEnd: 880,
        duration: 0.07,
        type: 'sine',
        peakGain: 0.04,
        delay: 0.03,
      });
    },
    playRefund() {
      scheduleTone({
        freqStart: 540,
        freqEnd: 460,
        duration: 0.08,
        type: 'triangle',
        peakGain: 0.08,
      });
      scheduleTone({
        freqStart: 360,
        freqEnd: 280,
        duration: 0.11,
        type: 'triangle',
        peakGain: 0.07,
        delay: 0.07,
      });
    },
    playSelect() {
      scheduleTone({ freqStart: 660, freqEnd: 720, duration: 0.09, type: 'sine', peakGain: 0.055 });
    },
    playPreset() {
      scheduleTone({ freqStart: 320, freqEnd: 510, duration: 0.12, type: 'sine', peakGain: 0.045 });
    },
    suspend() {
      if (!ctx || disposed) return;
      if (ctx.state === 'running' && typeof ctx.suspend === 'function') {
        void Promise.resolve(ctx.suspend()).catch(() => {});
      }
    },
    resume() {
      if (!enabled || !ctx || disposed) return;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        void Promise.resolve(ctx.resume()).catch(() => {});
      }
    },
    dispose() {
      enabled = false;
      disposed = true;
      if (ctx && typeof ctx.close === 'function') {
        void Promise.resolve(ctx.close()).catch(() => {});
      }
      ctx = null;
    },
  };
}
