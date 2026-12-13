import React from 'react';
import {
  CheckCircle2,
  Inbox,
  Keyboard,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Rss,
  Settings as SettingsIcon,
  Star,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../shared/types';
import { VIEW_LABELS, type ActiveView } from '../lib/views';

export interface IconRailProps {
  activeView: ActiveView;
  /** True when a feed or folder is selected, so no global view is "current". */
  hasScope: boolean;
  sidebarOpen: boolean;
  theme: ThemeMode;
  isRefreshing: boolean;
  onToggleSidebar: () => void;
  onSelectView: (view: ActiveView) => void;
  onAddSource: () => void;
  onRefresh: () => void;
  onOpenShortcuts: () => void;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
}

const VIEW_ICONS: Record<ActiveView, React.ElementType> = {
  all: Rss,
  saved: Star,
  unread: Inbox,
  read: CheckCircle2,
};

function RailButton({
  label,
  shortcut,
  active = false,
  onClick,
  disabled,
  children,
  pressed,
  tourId,
}: {
  label: string;
  /** Anchor for the welcome tour (data-tour attribute). */
  tourId?: string;
  shortcut?: string;
  active?: boolean;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      aria-pressed={pressed}
      data-tour={tourId}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${
        active
          ? 'bg-[var(--highlight-soft)] text-[var(--highlight)]'
          : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
      }`}
    >
      {/* Active marker: a bar as well as colour, so the state is not colour-only. */}
      {active && (
        <span
          aria-hidden="true"
          className="absolute -left-[7px] top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--highlight)]"
        />
      )}
      {children}
    </button>
  );
}

export const IconRail: React.FC<IconRailProps> = ({
  activeView,
  hasScope,
  sidebarOpen,
  theme,
  isRefreshing,
  onToggleSidebar,
  onSelectView,
  onAddSource,
  onRefresh,
  onOpenShortcuts,
  onCycleTheme,
  onOpenSettings,
}) => {
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  const themeLabel = `Theme: ${theme} (click to change)`;

  return (
    <nav
      aria-label="App"
      className="hidden w-[52px] shrink-0 flex-col items-center gap-1 border-r border-[var(--border-subtle)] bg-[var(--bg-rail)] py-3 md:flex"
    >
      <RailButton
        label={sidebarOpen ? 'Hide feeds sidebar' : 'Show feeds sidebar'}
        pressed={sidebarOpen}
        onClick={onToggleSidebar}
      >
        {sidebarOpen ? <PanelLeftClose className="h-[18px] w-[18px]" /> : <PanelLeftOpen className="h-[18px] w-[18px]" />}
      </RailButton>

      <div className="my-1.5 h-px w-6 bg-[var(--border-subtle)]" aria-hidden="true" />

      {(['all', 'saved', 'unread', 'read'] as const).map((view) => {
        const Icon = VIEW_ICONS[view];
        return (
          <RailButton
            key={view}
            label={VIEW_LABELS[view]}
            active={!hasScope && activeView === view}
            onClick={() => onSelectView(view)}
          >
            <Icon className="h-[18px] w-[18px]" />
          </RailButton>
        );
      })}

      <div className="my-1.5 h-px w-6 bg-[var(--border-subtle)]" aria-hidden="true" />

      <RailButton label="Add source" tourId="add-source" onClick={onAddSource}>
        <Plus className="h-[18px] w-[18px]" />
      </RailButton>
      <RailButton
        label={isRefreshing ? 'Refreshing feeds…' : 'Refresh all feeds'}
        disabled={isRefreshing}
        onClick={onRefresh}
      >
        <RefreshCw className={`h-[18px] w-[18px] ${isRefreshing ? 'animate-spin' : ''}`} />
      </RailButton>

      <div className="mt-auto flex flex-col items-center gap-1">
        <RailButton label="Keyboard shortcuts" shortcut="?" tourId="shortcuts" onClick={onOpenShortcuts}>
          <Keyboard className="h-[18px] w-[18px]" />
        </RailButton>
        <RailButton label={themeLabel} onClick={onCycleTheme}>
          <ThemeIcon className="h-[18px] w-[18px]" />
        </RailButton>
        <RailButton label="Sources and settings" onClick={onOpenSettings}>
          <SettingsIcon className="h-[18px] w-[18px]" />
        </RailButton>
      </div>
    </nav>
  );
};
