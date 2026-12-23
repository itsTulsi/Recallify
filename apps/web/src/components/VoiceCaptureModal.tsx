'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Sparkles, Square, X } from 'lucide-react';

interface VoiceCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (params: { title?: string; transcript: string }) => Promise<void>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function VoiceCaptureModal({ open, onClose, onSubmit }: VoiceCaptureModalProps) {
  const [recording, setRecording] = useState(false);
  const [title, setTitle] = useState('');
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speechSupported, setSpeechSupported] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const keepRecordingRef = useRef(false);

  function stopAudioResources() {
    keepRecordingRef.current = false;
    setRecording(false);
    setInterim('');
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already stopped
    }
    recognitionRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close().catch(() => undefined);
    }
    audioCtxRef.current = null;
  }

  useEffect(() => {
    if (!open) {
      stopAudioResources();
      setError(null);
    }
    return () => stopAudioResources();
  }, [open]);

  if (!open) return null;

  async function startRecording() {
    setError(null);
    keepRecordingRef.current = true;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is unavailable in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setRecording(true);

      // Web Audio live waveform analyser
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const draw = () => {
        if (!keepRecordingRef.current) return;
        const canvas = canvasRef.current;
        if (canvas) {
          const g = canvas.getContext('2d');
          if (g) {
            analyser.getByteFrequencyData(data);
            g.clearRect(0, 0, canvas.width, canvas.height);
            const bars = 32;
            const barWidth = Math.max(4, Math.floor((canvas.width - (bars - 1) * 4) / bars));
            const mid = canvas.height / 2;
            for (let i = 0; i < bars; i++) {
              const v = (data[i] ?? 0) / 255;
              const h = Math.max(6, Math.round(v * (canvas.height - 12)));
              const x = i * (barWidth + 4);
              const y = mid - h / 2;
              g.fillStyle = v > 0.45 ? '#2F6FEB' : '#64748B';
              g.beginPath();
              g.roundRect(x, y, barWidth, h, 4);
              g.fill();
            }
          }
        }
        rafRef.current = requestAnimationFrame(draw);
      };
      draw();

      // Web Speech API live transcription
      const SpeechRec = (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionLike;
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }
      ).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

      if (!SpeechRec) {
        setSpeechSupported(false);
        return;
      }

      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = navigator.language || 'en-US';

      rec.onresult = (event) => {
        let finalAdd = '';
        let interimText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const r = event.results[i];
          const text = r?.[0]?.transcript ?? '';
          if (r?.isFinal) finalAdd += `${text} `;
          else interimText += text;
        }
        if (finalAdd) {
          setTranscript((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${finalAdd}`.trimStart());
        }
        setInterim(interimText);
      };

      rec.onerror = (ev) => {
        if (ev.error && ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setError(`Speech recognition notice: ${ev.error}. You can still edit text manually.`);
        }
      };

      rec.onend = () => {
        if (keepRecordingRef.current) {
          try {
            rec.start();
          } catch {
            // Ignore restart collision
          }
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch (err) {
      stopAudioResources();
      setError(err instanceof Error ? err.message : 'Could not start microphone.');
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const combined = `${transcript}${interim ? ` ${interim}` : ''}`.trim();
    if (!combined) {
      setError('Speak a note or type a summary first.');
      return;
    }
    stopAudioResources();
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        title: title.trim() || undefined,
        transcript: combined,
      });
      setTitle('');
      setTranscript('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save voice note.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/15 bg-navy px-6 py-4 text-white">
          <div className="flex items-center gap-2">
            <Mic className="h-5 w-5 text-sky-300" />
            <h2 className="text-base font-semibold">Voice Capture</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice capture"
            className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-6">
          {/* Live Waveform Canvas */}
          <div className="rounded-2xl border border-line bg-canvas p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-muted">
                {recording ? 'Listening — speak naturally…' : 'Press Start Recording to capture audio & transcript'}
              </span>
              {recording ? (
                <button
                  type="button"
                  onClick={stopAudioResources}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-navy-hi"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Start Recording
                </button>
              )}
            </div>

            <canvas
              ref={canvasRef}
              width={440}
              height={72}
              className="h-[72px] w-full rounded-xl bg-white/60 dark:bg-slate-900/50"
            />

            {!speechSupported && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-amber-700">
                <MicOff className="h-3.5 w-3.5" />
                Live speech-to-text is not available in this browser — type or paste notes below.
              </div>
            )}
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional — AI generates if blank)"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
          />

          <textarea
            rows={4}
            value={`${transcript}${interim ? ` ${interim}` : ''}`}
            onChange={(e) => {
              setInterim('');
              setTranscript(e.target.value);
            }}
            placeholder="Your spoken words appear here live..."
            className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
          />

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-medium text-muted hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy-hi disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {saving ? 'Saving…' : 'Save & Analyze'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
