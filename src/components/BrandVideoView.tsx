import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Film,
  Maximize2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatAed } from '../lib/format.ts';

export interface PromoVideoScript {
  brandTagline: string;
  mottoHeadline: string;
  mottoSubline: string;
  inventoryHeadline: string;
  inventoryPoints: string[];
  workflowHeadline: string;
  workflowSteps: string[];
  metricsHeadline: string;
  closingHeadline: string;
  closingCta: string;
  narrationLines?: string[];
}

const DEFAULT_NARRATION = [
  'Welcome to NEXORA—the unified business operations platform designed for ambitious, inventory-led enterprises. Instead of juggling disconnected apps, NEXORA brings your entire company together inside one fast, modern, real-time workspace.',
  'Why did we build NEXORA? Because teams lose time and money to scattered spreadsheets, manual handoffs, and outdated stock numbers. Our motto is simple: one platform, one database, and one source of truth.',
  'At the heart of NEXORA sits an immutable inventory ledger. Every purchase, sale, transfer, and adjustment is recorded automatically with true FIFO cost layers, multi-warehouse stock locks, and zero chance of overselling.',
  'For your sales team, every customer enquiry flows smoothly into quotations, real-time stock checks, automatic inventory reservations, sales orders, and tax invoices—keeping promises accurate and margins protected on every deal.',
  'Procurement becomes disciplined and effortless. Whenever stock dips below reorder levels, NEXORA drives requisitions, supplier RFQs, purchase orders, goods receipts, quality inspections, and automated three-way invoice matching.',
  'Inside your warehouses and across the road, NEXORA tracks exact zone, rack, and bin locations, wave picking, inter-branch transfers, carrier shipments, and live delivery ETAs so nothing ever gets lost in transit.',
  'Meanwhile, finance controllers and leadership monitor live receivables, aging invoices, branch valuation, reorder risks, and explainable demand forecasts—turning everyday operational data into instant, smarter business decisions.',
  'From the very first customer enquiry to final delivery and payment, NEXORA keeps every team aligned and moving forward. One platform, one database, built to power your next stage of growth.',
];

const DEFAULT_SCRIPT: PromoVideoScript = {
  brandTagline: 'UNIFIED BUSINESS OPERATIONS PLATFORM',
  mottoHeadline: 'One Platform. One Database.',
  mottoSubline: 'One Source of Truth — replacing disconnected spreadsheets, silos, and guesswork.',
  inventoryHeadline: 'Built on an Immutable Stock Ledger',
  inventoryPoints: ['FIFO Cost Layers', 'Multi-Warehouse Locks', 'Zero Overselling', 'Full Audit Trail'],
  workflowHeadline: 'Every Department. Seamlessly Connected.',
  workflowSteps: ['CRM & Sales', 'Procurement', 'Warehouse', 'Logistics', 'Finance & AR'],
  metricsHeadline: 'Live Intelligence Across Your Enterprise',
  closingHeadline: 'From Enquiry to Final Delivery.',
  closingCta: 'NEXORA — Run Everything in One Place',
  narrationLines: DEFAULT_NARRATION,
};

const VOICE_OPTIONS = [
  { id: 'Zephyr', label: 'Zephyr — Crisp Modern (Default)' },
  { id: 'Puck', label: 'Puck — Bright Energetic' },
  { id: 'Kore', label: 'Kore — Warm Executive' },
  { id: 'Charon', label: 'Charon — Deep Authoritative' },
  { id: 'Fenrir', label: 'Fenrir — Strong Bold' },
] as const;

interface SceneMeta {
  id: number;
  label: string;
  baseDuration: number;
}

const SCENE_META: SceneMeta[] = [
  { id: 0, label: 'Logo Reveal', baseDuration: 11 },
  { id: 1, label: 'Our Motto', baseDuration: 12 },
  { id: 2, label: 'Inventory Engine', baseDuration: 12 },
  { id: 3, label: 'CRM & Sales', baseDuration: 11.5 },
  { id: 4, label: 'Procurement & QC', baseDuration: 11.5 },
  { id: 5, label: 'Warehouse & Freight', baseDuration: 11.5 },
  { id: 6, label: 'Finance & Live BI', baseDuration: 12 },
  { id: 7, label: 'Closing Card', baseDuration: 10.5 },
];

interface SceneWindow extends SceneMeta {
  start: number;
  end: number;
  duration: number;
}

function buildTimeline(durations: number[]): { scenes: SceneWindow[]; totalDuration: number } {
  let cursor = 0;
  const scenes = SCENE_META.map((meta, idx) => {
    const dur = Math.max(meta.baseDuration, durations[idx] || 0);
    const start = cursor;
    cursor += dur;
    return { ...meta, start, end: cursor, duration: dur };
  });
  return { scenes, totalDuration: cursor };
}

const BASE_TIMELINE = buildTimeline(SCENE_META.map((s) => s.baseDuration));

const WIDTH = 1280;
const HEIGHT = 720;

const C_NAVY = '#041e2e';
const C_DEEP = '#062c42';
const C_OCEAN = '#056674';
const C_TEAL = '#00b4a6';
const C_TEAL_BRIGHT = '#2ee6d6';
const C_WHITE = '#ffffff';

// Warm corporate keynote chord palette (frequencies in Hz)
const PROGRESSION = [
  { root: 130.81, pad: [130.81, 196.0, 246.94, 329.63], arp: [523.25, 659.25, 783.99, 987.77] }, // Cmaj7
  { root: 110.0, pad: [110.0, 164.81, 220.0, 261.63], arp: [440.0, 523.25, 659.25, 783.99] }, // Am7
  { root: 87.31, pad: [87.31, 130.81, 174.61, 220.0], arp: [349.23, 440.0, 523.25, 659.25] }, // Fmaj7
  { root: 98.0, pad: [98.0, 146.83, 196.0, 246.94], arp: [392.0, 493.88, 587.33, 783.99] }, // G
];

function easeOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 3);
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  align: CanvasTextAlign = 'center',
) {
  ctx.textAlign = align;
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, x, y + idx * lineHeight);
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

interface BrandVideoProps {
  session: any;
}

export function BrandVideoView({ session }: BrandVideoProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const logoRef = useRef<HTMLImageElement | null>(null);
  const heroRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const pausedAtRef = useRef<number>(0);

  // Audio engine refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const musicBusRef = useRef<GainNode | null>(null);
  const voiceBusRef = useRef<GainNode | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const musicTimerRef = useRef<number | null>(null);
  const beatStepRef = useRef<number>(0);
  const activeVoiceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const fullVoiceBufferRef = useRef<AudioBuffer | null>(null);
  const lastTriggeredSceneRef = useRef<number>(-1);
  const isVoiceSpeakingRef = useRef<boolean>(false);
  const recorderRef = useRef<MediaRecorder | null>(null);

  // Reactive refs for animation loop & score scheduler
  const voiceEnabledRef = useRef(false);
  const musicMutedRef = useRef(true);
  const musicVolumeRef = useRef(0.85);
  const recordingRef = useRef(false);
  const isPlayingRef = useRef(false);
  const currentTimeRef = useRef(0);
  const narrationLinesRef = useRef<string[]>(DEFAULT_NARRATION);
  const timelineRef = useRef(BASE_TIMELINE);

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [muted, setMuted] = useState(true);
  const [musicVolume, setMusicVolume] = useState(0.85);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [voiceReady, setVoiceReady] = useState(false);
  const [voiceDurations, setVoiceDurations] = useState<number[]>(SCENE_META.map((s) => s.baseDuration));
  const [selectedVoice, setSelectedVoice] = useState<(typeof VOICE_OPTIONS)[number]['id']>('Zephyr');
  const [voiceGenerating, setVoiceGenerating] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [recording, setRecording] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [script, setScript] = useState<PromoVideoScript>(DEFAULT_SCRIPT);
  const [narrationLines, setNarrationLines] = useState<string[]>(DEFAULT_NARRATION);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [liveStats, setLiveStats] = useState<{
    warehouses: number;
    inventoryValue: number;
    revenue: number;
    lowStock: number;
    openPos: number;
    warehouseBars: Array<{ warehouse: string; valuation: number }>;
  }>({
    warehouses: session?.warehouses?.length ?? 5,
    inventoryValue: 0,
    revenue: 0,
    lowStock: 0,
    openPos: 0,
    warehouseBars: [],
  });

  const timeline = useMemo(() => buildTimeline(voiceDurations), [voiceDurations]);

  useEffect(() => {
    timelineRef.current = timeline;
  }, [timeline]);

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);

  useEffect(() => {
    musicMutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    musicVolumeRef.current = musicVolume;
  }, [musicVolume]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    narrationLinesRef.current = narrationLines;
  }, [narrationLines]);

  // Smoothly update music bus gain with automatic ducking when voiceover speaks
  const updateMixLevels = () => {
    const ctx = audioCtxRef.current;
    if (!ctx || !musicBusRef.current || !voiceBusRef.current) return;
    const now = ctx.currentTime;
    const targetVoice = voiceEnabledRef.current ? 1.0 : 0.0;
    voiceBusRef.current.gain.setTargetAtTime(targetVoice, now, 0.08);

    if (musicMutedRef.current || !isPlayingRef.current) {
      musicBusRef.current.gain.setTargetAtTime(0.0, now, 0.12);
      return;
    }

    const total = timelineRef.current.totalDuration;
    const t = currentTimeRef.current;
    // Gentle fade-in over first 1.0s and warm fade-out over final 2.5s
    const fadeIn = clamp01(t / 1.0);
    const fadeOut = clamp01((total - t) / 2.5);
    const duck = isVoiceSpeakingRef.current || voiceEnabledRef.current ? 0.62 : 1.0;
    const targetMusic = musicVolumeRef.current * 0.42 * duck * fadeIn * fadeOut;
    musicBusRef.current.gain.setTargetAtTime(targetMusic, now, 0.16);
  };

  // Cinematic procedural "Introducing NEXORA" soundtrack step trigger (every ~0.625s = 96 BPM quarter note)
  const playMusicalStep = () => {
    const ctx = audioCtxRef.current;
    const bus = musicBusRef.current;
    if (!ctx || !bus || ctx.state !== 'running' || !isPlayingRef.current || musicMutedRef.current) {
      return;
    }

    const now = ctx.currentTime;
    const t = currentTimeRef.current;
    const total = timelineRef.current.totalDuration;
    const step = beatStepRef.current;
    beatStepRef.current += 1;

    // Determine musical section based on video progress
    const isIntro = t < 9;
    const isClosing = t > total - 8.5;
    const barIndex = Math.floor(step / 8); // 8 beats per chord (~5s)
    const beatInBar = step % 8;
    const chord = isClosing ? PROGRESSION[0] : PROGRESSION[barIndex % PROGRESSION.length];

    // 1. Warm atmospheric pad on chord changes
    if (beatInBar === 0) {
      const padDur = isClosing ? 7.5 : 5.2;
      chord.pad.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(idx % 2 === 0 ? -4 : 4, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(isIntro ? 420 : isClosing ? 920 : 680, now);
        filter.frequency.linearRampToValueAtTime(isIntro ? 820 : 540, now + padDur * 0.7);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.09, now + 0.8);
        g.gain.exponentialRampToValueAtTime(0.0001, now + padDur);
        osc.connect(filter);
        filter.connect(g);
        g.connect(bus);
        osc.start(now);
        osc.stop(now + padDur + 0.1);
      });
    }

    // 2. Signature "Introducing NEXORA" sparkling reveal chime at opening & closing
    if ((isIntro && step === 0) || (isClosing && beatInBar === 0 && t < total - 4)) {
      const chimeNotes = isIntro ? [523.25, 659.25, 783.99, 1046.5] : [783.99, 987.77, 1046.5];
      chimeNotes.forEach((f, idx) => {
        const start = now + idx * 0.24;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(isIntro ? 0.26 : 0.2, start + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 2.4);
        osc.connect(g);
        g.connect(bus);
        osc.start(start);
        osc.stop(start + 2.5);
      });
    }

    // 3. Punchier warm sub bass heartbeat pulse during body chapters (gives executive keynote momentum)
    if (!isIntro && !isClosing && beatInBar % 2 === 0) {
      const bass = ctx.createOscillator();
      const bg = ctx.createGain();
      bass.type = 'sine';
      bass.frequency.setValueAtTime(chord.root, now);
      bass.frequency.exponentialRampToValueAtTime(chord.root * 0.52, now + 0.22);
      bg.gain.setValueAtTime(0.001, now);
      bg.gain.linearRampToValueAtTime(0.4, now + 0.02);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      bass.connect(bg);
      bg.connect(bus);
      bass.start(now);
      bass.stop(now + 0.45);
    }

    // 4. Energetic modern plucked tech arpeggio
    if (!isClosing) {
      const noteFreq = chord.arp[step % chord.arp.length];
      const pluck = ctx.createOscillator();
      const pf = ctx.createBiquadFilter();
      const pg = ctx.createGain();
      pluck.type = 'triangle';
      pluck.frequency.setValueAtTime(noteFreq, now);
      pf.type = 'lowpass';
      pf.frequency.setValueAtTime(isIntro ? 1600 : 2500, now);
      pf.frequency.exponentialRampToValueAtTime(520, now + 0.45);
      pg.gain.setValueAtTime(0.0001, now);
      pg.gain.linearRampToValueAtTime(isIntro ? 0.1 : 0.14, now + 0.015);
      pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
      pluck.connect(pf);
      pf.connect(pg);
      pg.connect(bus);
      pluck.start(now);
      pluck.stop(now + 0.55);
    }
  };

  const stopMusicScheduler = () => {
    if (musicTimerRef.current !== null) {
      window.clearInterval(musicTimerRef.current);
      musicTimerRef.current = null;
    }
  };

  const startMusicScheduler = () => {
    stopMusicScheduler();
    beatStepRef.current = Math.floor(currentTimeRef.current / 0.625);
    playMusicalStep();
    musicTimerRef.current = window.setInterval(() => {
      updateMixLevels();
      playMusicalStep();
    }, 625);
  };

  const stopActiveVoice = () => {
    isVoiceSpeakingRef.current = false;
    try {
      if (activeVoiceSourceRef.current) {
        activeVoiceSourceRef.current.stop();
        activeVoiceSourceRef.current.disconnect();
        activeVoiceSourceRef.current = null;
      }
    } catch {}
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    updateMixLevels();
  };

  const stopAudio = () => {
    stopMusicScheduler();
    stopActiveVoice();
    try {
      if (audioCtxRef.current) {
        audioCtxRef.current.close();
        audioCtxRef.current = null;
        musicBusRef.current = null;
        voiceBusRef.current = null;
        mediaDestRef.current = null;
      }
    } catch {}
  };

  const ensureAudioGraph = () => {
    if (audioCtxRef.current) {
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    }
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;

    const ctx = new AudioCtor();
    const dest = ctx.createMediaStreamDestination();

    const musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    musicBus.connect(ctx.destination);
    musicBus.connect(dest);

    const voiceBus = ctx.createGain();
    voiceBus.gain.value = voiceEnabledRef.current ? 1 : 0;
    voiceBus.connect(ctx.destination);
    voiceBus.connect(dest);

    audioCtxRef.current = ctx;
    musicBusRef.current = musicBus;
    voiceBusRef.current = voiceBus;
    mediaDestRef.current = dest;
    return ctx;
  };

  const startFullVoiceAt = (offsetSec: number) => {
    if (!voiceEnabledRef.current) return;
    const buf = fullVoiceBufferRef.current;
    if (!buf || !audioCtxRef.current || !voiceBusRef.current) return;
    stopActiveVoice();
    if (offsetSec >= buf.duration - 0.05) return;
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    const src = audioCtxRef.current.createBufferSource();
    src.buffer = buf;
    src.connect(voiceBusRef.current);
    isVoiceSpeakingRef.current = true;
    updateMixLevels();
    src.onended = () => {
      if (activeVoiceSourceRef.current === src) {
        activeVoiceSourceRef.current = null;
        isVoiceSpeakingRef.current = false;
        updateMixLevels();
      }
    };
    activeVoiceSourceRef.current = src;
    src.start(0, Math.max(0, offsetSec));
  };

  const triggerSceneVoice = (sceneId: number) => {
    if (!voiceEnabledRef.current) return;
    // If studio continuous AI voiceover is loaded, it plays cleanly as one track via startFullVoiceAt
    if (fullVoiceBufferRef.current) return;
    stopActiveVoice();

    if (!recordingRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const line = narrationLinesRef.current[sceneId];
      if (!line) return;
      const utt = new SpeechSynthesisUtterance(line);
      utt.rate = 1.08;
      utt.pitch = 1.06;
      utt.lang = 'en-US';
      isVoiceSpeakingRef.current = true;
      updateMixLevels();
      utt.onend = () => {
        isVoiceSpeakingRef.current = false;
        updateMixLevels();
      };
      utt.onerror = () => {
        isVoiceSpeakingRef.current = false;
        updateMixLevels();
      };
      window.speechSynthesis.speak(utt);
    }
  };

  useEffect(() => {
    const logo = new Image();
    logo.crossOrigin = 'anonymous';
    logo.src = '/assets/aistudio/NEXORA_LOGO_838f0eca.jpg';
    logo.onload = () => {
      logoRef.current = logo;
    };

    const hero = new Image();
    hero.crossOrigin = 'anonymous';
    hero.src = '/src/assets/images/nexora_warehouse_hero_1798117982188.jpg';
    hero.onload = () => {
      heroRef.current = hero;
    };

    authFetch('/api/dashboard')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.kpis) return;
        setLiveStats({
          warehouses: d.warehouseValuation?.length || session?.warehouses?.length || 5,
          inventoryValue: d.kpis.totalInventoryValue || 0,
          revenue: d.kpis.totalRevenue || 0,
          lowStock: d.kpis.lowStockCount || 0,
          openPos: d.kpis.openPoCount || 0,
          warehouseBars: (d.warehouseValuation || []).slice(0, 5),
        });
      })
      .catch(() => {});

    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      stopAudio();
    };
  }, []);

  useEffect(() => {
    updateMixLevels();
  }, [musicVolume, muted, voiceEnabled, isPlaying]);

  const toggleMute = () => {
    const nextMuted = !muted;
    musicMutedRef.current = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted) {
      ensureAudioGraph();
      updateMixLevels();
      if (isPlaying) startMusicScheduler();
    } else {
      stopMusicScheduler();
      updateMixLevels();
    }
  };

  const toggleVoice = () => {
    const nextVoice = !voiceEnabled;
    voiceEnabledRef.current = nextVoice;
    setVoiceEnabled(nextVoice);
    if (nextVoice) {
      ensureAudioGraph();
      // Gently turn on background soundtrack together with voiceover for the full intro experience
      if (muted) {
        musicMutedRef.current = false;
        setMuted(false);
        if (isPlaying) startMusicScheduler();
      }
      updateMixLevels();
      const sc =
        timeline.scenes.find((s) => currentTime >= s.start && currentTime < s.end) ??
        timeline.scenes[0];
      lastTriggeredSceneRef.current = sc.id;
      if (isPlaying) {
        if (fullVoiceBufferRef.current) {
          startFullVoiceAt(currentTime);
        } else {
          triggerSceneVoice(sc.id);
        }
      }
      if (!voiceReady) {
        setStatusMsg({
          text: 'Voiceover and cinematic intro music enabled. Click "Generate AI Voiceover" below for studio-quality Gemini narration included in WebM exports.',
          tone: 'info',
        });
      }
    } else {
      stopActiveVoice();
      updateMixLevels();
    }
  };

  const handleGenerateVoiceover = async () => {
    const ctx = ensureAudioGraph();
    if (!ctx) {
      setStatusMsg({ text: 'Web Audio API is unavailable in this browser.', tone: 'error' });
      return;
    }

    setVoiceGenerating(true);
    setStatusMsg({
      text: `Generating full energetic studio voiceover (${selectedVoice}) in one seamless take...`,
      tone: 'info',
    });
    stopActiveVoice();

    try {
      const lines = SCENE_META.map((s) => (narrationLines[s.id] || DEFAULT_NARRATION[s.id]).trim());
      // Single TTS request for all 8 chapters — avoids Free Tier 3 RPM limit and keeps tone seamless!
      const combinedScript = lines.join(' ... ');

      const res = await authFetch('/api/ai/video-voiceover', {
        method: 'POST',
        body: JSON.stringify({ text: combinedScript, voice: selectedVoice }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate AI voiceover.');
      }

      const rawBuf = base64ToArrayBuffer(data.audioBase64);
      const decoded = await ctx.decodeAudioData(rawBuf);

      // Sync the 8 chapter boundaries proportionally to each narration line's length
      const weights = lines.map((ln) => Math.max(20, ln.length));
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      const targetAudioSpan = Math.max(decoded.duration + 0.6, BASE_TIMELINE.totalDuration - 1.5);
      const nextDurations = weights.map((w) => (w / totalWeight) * targetAudioSpan);
      // Ensure closing card lingers gracefully at least 1.5s past audio end
      nextDurations[nextDurations.length - 1] += 1.5;

      fullVoiceBufferRef.current = decoded;
      setVoiceDurations(nextDurations);
      setVoiceReady(true);

      // Enable both studio voiceover AND energetic intro music automatically
      voiceEnabledRef.current = true;
      musicMutedRef.current = false;
      setVoiceEnabled(true);
      setMuted(false);

      const newTl = buildTimeline(nextDurations);
      timelineRef.current = newTl;
      pausedAtRef.current = 0;
      currentTimeRef.current = 0;
      lastTriggeredSceneRef.current = -1;
      setCurrentTime(0);
      setIsPlaying(true);
      isPlayingRef.current = true;
      updateMixLevels();
      startMusicScheduler();
      startFullVoiceAt(0);

      setStatusMsg({
        text: `Full ${formatClock(newTl.totalDuration)} studio video ready with energetic ${selectedVoice} voiceover & intro soundtrack! Click "Export .WebM Video" to save.`,
        tone: 'info',
      });
    } catch (err) {
      setStatusMsg({
        text:
          err instanceof Error
            ? `${err.message} Browser narration and background music remain available during preview.`
            : 'Unable to generate AI voiceover.',
        tone: 'error',
      });
    } finally {
      setVoiceGenerating(false);
    }
  };

  // Core 8-Scene Canvas Renderer
  const drawFrame = (ctx: CanvasRenderingContext2D, t: number) => {
    const tl = timelineRef.current;
    const sc =
      tl.scenes.find((s) => t >= s.start && t < s.end) ?? tl.scenes[tl.scenes.length - 1];
    const local = Math.max(0, t - sc.start);
    const p = clamp01(local / sc.duration);
    const fadeIn = clamp01(local / 0.65);
    const fadeOut = clamp01((sc.end - t) / 0.55);
    const alpha = Math.min(fadeIn, fadeOut);

    ctx.save();
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    const logo = logoRef.current;
    const hero = heroRef.current;

    const drawBrandBackdrop = (intensity = 1) => {
      const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
      bg.addColorStop(0, C_NAVY);
      bg.addColorStop(0.55, C_DEEP);
      bg.addColorStop(1, '#043d4c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const ox = WIDTH * (0.72 + Math.sin(t * 0.35) * 0.08);
      const oy = HEIGHT * (0.3 + Math.cos(t * 0.25) * 0.08);
      const glow = ctx.createRadialGradient(ox, oy, 20, ox, oy, 480);
      glow.addColorStop(0, `rgba(0, 180, 166, ${0.26 * intensity})`);
      glow.addColorStop(1, 'rgba(0, 180, 166, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      ctx.strokeStyle = 'rgba(0, 180, 166, 0.055)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= WIDTH; gx += 80) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, HEIGHT);
        ctx.stroke();
      }
      for (let gy = 0; gy <= HEIGHT; gy += 80) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(WIDTH, gy);
        ctx.stroke();
      }
    };

    const drawRibbonSweep = (prog: number) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(46, 230, 214, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-120 + prog * 1560, 0);
      ctx.lineTo(-280 + prog * 1560, HEIGHT);
      ctx.stroke();
      ctx.restore();
    };

    const drawHeaderBadge = (kicker: string, chapterNum: number) => {
      ctx.fillStyle = C_TEAL_BRIGHT;
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`0${chapterNum} / 08   ·   ${kicker}`, 86, 98);
    };

    // ================= SCENE 1: LOGO REVEAL & WELCOME =================
    if (sc.id === 0) {
      drawBrandBackdrop(1);
      drawRibbonSweep(p);
      ctx.globalAlpha = alpha;

      const introText = easeOutCubic(clamp01(local / 1.0));
      ctx.globalAlpha = alpha * introText;
      ctx.fillStyle = C_TEAL_BRIGHT;
      ctx.font = '600 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('INTRODUCING', WIDTH / 2, 108);

      const cardScale = 0.88 + easeOutCubic(clamp01(local / 1.6)) * 0.12;
      const cw = 530 * cardScale;
      const ch = 290 * cardScale;
      const cx = (WIDTH - cw) / 2;
      const cy = 148 + (290 - ch) / 2;

      const aura = ctx.createRadialGradient(WIDTH / 2, cy + ch / 2, 40, WIDTH / 2, cy + ch / 2, 350);
      aura.addColorStop(0, 'rgba(0, 180, 166, 0.36)');
      aura.addColorStop(1, 'rgba(0, 180, 166, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      roundRect(ctx, cx, cy, cw, ch, 22);
      ctx.fillStyle = C_WHITE;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 180, 166, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (logo) {
        const pad = 26;
        const aspect = logo.width / logo.height;
        let lw = cw - pad * 2;
        let lh = lw / aspect;
        if (lh > ch - pad * 2) {
          lh = ch - pad * 2;
          lw = lh * aspect;
        }
        ctx.drawImage(logo, (WIDTH - lw) / 2, cy + (ch - lh) / 2, lw, lh);
      } else {
        ctx.fillStyle = C_NAVY;
        ctx.font = '700 58px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('NEXORA', WIDTH / 2, cy + ch / 2 + 18);
      }

      const subAlpha = easeOutCubic(clamp01((local - 1.1) / 1.0));
      ctx.globalAlpha = alpha * subAlpha;
      ctx.fillStyle = C_WHITE;
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(script.brandTagline.toUpperCase(), WIDTH / 2, 496);

      ctx.fillStyle = 'rgba(203, 213, 225, 0.9)';
      ctx.font = '400 22px "Public Sans", sans-serif';
      ctx.fillText(session?.organization?.name || 'XYZ Automotive Parts LLC', WIDTH / 2, 534);

      ctx.fillStyle = 'rgba(185, 214, 220, 0.78)';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.fillText('Fawwaz Creations', WIDTH / 2, 568);
    }

    // ================= SCENE 2: WHY WE BUILT NEXORA & MOTTO =================
    else if (sc.id === 1) {
      drawBrandBackdrop(0.95);
      ctx.globalAlpha = alpha;

      const silos = ['Spreadsheets', 'CRM Tool', 'Stock App', 'Procurement', 'Freight Log', 'Accounting'];
      const mergeProgress = easeOutCubic(clamp01((local - 0.6) / 3.4));
      const centerX = WIDTH / 2;
      const centerY = 468;

      silos.forEach((label, idx) => {
        const angle = (idx / silos.length) * Math.PI * 2 - Math.PI / 2;
        const radius = 265 * (1 - mergeProgress * 0.68);
        const sx = centerX + Math.cos(angle) * radius * 1.48;
        const sy = centerY + Math.sin(angle) * radius * 0.48;

        ctx.strokeStyle = `rgba(46, 230, 214, ${0.15 + mergeProgress * 0.58})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(centerX, centerY);
        ctx.stroke();

        const boxW = 152;
        const boxH = 44;
        roundRect(ctx, sx - boxW / 2, sy - boxH / 2, boxW, boxH, 10);
        ctx.fillStyle = mergeProgress > 0.8 ? 'rgba(0, 180, 166, 0.25)' : 'rgba(6, 44, 66, 0.92)';
        ctx.fill();
        ctx.strokeStyle = mergeProgress > 0.8 ? C_TEAL_BRIGHT : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = C_WHITE;
        ctx.font = '600 14px "Public Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, sx, sy + 5);
      });

      const coreR = 54 + Math.sin(local * 2.5) * 4 + mergeProgress * 12;
      const cGlow = ctx.createRadialGradient(centerX, centerY, 8, centerX, centerY, coreR * 2.2);
      cGlow.addColorStop(0, 'rgba(0, 180, 166, 0.55)');
      cGlow.addColorStop(1, 'rgba(0, 180, 166, 0)');
      ctx.fillStyle = cGlow;
      ctx.beginPath();
      ctx.arc(centerX, centerY, coreR * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(centerX, centerY, coreR, 0, Math.PI * 2);
      ctx.fillStyle = C_WHITE;
      ctx.fill();
      ctx.strokeStyle = C_TEAL_BRIGHT;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = C_NAVY;
      ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('NEXORA', centerX, centerY + 6);

      ctx.fillStyle = C_TEAL_BRIGHT;
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText('02 / 08   ·   WHY WE BUILT NEXORA', WIDTH / 2, 108);

      ctx.fillStyle = C_WHITE;
      ctx.font = '700 52px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(script.mottoHeadline, WIDTH / 2, 178 - (1 - easeOutCubic(p * 3)) * 18);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
      ctx.font = '400 22px "Public Sans", sans-serif';
      wrapText(ctx, script.mottoSubline, WIDTH / 2, 228, 860, 32, 'center');
    }

    // ================= SCENE 3: INVENTORY LEDGER & FIFO =================
    else if (sc.id === 2) {
      ctx.fillStyle = C_NAVY;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      if (hero) {
        const scale = 1.04 + p * 0.1;
        const dw = WIDTH * scale;
        const dh = HEIGHT * scale;
        const dx = -(dw - WIDTH) * (0.2 + p * 0.6);
        const dy = -(dh - HEIGHT) * 0.5;
        ctx.drawImage(hero, dx, dy, dw, dh);
      }
      const scrim = ctx.createLinearGradient(0, 0, WIDTH, 0);
      scrim.addColorStop(0, 'rgba(2, 22, 34, 0.96)');
      scrim.addColorStop(0.58, 'rgba(4, 30, 46, 0.84)');
      scrim.addColorStop(1, 'rgba(5, 102, 116, 0.45)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      ctx.globalAlpha = alpha;
      drawHeaderBadge('INVENTORY & COSTING ENGINE', 3);

      ctx.fillStyle = C_WHITE;
      ctx.font = '700 46px "Plus Jakarta Sans", sans-serif';
      wrapText(ctx, script.inventoryHeadline, 86, 178, 640, 56, 'left');

      const pts = script.inventoryPoints.slice(0, 4);
      pts.forEach((pt, idx) => {
        const enter = easeOutCubic(clamp01((local - 0.5 - idx * 0.45) / 0.65));
        const y = 344 + idx * 62;
        const x = 86 - (1 - enter) * 28;
        ctx.save();
        ctx.globalAlpha = alpha * enter;
        roundRect(ctx, x, y - 34, 410, 48, 10);
        ctx.fillStyle = 'rgba(0, 180, 166, 0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(46, 230, 214, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x + 26, y - 10, 8, 0, Math.PI * 2);
        ctx.fillStyle = C_TEAL_BRIGHT;
        ctx.fill();

        ctx.fillStyle = C_WHITE;
        ctx.font = '600 20px "Public Sans", sans-serif';
        ctx.fillText(pt, x + 50, y - 3);
        ctx.restore();
      });

      const cardEnter = easeOutCubic(clamp01((local - 0.8) / 0.8));
      ctx.save();
      ctx.globalAlpha = alpha * cardEnter;
      roundRect(ctx, 816, 210, 380, 280, 16);
      ctx.fillStyle = 'rgba(4, 30, 46, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 180, 166, 0.62)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = C_TEAL_BRIGHT;
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText('LIVE FIFO LEDGER SNAPSHOT', 850, 260);

      ctx.fillStyle = C_WHITE;
      ctx.font = '700 34px "JetBrains Mono", monospace';
      ctx.fillText(formatAed(liveStats.inventoryValue || 0), 850, 322);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '400 16px "Public Sans", sans-serif';
      ctx.fillText('Every inward & outward move audited', 850, 360);

      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(850, 392);
      ctx.lineTo(1162, 392);
      ctx.stroke();

      ctx.fillStyle = C_TEAL_BRIGHT;
      ctx.font = '600 17px "JetBrains Mono", monospace';
      ctx.fillText(`${liveStats.warehouses} Warehouses  ·  0 Oversells`, 850, 434);
      ctx.restore();
    }

    // ================= SCENE 4: CRM & SALES FULFILLMENT =================
    else if (sc.id === 3) {
      drawBrandBackdrop(1);
      ctx.globalAlpha = alpha;
      drawHeaderBadge('CRM & SALES FULFILLMENT', 4);

      ctx.fillStyle = C_WHITE;
      ctx.font = '700 46px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('From First Enquiry to Verified Invoice', 86, 168);

      ctx.fillStyle = '#b9d6dc';
      ctx.font = '400 20px "Public Sans", sans-serif';
      ctx.fillText('Sales teams see real-time stock and lock inventory automatically before dispatch.', 86, 210);

      const flow = [
        { num: '01', title: 'CRM Lead', desc: 'Capture customer enquiries & account tiers' },
        { num: '02', title: 'Quotation', desc: 'Price accurately with live margin visibility' },
        { num: '03', title: 'Stock Lock', desc: 'Reserve inventory across selected hubs' },
        { num: '04', title: 'Sales Order', desc: 'Trigger warehouse wave picking instantly' },
        { num: '05', title: 'Invoice & AR', desc: 'Auto-post revenue & FIFO cost of goods' },
      ];
      const cw = 202;
      const ch = 228;
      const gap = 24;
      const startX = (WIDTH - (flow.length * cw + (flow.length - 1) * gap)) / 2;
      const cy = 285;

      const beam = easeOutCubic(clamp01((local - 0.3) / 4.2));
      ctx.strokeStyle = 'rgba(148,163,184,0.24)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(startX + cw / 2, cy + ch / 2);
      ctx.lineTo(startX + (flow.length - 1) * (cw + gap) + cw / 2, cy + ch / 2);
      ctx.stroke();

      ctx.strokeStyle = C_TEAL_BRIGHT;
      ctx.beginPath();
      ctx.moveTo(startX + cw / 2, cy + ch / 2);
      ctx.lineTo(startX + cw / 2 + (flow.length - 1) * (cw + gap) * beam, cy + ch / 2);
      ctx.stroke();

      flow.forEach((f, idx) => {
        const x = startX + idx * (cw + gap);
        const lit = clamp01((local - 0.3 - idx * 0.72) / 0.5);
        roundRect(ctx, x, cy, cw, ch, 16);
        ctx.fillStyle = lit > 0.3 ? 'rgba(5, 102, 116, 0.48)' : 'rgba(6, 44, 66, 0.78)';
        ctx.fill();
        ctx.strokeStyle = lit > 0.3 ? C_TEAL_BRIGHT : 'rgba(148,163,184,0.28)';
        ctx.lineWidth = lit > 0.3 ? 2.5 : 1.5;
        ctx.stroke();

        roundRect(ctx, x + 22, cy + 24, 42, 30, 8);
        ctx.fillStyle = lit > 0.3 ? C_TEAL_BRIGHT : 'rgba(255,255,255,0.12)';
        ctx.fill();
        ctx.fillStyle = lit > 0.3 ? C_NAVY : '#cbd5e1';
        ctx.font = '700 14px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(f.num, x + 43, cy + 44);

        ctx.textAlign = 'left';
        ctx.fillStyle = C_WHITE;
        ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(f.title, x + 22, cy + 106);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '400 15px "Public Sans", sans-serif';
        wrapText(ctx, f.desc, x + 22, cy + 144, cw - 44, 22, 'left');
      });
    }

    // ================= SCENE 5: PROCUREMENT & QUALITY CONTROL =================
    else if (sc.id === 4) {
      drawBrandBackdrop(0.95);
      ctx.globalAlpha = alpha;
      drawHeaderBadge('PROCUREMENT & QUALITY CONTROL', 5);

      ctx.fillStyle = C_WHITE;
      ctx.font = '700 46px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Controlled Buying From Supplier to Shelf', 86, 168);

      ctx.fillStyle = '#b9d6dc';
      ctx.font = '400 20px "Public Sans", sans-serif';
      ctx.fillText('Eliminate over-ordering and invoice discrepancies with structured 3-way matching.', 86, 210);

      const cards = [
        { k: 'REORDER ENGINE', v: `${liveStats.lowStock} Alerts`, d: 'Low-stock signals trigger purchase requisitions automatically.' },
        { k: 'RFQ & PURCHASE ORDERS', v: `${liveStats.openPos} Open POs`, d: 'Compare supplier quotes, lead times, and approval thresholds.' },
        { k: 'GRN & QUALITY CHECK', v: '100% Inspected', d: 'Verify delivered counts & create accurate FIFO cost layers.' },
        { k: '3-WAY MATCHING', v: 'PO · GRN · Bill', d: 'Approve supplier invoices only when price and quantity align.' },
      ];

      cards.forEach((c, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const enter = easeOutCubic(clamp01((local - 0.35 - idx * 0.5) / 0.65));
        const x = 86 + col * 566;
        const y = 264 + row * 172 + (1 - enter) * 20;

        ctx.save();
        ctx.globalAlpha = alpha * enter;
        roundRect(ctx, x, y, 540, 148, 14);
        ctx.fillStyle = 'rgba(6, 44, 66, 0.85)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 180, 166, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = C_TEAL_BRIGHT;
        ctx.font = '600 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(c.k, x + 28, y + 40);

        ctx.fillStyle = C_WHITE;
        ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(c.v, x + 28, y + 82);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '400 16px "Public Sans", sans-serif';
        wrapText(ctx, c.d, x + 28, y + 116, 484, 22, 'left');
        ctx.restore();
      });
    }

    // ================= SCENE 6: MULTI-WAREHOUSE & FREIGHT =================
    else if (sc.id === 5) {
      drawBrandBackdrop(1);
      ctx.globalAlpha = alpha;
      drawHeaderBadge('MULTI-WAREHOUSE & LOGISTICS', 6);

      ctx.fillStyle = C_WHITE;
      ctx.font = '700 46px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Every Hub, Bin, and Shipment Connected', 86, 168);

      // Left: Hub network visual
      const hubs = [
        { code: 'WH-DXB', label: 'Dubai Main', x: 320, y: 390, main: true },
        { code: 'WH-AUH', label: 'Abu Dhabi', x: 165, y: 495, main: false },
        { code: 'WH-SHJ', label: 'Sharjah', x: 465, y: 315, main: false },
        { code: 'WH-RAK', label: 'Ras Al Khaimah', x: 495, y: 490, main: false },
        { code: 'WH-ALN', label: 'Al Ain', x: 195, y: 305, main: false },
      ];

      hubs.slice(1).forEach((h, idx) => {
        const lineP = easeOutCubic(clamp01((local - 0.3 - idx * 0.35) / 1.0));
        ctx.strokeStyle = 'rgba(46, 230, 214, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(hubs[0].x, hubs[0].y);
        ctx.lineTo(
          hubs[0].x + (h.x - hubs[0].x) * lineP,
          hubs[0].y + (h.y - hubs[0].y) * lineP,
        );
        ctx.stroke();

        // Moving transfer dot
        const dp = (local * 0.45 + idx * 0.25) % 1;
        const dx = hubs[0].x + (h.x - hubs[0].x) * dp;
        const dy = hubs[0].y + (h.y - hubs[0].y) * dp;
        ctx.beginPath();
        ctx.arc(dx, dy, 5, 0, Math.PI * 2);
        ctx.fillStyle = C_TEAL_BRIGHT;
        ctx.fill();
      });

      hubs.forEach((h) => {
        const r = h.main ? 44 : 32;
        ctx.beginPath();
        ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
        ctx.fillStyle = h.main ? C_TEAL : 'rgba(6, 44, 66, 0.95)';
        ctx.fill();
        ctx.strokeStyle = h.main ? C_WHITE : C_TEAL_BRIGHT;
        ctx.lineWidth = h.main ? 3 : 2;
        ctx.stroke();

        ctx.fillStyle = h.main ? C_NAVY : C_WHITE;
        ctx.font = h.main ? '700 13px "JetBrains Mono", monospace' : '600 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(h.code, h.x, h.y + 4);
      });

      // Right: Operational capability list
      const ops = [
        { title: 'Zone, Rack & Bin Control', sub: 'Exact putaway coordinates for fast retrieval' },
        { title: 'Wave & FIFO Picking Tasks', sub: 'Dispatch oldest stock layers first automatically' },
        { title: 'Inter-Warehouse Transfers', sub: 'Two-step in-transit tracking with zero loss' },
        { title: 'Freight & ETA Timeline', sub: 'Live carrier status from port to proof of delivery' },
      ];
      ops.forEach((op, idx) => {
        const enter = easeOutCubic(clamp01((local - 0.5 - idx * 0.45) / 0.6));
        const y = 266 + idx * 82;
        ctx.save();
        ctx.globalAlpha = alpha * enter;
        roundRect(ctx, 646, y, 548, 66, 12);
        ctx.fillStyle = 'rgba(5, 102, 116, 0.25)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(46, 230, 214, 0.42)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = C_WHITE;
        ctx.font = '700 19px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(op.title, 674, y + 29);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '400 14px "Public Sans", sans-serif';
        ctx.fillText(op.sub, 674, y + 51);
        ctx.restore();
      });
    }

    // ================= SCENE 7: FINANCE & LIVE INTELLIGENCE =================
    else if (sc.id === 6) {
      drawBrandBackdrop(1);
      ctx.globalAlpha = alpha;
      drawHeaderBadge('FINANCE, RECEIVABLES & LIVE BI', 7);

      ctx.fillStyle = C_WHITE;
      ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
      wrapText(ctx, script.metricsHeadline, 86, 166, 820, 52, 'left');

      const kpis = [
        { label: 'WAREHOUSES', val: `${liveStats.warehouses} Hubs` },
        { label: 'SALES VALUE', val: formatAed(liveStats.revenue || 0) },
        { label: 'REORDER ALERTS', val: `${liveStats.lowStock} SKUs` },
        { label: 'LEDGER STATUS', val: '100% Synced' },
      ];
      kpis.forEach((k, idx) => {
        const kx = 86 + idx * 282;
        roundRect(ctx, kx, 224, 260, 104, 12);
        ctx.fillStyle = 'rgba(6, 44, 66, 0.88)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 180, 166, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#99d5d0';
        ctx.font = '600 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(k.label, kx + 22, 260);

        ctx.fillStyle = C_WHITE;
        ctx.font = '700 24px "JetBrains Mono", monospace';
        ctx.fillText(k.val, kx + 22, 300);
      });

      const bars =
        liveStats.warehouseBars.length > 0
          ? liveStats.warehouseBars
          : [
              { warehouse: 'WH-DXB', valuation: 480 },
              { warehouse: 'WH-AUH', valuation: 240 },
              { warehouse: 'WH-SHJ', valuation: 185 },
              { warehouse: 'WH-RAK', valuation: 145 },
              { warehouse: 'WH-ALN', valuation: 110 },
            ];
      const maxVal = Math.max(...bars.map((b) => b.valuation), 1);
      const chartY = 588;
      const chartH = 205;

      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(86, chartY);
      ctx.lineTo(WIDTH - 86, chartY);
      ctx.stroke();

      bars.forEach((b, idx) => {
        const barW = 140;
        const bx = 136 + idx * 212;
        const grow = easeOutCubic(clamp01((local - 0.35 - idx * 0.28) / 1.2));
        const bh = Math.max(22, (b.valuation / maxVal) * chartH * grow);

        const grad = ctx.createLinearGradient(bx, chartY - bh, bx, chartY);
        grad.addColorStop(0, C_TEAL_BRIGHT);
        grad.addColorStop(1, C_OCEAN);
        roundRect(ctx, bx, chartY - bh, barW, bh, 8);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 15px "JetBrains Mono", monospace';
        ctx.fillText(b.warehouse, bx + barW / 2, chartY + 28);
      });
    }

    // ================= SCENE 8: CLOSING BRAND CARD =================
    else {
      ctx.fillStyle = C_WHITE;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      ctx.fillStyle = C_TEAL;
      ctx.fillRect(0, HEIGHT - 10, WIDTH, 10);
      ctx.fillStyle = C_NAVY;
      ctx.fillRect(0, HEIGHT - 10, WIDTH * 0.55, 10);

      ctx.globalAlpha = clamp01(local / 0.8);
      if (logo) {
        const aspect = logo.width / logo.height;
        const lh = 250;
        const lw = lh * aspect;
        ctx.drawImage(logo, (WIDTH - lw) / 2, 110, lw, lh);
      } else {
        ctx.fillStyle = C_NAVY;
        ctx.font = '700 72px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('NEXORA', WIDTH / 2, 250);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = C_NAVY;
      ctx.font = '700 42px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(script.closingHeadline, WIDTH / 2, 444);

      ctx.fillStyle = C_OCEAN;
      ctx.font = '600 22px "Public Sans", sans-serif';
      ctx.fillText(script.closingCta, WIDTH / 2, 496);

      ctx.fillStyle = '#64748b';
      ctx.font = '500 15px "JetBrains Mono", monospace';
      ctx.fillText(
        `${session?.organization?.name || 'XYZ Automotive Parts LLC'}   ·   ONE SOURCE OF TRUTH`,
        WIDTH / 2,
        546,
      );

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.fillText('Fawwaz Creations', WIDTH / 2, 576);
    }

    // ================= SUBTITLE CAPTION STRIP =================
    if (showCaptions) {
      const line = narrationLines[sc.id] || DEFAULT_NARRATION[sc.id];
      if (line) {
        ctx.save();
        ctx.globalAlpha = 0.94;
        ctx.font = '500 17px "Public Sans", sans-serif';
        const bx = 68;
        const bw = WIDTH - 136;
        const maxTextW = bw - 56;
        const words = line.split(' ');
        const wrapped: string[] = [];
        let cur = '';
        for (const w of words) {
          const test = cur ? `${cur} ${w}` : w;
          if (ctx.measureText(test).width > maxTextW && cur) {
            wrapped.push(cur);
            cur = w;
          } else {
            cur = test;
          }
        }
        if (cur) wrapped.push(cur);
        const lh = 22;
        const bh = Math.max(46, wrapped.length * lh + 20);
        const by = HEIGHT - bh - 18;
        roundRect(ctx, bx, by, bw, bh, 10);
        ctx.fillStyle = sc.id === 7 ? 'rgba(4, 30, 46, 0.92)' : 'rgba(2, 18, 28, 0.84)';
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        wrapped.forEach((ln, idx) => {
          ctx.fillText(ln, WIDTH / 2, by + 26 + idx * lh);
        });
        ctx.restore();
      }
    }

    ctx.restore();
  };

  // Playback animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!isPlaying) {
      stopActiveVoice();
      stopMusicScheduler();
      drawFrame(ctx, currentTime);
      return;
    }

    if (!musicMutedRef.current) {
      ensureAudioGraph();
      updateMixLevels();
      startMusicScheduler();
    }
    if (voiceEnabledRef.current && fullVoiceBufferRef.current && !activeVoiceSourceRef.current) {
      ensureAudioGraph();
      startFullVoiceAt(pausedAtRef.current);
    }

    startTimeRef.current = performance.now() - pausedAtRef.current * 1000;
    const tick = (now: number) => {
      const total = timelineRef.current.totalDuration;
      const elapsed = (now - startTimeRef.current) / 1000;
      currentTimeRef.current = elapsed;

      if (elapsed >= total) {
        stopActiveVoice();
        stopMusicScheduler();
        if (recorderRef.current && recorderRef.current.state === 'recording') {
          recorderRef.current.stop();
        }
        pausedAtRef.current = 0;
        currentTimeRef.current = 0;
        lastTriggeredSceneRef.current = -1;
        setCurrentTime(total);
        drawFrame(ctx, total - 0.05);
        setIsPlaying(false);
        return;
      }

      const sc =
        timelineRef.current.scenes.find((s) => elapsed >= s.start && elapsed < s.end) ??
        timelineRef.current.scenes[timelineRef.current.scenes.length - 1];
      if (sc.id !== lastTriggeredSceneRef.current) {
        lastTriggeredSceneRef.current = sc.id;
        triggerSceneVoice(sc.id);
      }

      updateMixLevels();
      setCurrentTime(elapsed);
      drawFrame(ctx, elapsed);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      stopMusicScheduler();
    };
  }, [isPlaying, script, liveStats, showCaptions, narrationLines, timeline]);

  const handlePlayPause = () => {
    if (isPlaying) {
      stopActiveVoice();
      stopMusicScheduler();
      pausedAtRef.current = currentTime;
      setIsPlaying(false);
    } else {
      ensureAudioGraph();
      if (currentTime >= timeline.totalDuration - 0.1) {
        pausedAtRef.current = 0;
        currentTimeRef.current = 0;
        lastTriggeredSceneRef.current = -1;
        setCurrentTime(0);
      } else {
        pausedAtRef.current = currentTime;
        lastTriggeredSceneRef.current = -1;
      }
      setIsPlaying(true);
    }
  };

  const handleRestart = () => {
    ensureAudioGraph();
    stopActiveVoice();
    pausedAtRef.current = 0;
    currentTimeRef.current = 0;
    lastTriggeredSceneRef.current = -1;
    setCurrentTime(0);
    setIsPlaying(true);
    if (voiceEnabledRef.current && fullVoiceBufferRef.current) {
      startFullVoiceAt(0);
    }
  };

  const handleSeek = (sec: number) => {
    stopActiveVoice();
    const clamped = Math.max(0, Math.min(timeline.totalDuration - 0.05, sec));
    pausedAtRef.current = clamped;
    currentTimeRef.current = clamped;
    lastTriggeredSceneRef.current = -1;
    setCurrentTime(clamped);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) drawFrame(ctx, clamped);
    if (isPlaying) {
      startTimeRef.current = performance.now() - clamped * 1000;
      if (voiceEnabledRef.current && fullVoiceBufferRef.current) {
        startFullVoiceAt(clamped);
      }
    }
  };

  const handleFullscreen = () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else el.requestFullscreen?.();
  };

  const handleRecordVideo = () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setStatusMsg({ text: 'Video recording is not supported in this browser.', tone: 'error' });
      return;
    }

    const audioCtx = ensureAudioGraph();
    musicMutedRef.current = false;
    setMuted(false);
    if (voiceReady) {
      voiceEnabledRef.current = true;
      setVoiceEnabled(true);
    }
    updateMixLevels();

    const includeAudio = Boolean(audioCtx && mediaDestRef.current);
    setStatusMsg({
      text: `Recording full ${formatClock(timeline.totalDuration)} HD video WITH intro soundtrack${voiceReady ? ' & AI voiceover' : ''} (1280×720)... Keep this tab open until finished.`,
      tone: 'info',
    });

    setDownloadUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    const videoStream = canvas.captureStream(30);
    const combinedTracks = [...videoStream.getVideoTracks()];
    if (includeAudio && mediaDestRef.current) {
      combinedTracks.push(...mediaDestRef.current.stream.getAudioTracks());
    }
    const stream = new MediaStream(combinedTracks);

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';

    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 4_500_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setRecording(false);
      // Automatically trigger download so user gets their file right away
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nexora-brand-video.webm';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setStatusMsg({
        text: `Download started! Your full ${formatClock(timeline.totalDuration)} NEXORA brand video (nexora-brand-video.webm) is also ready below.`,
        tone: 'info',
      });
    };

    recorderRef.current = recorder;
    setRecording(true);
    recordingRef.current = true;
    stopActiveVoice();
    pausedAtRef.current = 0;
    currentTimeRef.current = 0;
    lastTriggeredSceneRef.current = -1;
    setCurrentTime(0);
    recorder.start();
    setIsPlaying(true);
    isPlayingRef.current = true;
    startMusicScheduler();
    if (voiceReady && fullVoiceBufferRef.current) {
      startFullVoiceAt(0);
    }
  };

  const handleGenerateScript = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiLoading(true);
    setStatusMsg(null);
    try {
      const res = await authFetch('/api/ai/video-script', {
        method: 'POST',
        body: JSON.stringify({ prompt: aiPrompt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to customize script.');
      if (data.script) {
        setScript(data.script);
        if (Array.isArray(data.script.narrationLines) && data.script.narrationLines.length === 8) {
          setNarrationLines(data.script.narrationLines);
          fullVoiceBufferRef.current = null;
          setVoiceDurations(SCENE_META.map((s) => s.baseDuration));
          setVoiceReady(false);
        }
        pausedAtRef.current = 0;
        currentTimeRef.current = 0;
        lastTriggeredSceneRef.current = -1;
        setCurrentTime(0);
        setIsPlaying(true);
        setStatusMsg({
          text: 'AI updated all 8 chapters and narration lines. Click "Generate AI Voiceover" to voice the new script.',
          tone: 'info',
        });
      }
    } catch (err) {
      setStatusMsg({ text: err instanceof Error ? err.message : 'Unable to customize script.', tone: 'error' });
    } finally {
      setAiLoading(false);
    }
  };

  const activeScene =
    timeline.scenes.find((s) => currentTime >= s.start && currentTime < s.end) ??
    timeline.scenes[timeline.scenes.length - 1];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-nexora-navy">
            NEXORA Brand Video Studio
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Full {formatClock(timeline.totalDuration)} 8-chapter presentation with cinematic intro soundtrack, auto-paced AI voiceover, and live ERP data
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {downloadUrl ? (
            <>
              <a
                href={downloadUrl}
                download="nexora-brand-video.webm"
                className="h-9 px-4 bg-nexora-teal-dark hover:bg-nexora-ocean text-white text-xs font-medium rounded-md flex items-center gap-2 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download Video (.WebM)
              </a>
              <button
                type="button"
                onClick={handleRecordVideo}
                disabled={recording || voiceGenerating}
                className="h-9 px-3.5 bg-white border border-nexora-border text-nexora-navy hover:bg-slate-50 text-xs font-medium rounded-md flex items-center gap-1.5 disabled:opacity-60 cursor-pointer transition-colors"
              >
                <Film className="w-3.5 h-3.5" />
                Re-record
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleRecordVideo}
              disabled={recording || voiceGenerating}
              className="h-9 px-4 bg-nexora-teal-dark hover:bg-nexora-ocean text-white text-xs font-medium rounded-md flex items-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {recording
                ? `Recording ${formatClock(currentTime)} / ${formatClock(timeline.totalDuration)}...`
                : 'Download Video (.WebM)'}
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div
          className={`px-4 py-3 rounded-md border text-sm ${
            statusMsg.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-nexora-teal-soft border-nexora-teal/30 text-nexora-navy'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Cinema Canvas Player */}
      <div ref={wrapRef} className="bg-nexora-navy border border-nexora-border rounded-xl overflow-hidden">
        <div className="relative aspect-video w-full bg-nexora-navy">
          <canvas
            ref={canvasRef}
            width={WIDTH}
            height={HEIGHT}
            onClick={handlePlayPause}
            className="w-full h-full object-contain cursor-pointer block"
          />
          {recording && (
            <div className="absolute top-4 right-4 px-3 py-1 rounded-md bg-red-600/90 text-white text-xs font-mono font-semibold">
              REC · {formatClock(currentTime)} / {formatClock(timeline.totalDuration)}
            </div>
          )}
        </div>

        {/* Transport Bar */}
        <div className="px-4 py-3 bg-[#031723] border-t border-white/10 space-y-2.5">
          <input
            type="range"
            min={0}
            max={timeline.totalDuration}
            step={0.1}
            value={Math.min(currentTime, timeline.totalDuration)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="w-full accent-[#00b4a6] cursor-pointer h-1.5"
            aria-label="Video timeline"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePlayPause}
                className="h-8 px-3 rounded bg-nexora-teal hover:bg-nexora-teal-dark text-nexora-navy font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="h-8 w-8 rounded bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                title="Restart video"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleVoice}
                className={`h-8 px-2.5 rounded flex items-center gap-1.5 cursor-pointer transition-colors ${
                  voiceEnabled
                    ? 'bg-nexora-teal/25 text-nexora-teal border border-nexora-teal/40'
                    : 'bg-white/10 hover:bg-white/20 text-slate-300'
                }`}
                title={voiceEnabled ? 'Disable voiceover narration' : 'Enable voiceover narration'}
              >
                {voiceEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>{voiceEnabled ? 'Voice On' : 'Voice Off'}</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className={`h-8 px-2.5 rounded flex items-center gap-1.5 cursor-pointer transition-colors ${
                  !muted
                    ? 'bg-nexora-teal/20 text-nexora-teal border border-nexora-teal/35'
                    : 'bg-white/10 hover:bg-white/20 text-slate-300'
                }`}
                title={muted ? 'Enable cinematic intro soundtrack' : 'Mute background soundtrack'}
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{muted ? 'Music Off' : 'Music On'}</span>
              </button>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={musicVolume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setMusicVolume(v);
                  musicVolumeRef.current = v;
                  if (muted) {
                    musicMutedRef.current = false;
                    setMuted(false);
                    ensureAudioGraph();
                    if (isPlaying) startMusicScheduler();
                  }
                  updateMixLevels();
                }}
                className="w-20 accent-[#00b4a6] cursor-pointer h-1.5"
                title="Background music level"
                aria-label="Background music volume"
              />
              <button
                type="button"
                onClick={() => setShowCaptions((c) => !c)}
                className={`h-8 px-2.5 rounded cursor-pointer transition-colors ${
                  showCaptions ? 'bg-white/20 text-white' : 'bg-white/5 hover:bg-white/15 text-slate-400'
                }`}
                title="Toggle subtitle captions"
              >
                CC
              </button>
              <span className="font-mono text-xs text-slate-300 ml-1 tabular-nums">
                {formatClock(currentTime)} / {formatClock(timeline.totalDuration)}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-slate-400">
                Chapter: <span className="text-white font-medium">{activeScene.label}</span>
              </span>
              <button
                type="button"
                onClick={handleFullscreen}
                className="h-8 w-8 rounded bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                title="Fullscreen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 8 Scene Chapters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {timeline.scenes.map((s) => {
          const isActive = activeScene.id === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSeek(s.start)}
              className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                isActive
                  ? 'bg-nexora-teal-soft border-nexora-teal text-nexora-navy'
                  : 'bg-white border-nexora-border text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div className="font-mono text-[10px] text-nexora-teal-dark font-semibold">
                0{s.id + 1} · {formatClock(s.start)}
              </div>
              <div className="text-xs font-semibold mt-0.5 truncate">{s.label}</div>
            </button>
          );
        })}
      </div>

      {/* Studio Voiceover Controls & Narration Editor */}
      <div className="bg-white border border-nexora-border rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-nexora-teal-dark" />
              <h2 className="font-display text-sm font-semibold text-nexora-navy">
                AI Voiceover & Cinematic Soundtrack ({formatClock(timeline.totalDuration)})
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Each chapter automatically stretches to fit your spoken line so nothing ever cuts off. The intro music ducks softly underneath the narrator and resolves cleanly at the end.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedVoice}
              onChange={(e) => {
                setSelectedVoice(e.target.value as (typeof VOICE_OPTIONS)[number]['id']);
                fullVoiceBufferRef.current = null;
                setVoiceDurations(SCENE_META.map((s) => s.baseDuration));
                setVoiceReady(false);
              }}
              aria-label="Narrator voice"
              className="h-9 px-3 text-xs bg-nexora-canvas border border-nexora-border rounded-md text-nexora-navy focus:outline-none focus:ring-2 focus:ring-nexora-teal/30"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleGenerateVoiceover}
              disabled={voiceGenerating || recording}
              className="h-9 px-4 bg-nexora-navy hover:bg-nexora-navy-hover text-white text-xs font-medium rounded-md flex items-center gap-2 disabled:opacity-60 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Mic className="w-3.5 h-3.5" />
              {voiceGenerating
                ? 'Generating Voiceover...'
                : voiceReady
                  ? 'Regenerate AI Voiceover'
                  : 'Generate AI Voiceover'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {timeline.scenes.map((s) => (
            <label key={s.id} className="block space-y-1">
              <span className="font-mono text-[10px] font-semibold uppercase text-nexora-teal-dark">
                0{s.id + 1} · {s.label} ({formatClock(s.start)}–{formatClock(s.end)})
              </span>
              <textarea
                rows={2}
                value={narrationLines[s.id] ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setNarrationLines((prev) => {
                    const next = [...prev];
                    next[s.id] = val;
                    return next;
                  });
                  fullVoiceBufferRef.current = null;
                  setVoiceReady(false);
                }}
                className="w-full p-2.5 text-xs bg-nexora-canvas border border-nexora-border rounded-md focus:outline-none focus:ring-2 focus:ring-nexora-teal/30 resize-none"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Free AI Script Customizer */}
      <form onSubmit={handleGenerateScript} className="bg-white border border-nexora-border rounded-lg p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-nexora-teal-dark" />
          <h2 className="font-display text-sm font-semibold text-nexora-navy">
            Customize All 8 Chapters with AI
          </h2>
        </div>
        <p className="text-xs text-slate-500">
          Tailor the complete 1-minute+ storyline and voiceover script for any audience—investors, automotive distributors, FMCG operations, or wholesale buyers.
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="e.g., Executive pitch explaining NEXORA for multi-branch automotive spare parts teams..."
            className="flex-1 h-10 px-3 text-sm bg-nexora-canvas border border-nexora-border rounded-md focus:outline-none focus:ring-2 focus:ring-nexora-teal/30"
          />
          <button
            type="submit"
            disabled={aiLoading}
            className="h-10 px-4 bg-nexora-navy hover:bg-nexora-navy-hover text-white text-xs font-medium rounded-md flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {aiLoading ? 'Rewriting...' : 'Rewrite Script'}
          </button>
          <button
            type="button"
            onClick={() => {
              setScript(DEFAULT_SCRIPT);
              setNarrationLines(DEFAULT_NARRATION);
              fullVoiceBufferRef.current = null;
              setVoiceDurations(SCENE_META.map((s) => s.baseDuration));
              setVoiceReady(false);
              setAiPrompt('');
              handleRestart();
            }}
            className="h-10 px-3 bg-white border border-nexora-border text-slate-700 hover:bg-slate-50 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer"
          >
            Reset Default
          </button>
        </div>
      </form>
    </div>
  );
}
