import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  CalendarRange,
  CheckSquare,
  Database,
  Dices,
  FileSpreadsheet,
  FlaskConical,
  GitCompare,
  HelpCircle,
  Layers,
  LayoutDashboard,
  ListOrdered,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Scale,
  Settings,
  ShieldCheck,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import { WORKSPACE_LABELS } from '../core/constants';
import type { NavRoute, WorkspaceId } from '../core/types';
import { useApp } from '../store/AppContext';
import { BrandMark } from './BrandMark';

interface NavItem {
  route: NavRoute;
  label: string;
  Icon: typeof LayoutDashboard;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Workspace',
    items: [
      { route: 'overview', label: 'Overview', Icon: LayoutDashboard },
      { route: 'builder', label: 'Strategy Builder', Icon: Sliders },
      { route: 'compare', label: 'Compare', Icon: GitCompare },
      { route: 'trust', label: 'Can I Trust This?', Icon: ShieldCheck },
    ],
  },
  {
    title: 'Analytics',
    items: [
      { route: 'performance', label: 'Performance', Icon: TrendingUp },
      { route: 'rolling', label: 'Rolling Returns', Icon: CalendarRange },
      { route: 'risk', label: 'Risk', Icon: Activity },
      { route: 'portfolio', label: 'Portfolio', Icon: Briefcase },
      { route: 'trades', label: 'Trades & Cash', Icon: ListOrdered },
    ],
  },
  {
    title: 'Research',
    items: [
      { route: 'validation', label: 'Validation', Icon: CheckSquare },
      { route: 'regimes', label: 'Market Regimes', Icon: Layers },
      { route: 'robustness', label: 'Robustness', Icon: Scale },
      { route: 'optimization', label: 'Optimization', Icon: BarChart3 },
      { route: 'montecarlo', label: 'Monte Carlo', Icon: Dices },
      { route: 'factors', label: 'Factor Analysis', Icon: FlaskConical },
      { route: 'forward', label: 'Forward Testing', Icon: Radio },
    ],
  },
  {
    title: 'Library',
    items: [
      { route: 'strategies', label: 'Strategies', Icon: BookOpen },
      { route: 'templates', label: 'Templates', Icon: Layers },
      { route: 'experiments', label: 'Experiments', Icon: FlaskConical },
      { route: 'data', label: 'Data Manager', Icon: Database },
      { route: 'reports', label: 'Reports', Icon: FileSpreadsheet },
    ],
  },
  {
    title: 'System',
    items: [
      { route: 'audit', label: 'Audit', Icon: ShieldCheck },
      { route: 'settings', label: 'Settings', Icon: Settings },
      { route: 'help', label: 'Help & Glossary', Icon: HelpCircle },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title })));

export function Sidebar() {
  const {
    workspace,
    setWorkspace,
    route,
    setRoute,
    settings,
    updateSettings,
    mobileNavOpen,
    setMobileNavOpen,
  } = useApp();

  const collapsed = settings.sidebarCollapsed;

  const content = (
    <div className="flex flex-col h-full bg-[var(--ql-sidebar)] border-r border-[var(--ql-border)] select-none">
      {/* Brand header */}
      <div className="h-[56px] px-3 flex items-center justify-between border-b border-[var(--ql-border)] shrink-0">
        <button
          type="button"
          onClick={() => {
            setRoute('overview');
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-2 text-[var(--ql-text)] min-w-0"
          aria-label="QUANTLAB Overview"
        >
          <BrandMark size={20} />
          {!collapsed && (
            <span className="font-display font-semibold text-[15px] tracking-tight whitespace-nowrap">
              QUANTLAB
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => updateSettings({ sidebarCollapsed: !collapsed })}
          className="hidden lg:inline-flex ql-btn ql-btn-xs ql-btn-ghost p-1"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Workspace isolation selector */}
      {!collapsed && (
        <div className="px-3 py-2.5 border-b border-[var(--ql-border)] shrink-0">
          <label htmlFor="ql-workspace-select" className="block text-[11px] text-[var(--ql-text-muted)] mb-1">
            Workspace
          </label>
          <select
            id="ql-workspace-select"
            value={workspace}
            onChange={(e) => setWorkspace(e.target.value as WorkspaceId)}
            className="ql-input w-full text-[12px] py-1"
          >
            {(Object.keys(WORKSPACE_LABELS) as WorkspaceId[]).map((ws) => (
              <option key={ws} value={ws}>
                {WORKSPACE_LABELS[ws].name}
                {WORKSPACE_LABELS[ws].readOnly ? ' (Read-only)' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Nav groups */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto py-2 px-2 space-y-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <div className="px-2 pb-1 text-[11px] font-medium text-[var(--ql-text-muted)]">
                {group.title}
              </div>
            )}
            <ul className="space-y-0.5">
              {group.items.map(({ route: itemRoute, label, Icon }) => {
                const active = route === itemRoute;
                return (
                  <li key={itemRoute}>
                    <button
                      type="button"
                      onClick={() => {
                        setRoute(itemRoute);
                        setMobileNavOpen(false);
                      }}
                      title={collapsed ? label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[5px] text-[13px] transition-colors whitespace-nowrap ${
                        collapsed ? 'justify-center px-0' : ''
                      } ${
                        active
                          ? 'bg-[var(--ql-raised)] text-[var(--ql-text)] font-medium'
                          : 'text-[var(--ql-text-secondary)] hover:bg-[var(--ql-raised)] hover:text-[var(--ql-text)]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--ql-accent)]' : 'text-[var(--ql-text-muted)]'}`}
                        aria-hidden="true"
                      />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 h-full transition-[width] duration-150 no-print ${
          collapsed ? 'w-[56px]' : 'w-[224px]'
        }`}
      >
        {content}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div className="w-[240px] h-full shadow-lg">{content}</div>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="flex-1 bg-black/50"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}
    </>
  );
}
