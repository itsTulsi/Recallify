const TROUBLE = /(troubleshoot|fix suggestion|suggested fix|how to fix|common error|error|issue|diagnos)/i;

interface HeadingInfo {
  level: number;
  text: string;
}

function headingOf(line: string): HeadingInfo | null {
  const h = /^(#{1,6})\s+(.*)$/.exec(line);
  if (h) return { level: h[1]!.length, text: h[2]! };
  const b = /^\*\*(.+?)\*\*:?\s*$/.exec(line.trim());
  if (b) return { level: 7, text: b[1]! };
  return null;
}

/**
 * Pulls a troubleshooting / fix-suggestions section out of AI-written markdown so the UI can show it
 * in its own collapsible panel. Returns the remaining markdown and the extracted section (if any).
 */
export function splitTroubleshooting(md: string | null | undefined): {
  main: string;
  trouble: string | null;
} {
  if (!md) return { main: '', trouble: null };
  const lines = md.split('\n');

  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const h = headingOf(lines[i]!);
    if (h && TROUBLE.test(h.text)) {
      start = i;
      level = h.level;
      break;
    }
  }
  if (start === -1) return { main: md, trouble: null };

  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const h = headingOf(lines[i]!);
    if (h && h.level <= level) {
      end = i;
      break;
    }
  }

  const body = lines.slice(start + 1, end).join('\n').trim();
  if (!body) return { main: md, trouble: null };

  const main = [...lines.slice(0, start), ...lines.slice(end)].join('\n').trim();
  return { main, trouble: body };
}
