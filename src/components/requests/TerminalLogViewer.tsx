import { Terminal, AlertOctagon, Copy, Check } from 'lucide-react';
import { useState } from 'react';
import type { DeploymentLogEntry } from '../../types/platform';

interface TerminalLogViewerProps {
  logs: DeploymentLogEntry[];
  errorMessage?: string;
}

const LEVEL_COLORS: Record<DeploymentLogEntry['level'], string> = {
  INFO: 'text-sky-400',
  WARN: 'text-amber-400',
  SUCCESS: 'text-emerald-400',
  ERROR: 'text-rose-400',
};

export function TerminalLogViewer({ logs, errorMessage }: TerminalLogViewerProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = logs
      .map(
        (l) =>
          `[${l.timestamp}] [${l.stage}] [${l.level}] ${l.message}`
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div className="space-y-3">
      {errorMessage && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
          <AlertOctagon className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-rose-900">
              Deployment Error Diagnostic
            </p>
            <p className="text-xs text-rose-700 mt-1 font-mono leading-relaxed">
              {errorMessage}
            </p>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-blue-400" />
            <span className="text-xs font-semibold text-slate-200">
              Terraform &amp; Provisioning Execution Logs
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-700"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy logs
              </>
            )}
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-4 font-mono text-xs leading-relaxed space-y-2 custom-scrollbar">
          {logs.length === 0 ? (
            <p className="text-slate-500">No execution logs recorded yet.</p>
          ) : (
            logs.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-2.5 border-b border-slate-900/80 pb-1.5 last:border-b-0"
              >
                <span className="text-slate-500 shrink-0">
                  {new Date(entry.timestamp).toLocaleTimeString('en-US', {
                    hour12: false,
                  })}
                </span>
                <span className="inline-block rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 shrink-0 w-fit">
                  {entry.stage}
                </span>
                <span
                  className={`font-semibold shrink-0 w-16 ${LEVEL_COLORS[entry.level]}`}
                >
                  [{entry.level}]
                </span>
                <span className="text-slate-200 break-words">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
