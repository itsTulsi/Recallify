'use client';

import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

interface RichMarkdownProps {
  content: string;
  className?: string;
}

export function RichMarkdown({ content, className = '' }: RichMarkdownProps) {
  return (
    <div className={`recallify-markdown text-[15px] leading-relaxed text-ink ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          h1: ({ children }) => <h3 className="mb-2 mt-4 text-lg font-bold text-ink first:mt-0">{children}</h3>,
          h2: ({ children }) => <h4 className="mb-2 mt-4 text-base font-bold text-ink first:mt-0">{children}</h4>,
          h3: ({ children }) => <h5 className="mb-1.5 mt-3 text-sm font-bold text-ink first:mt-0">{children}</h5>,
          p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
          ul: ({ children }) => <ul className="mb-3 list-disc space-y-1.5 pl-5 marker:text-ink last:mb-0">{children}</ul>,
          ol: ({ children }) => <ol className="mb-3 list-decimal space-y-1.5 pl-5 last:mb-0">{children}</ol>,
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-r-lg border-l-4 border-accent bg-accent-soft px-4 py-2.5 text-ink">
              {children}
            </blockquote>
          ),
          code: ({ className: codeClass, children, ...props }) => {
            const isBlock = Boolean(codeClass?.includes('language-'));
            if (isBlock) {
              return (
                <code
                  className={`block overflow-x-auto rounded-xl bg-side p-3.5 font-mono text-xs text-slate-100 ${codeClass ?? ''}`}
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <code className="rounded bg-chip px-1.5 py-0.5 font-mono text-[13px] font-medium text-navy" {...props}>
                {children}
              </code>
            );
          },
          pre: ({ children }) => <pre className="my-3 overflow-x-auto rounded-xl">{children}</pre>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse text-left text-sm">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-line bg-canvas px-3 py-2 font-semibold text-ink">{children}</th>
          ),
          td: ({ children }) => <td className="border-b border-line px-3 py-2">{children}</td>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
