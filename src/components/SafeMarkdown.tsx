import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-800/90 border border-slate-700/70 font-mono text-[13px] text-indigo-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (!listItems.length) return;
    blocks.push(
      <ul key={`${keyPrefix}-ul`} className="list-disc pl-5 space-y-1.5 my-2 text-slate-200">
        {listItems.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      flushList(`line-${index}`);
      if (inCodeBlock) {
        blocks.push(
          <pre
            key={`code-${index}`}
            className="my-2.5 p-3.5 rounded-lg bg-[#090B12] border border-slate-800 overflow-x-auto font-mono text-xs text-slate-200 leading-relaxed"
          >
            <code>{codeLines.join('\n')}</code>
          </pre>
        );
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      return;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      return;
    }

    if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const cleaned = trimmed.replace(/^([-*•]|\d+\.)\s+/, '');
      listItems.push(cleaned);
      return;
    }

    flushList(`line-${index}`);

    if (!trimmed) {
      return;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4 key={index} className="font-display font-semibold text-sm text-slate-100 mt-3 mb-1">
          {renderInline(trimmed.slice(4))}
        </h4>
      );
    } else if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3 key={index} className="font-display font-semibold text-base text-slate-100 mt-3 mb-1">
          {renderInline(trimmed.slice(3))}
        </h3>
      );
    } else {
      blocks.push(
        <p key={index} className="leading-[1.65] text-slate-200 not-first:mt-2">
          {renderInline(line)}
        </p>
      );
    }
  });

  flushList('end');
  if (inCodeBlock && codeLines.length) {
    blocks.push(
      <pre
        key="code-end"
        className="my-2.5 p-3.5 rounded-lg bg-[#090B12] border border-slate-800 overflow-x-auto font-mono text-xs text-slate-200"
      >
        <code>{codeLines.join('\n')}</code>
      </pre>
    );
  }

  return <div className="text-[15px] max-w-[70ch]">{blocks}</div>;
}
