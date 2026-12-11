'use client';

import type { LocalCapture } from '@/lib/local-db';
import {
  Camera,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Highlighter,
  Sparkles,
} from 'lucide-react';

interface CaptureCardProps {
  capture: LocalCapture;
  onOpen: (capture: LocalCapture) => void;
  onSelectConcept: (concept: string) => void;
}

const TYPE_META = {
  screenshot: { label: 'Screenshot', icon: Camera, badge: 'bg-purple-500/15 text-purple-300 border-purple-500/30' },
  highlight: { label: 'Highlight', icon: Highlighter, badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  webpage: { label: 'Webpage', icon: Globe, badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  note: { label: 'Quick Note', icon: FileText, badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
} as const;

export function CaptureCard({ capture, onOpen, onSelectConcept }: CaptureCardProps) {
  const meta = TYPE_META[capture.type];
  const Icon = meta.icon;
  const previewImage = capture.screenshot_url || capture.image_data_url;
  const formattedDate = new Date(capture.captured_at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <article
      onClick={() => onOpen(capture)}
      className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[#22293f] bg-[#131724] p-4 transition hover:border-indigo-500/50 hover:bg-[#161c2c]"
    >
      <div>
        {/* Header badges */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.badge}`}>
            <Icon className="h-3 w-3" />
            {meta.label}
          </span>

          <div className="flex items-center gap-1.5">
            {capture.needs_visual_analysis && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                OCR Only · Pending Vision
              </span>
            )}
            {capture.notebook && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-slate-300">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: capture.notebook.color }}
                />
                {capture.notebook.name}
              </span>
            )}
          </div>
        </div>

        {/* Screenshot thumbnail */}
        {previewImage && (
          <div className="mb-3 overflow-hidden rounded-xl border border-[#252d44] bg-[#0b0d14]">
            <img
              src={previewImage}
              alt={capture.title}
              className="h-36 w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
            />
          </div>
        )}

        {/* Title */}
        <h3 className="mb-1.5 line-clamp-2 text-sm font-semibold text-white group-hover:text-indigo-300">
          {capture.title}
        </h3>

        {/* Summary or Visual Explanation */}
        {capture.visual_explanation ? (
          <div className="mb-3 rounded-lg bg-indigo-950/30 p-2.5 text-xs leading-relaxed text-slate-300 ring-1 ring-indigo-500/20">
            <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-300">
              <Eye className="h-3 w-3" /> AI Visual Insight
            </div>
            <p className="line-clamp-3">{capture.visual_explanation}</p>
          </div>
        ) : (
          capture.summary && (
            <p className="mb-3 line-clamp-3 text-xs leading-relaxed text-slate-400">
              {capture.summary}
            </p>
          )
        )}

        {/* Concept chips */}
        {capture.key_concepts.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {capture.key_concepts.slice(0, 4).map((concept) => (
              <button
                key={concept}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectConcept(concept);
                }}
                className="rounded-md bg-[#1c2337] px-2 py-0.5 text-[11px] text-slate-300 transition hover:bg-indigo-600/30 hover:text-indigo-200"
              >
                #{concept}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer metadata */}
      <div className="flex items-center justify-between border-t border-[#1e2538] pt-2.5 text-[11px] text-slate-500">
        <span className="flex items-center gap-1">
          <Clock className="h-3 w-3" />
          {formattedDate}
        </span>

        <div className="flex items-center gap-2">
          {capture.source_domain && (
            <span className="flex items-center gap-1 truncate max-w-[120px] text-slate-400">
              <ExternalLink className="h-3 w-3" />
              {capture.source_domain}
            </span>
          )}
          <span className="flex items-center gap-0.5 text-[10px] text-slate-500" title={`Processed via ${capture.ai_provider}`}>
            <Sparkles className="h-2.5 w-2.5" />
            {capture.ai_provider}
          </span>
        </div>
      </div>
    </article>
  );
}
