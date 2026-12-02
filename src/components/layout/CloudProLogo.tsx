export function CloudProLogo({
  theme = 'dark',
  collapsed = false,
}: {
  theme?: 'dark' | 'light';
  collapsed?: boolean;
}) {
  const mainText = theme === 'dark' ? 'text-white' : 'text-slate-900';
  const subText = theme === 'dark' ? 'text-blue-200/75' : 'text-slate-500';
  const accentText = theme === 'dark' ? 'text-blue-400' : 'text-blue-600';

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          theme === 'dark'
            ? 'bg-blue-500/20 border border-blue-400/30 text-blue-300'
            : 'bg-blue-600 text-white shadow-sm'
        }`}
      >
        <svg
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
          <path d="M9 13h6" />
          <path d="M9 16h6" />
        </svg>
      </div>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div className={`text-base font-bold tracking-tight ${mainText}`}>
            Cloud<span className={accentText}>Pro</span>
          </div>
          <div className={`text-[10px] font-medium truncate ${subText}`}>
            Self-Service Infrastructure
          </div>
        </div>
      )}
    </div>
  );
}
