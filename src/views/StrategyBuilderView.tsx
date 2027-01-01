import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Play, Plus, Redo2, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react';
import { EXECUTION_PROFILES, WORKSPACE_LABELS } from '../core/constants';
import { INDICATOR_LIST } from '../core/indicators';
import {
  buildParsedResultFromGemini,
  describeCondition,
  diffStrategies,
  generatePlainEnglishSheet,
  parseEnglishStrategy,
} from '../core/parser';
import { makeId } from '../core/rng';
import { validateStrategyStructure } from '../core/schemas';
import type {
  ComparisonOp,
  ExecutionProfileId,
  IndicatorId,
  ParsedEnglishResult,
  RuleCondition,
} from '../core/types';
import { useApp } from '../store/AppContext';

const ENGLISH_EXAMPLES = [
  {
    label: 'Dual Momentum',
    text: "At each month's last trading close, evaluate QQQ, IWM, EFA, EEM, TLT, IEF, and GLD. Keep only ETFs with positive 126-session price return and price above their 200-day moving average. Rank by 12-1 momentum and hold the top 2 equally weighted; otherwise hold SHY. Trade at the next session's open with 5 bp per side.",
  },
  {
    label: 'Low-Vol Trend',
    text: "Every month-end, only invest when SPY is above its 200-day SMA. Among QQQ, IWM, EFA, TLT, IEF, and GLD, select the 2 least volatile assets over 63 sessions and weight by inverse volatility. Add a 12% trailing stop and fill at the next open.",
  },
  {
    label: 'RSI Pullback',
    text: "Each Friday, rank QQQ, IWM, EFA, and EEM by 14-day RSI (lowest first). Buy up to 2 assets whose 14-day RSI is below 40 and price is above their 150-day SMA. Use equal weights, 10% stop loss, and 8 bp cost per side at next open.",
  },
  {
    label: 'Defensive Rotation',
    text: "Quarterly on the last trading day, rank QQQ, IWM, EFA, and GLD by volatility-adjusted momentum over 6 months. Select the top 1 with positive return; otherwise move to TLT. Start with $50,000, use whole shares, and fill at next open.",
  },
];

export function StrategyBuilderView() {
  const {
    workspace,
    activeDataset,
    draftStrategy,
    englishDraft,
    setEnglishDraft,
    updateDraftStrategy,
    commitDraftAsVersion,
    discardDraft,
    canUndo,
    canRedo,
    undoDraft,
    redoDraft,
    pendingDiffs,
    executeBacktest,
    serverHealth,
    showToast,
  } = useApp();

  const [mode, setMode] = useState<'english' | 'visual' | 'rules'>('english');
  const [parsedPreview, setParsedPreview] = useState<ParsedEnglishResult | null>(null);
  const [autoPreview, setAutoPreview] = useState(true);
  const [replaceUnspecified, setReplaceUnspecified] = useState(true);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [newTicker, setNewTicker] = useState('');

  const skipAutoParseRef = useRef(false);
  const draftStrategyRef = useRef(draftStrategy);
  useEffect(() => {
    draftStrategyRef.current = draftStrategy;
  }, [draftStrategy]);

  const isReadOnly = WORKSPACE_LABELS[workspace].readOnly;
  const geminiReady = Boolean(serverHealth?.integrations.geminiConfigured);

  const availableSymbols = useMemo(
    () => Object.keys(activeDataset?.instruments ?? {}).map((s) => s.toUpperCase()),
    [activeDataset]
  );

  const plainSheet = useMemo(
    () => (draftStrategy ? generatePlainEnglishSheet(draftStrategy) : []),
    [draftStrategy]
  );

  const validationErrors = useMemo(
    () => (draftStrategy ? validateStrategyStructure(draftStrategy) : []),
    [draftStrategy]
  );

  const previewDiffs = useMemo(() => {
    if (!parsedPreview || !draftStrategy) return [];
    const merged = { ...draftStrategy, ...parsedPreview.strategyPatch };
    return diffStrategies(draftStrategy, merged);
  }, [parsedPreview, draftStrategy]);

  const missingSymbols = useMemo(() => {
    if (!parsedPreview || !draftStrategy || availableSymbols.length === 0) return [];
    const symSet = new Set(availableSymbols);
    const proposed = parsedPreview.strategyPatch.universe ?? draftStrategy.universe;
    return proposed.filter((sym) => !symSet.has(sym.toUpperCase()));
  }, [parsedPreview, draftStrategy, availableSymbols]);

  const draftId = draftStrategy?.id;

  useEffect(() => {
    if (mode !== 'english' || !autoPreview || isReadOnly || !draftId) return;
    if (skipAutoParseRef.current) {
      skipAutoParseRef.current = false;
      return;
    }
    const trimmed = englishDraft.trim();
    if (!trimmed) {
      setParsedPreview(null);
      return;
    }
    const timer = window.setTimeout(() => {
      const currentBase = draftStrategyRef.current;
      if (!currentBase) return;
      const res = parseEnglishStrategy(trimmed, currentBase, { replaceUnspecified });
      setParsedPreview(res);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [englishDraft, autoPreview, replaceUnspecified, mode, isReadOnly, draftId]);

  if (!draftStrategy) {
    return <div className="ql-surface rounded-[8px] p-6 text-sm text-[var(--ql-text-muted)]">No strategy selected.</div>;
  }

  const handleLocalParse = () => {
    if (!englishDraft.trim()) return;
    const res = parseEnglishStrategy(englishDraft, draftStrategy, { replaceUnspecified });
    setParsedPreview(res);
    setGeminiError(null);
  };

  const handleApplyParsed = (andRun = false) => {
    if (!parsedPreview) return;
    const nextDraft = {
      ...draftStrategy,
      ...parsedPreview.strategyPatch,
      status: draftStrategy.status === 'awaiting_rules' ? ('draft' as const) : draftStrategy.status,
    };
    updateDraftStrategy(() => nextDraft);
    setParsedPreview(null);
    if (andRun) {
      showToast('Rules applied — running backtest...', 'success');
      void executeBacktest({ strategyOverride: nextDraft });
    } else {
      showToast('Parsed rules applied to draft. Review and click Run Backtest or Save.', 'success');
    }
  };

  const handleGeminiParse = async () => {
    if (!englishDraft.trim()) return;
    setGeminiLoading(true);
    setGeminiError(null);
    try {
      const resp = await fetch('/api/parse-strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          englishText: englishDraft,
          universe: draftStrategy.universe,
          availableSymbols,
          benchmarkSymbol: draftStrategy.benchmarkSymbol,
          optInConfirmed: true,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setGeminiError(data.error || 'Gemini parser request failed.');
        return;
      }
      const mapped = buildParsedResultFromGemini(
        data.extracted,
        typeof data.model === 'string' ? data.model : 'gemini-helium',
        draftStrategy,
        englishDraft,
        { replaceUnspecified }
      );
      setParsedPreview(mapped);
    } catch (err) {
      setGeminiError(err instanceof Error ? err.message : 'Network error calling Gemini endpoint.');
    } finally {
      setGeminiLoading(false);
    }
  };

  const addCondition = (target: 'entryFilter' | 'exitFilter' | 'regimeFilter') => {
    const cond: RuleCondition = {
      id: makeId('cond'),
      left: { id: 'price_return', lookback: 126 },
      op: '>',
      rightType: 'constant',
      rightValue: 0,
      enabled: true,
    };
    updateDraftStrategy((s) => {
      s[target].conditions.push(cond);
      return s;
    });
  };

  const updateCondition = (
    target: 'entryFilter' | 'exitFilter' | 'regimeFilter',
    id: string,
    fn: (c: RuleCondition) => RuleCondition
  ) => {
    updateDraftStrategy((s) => {
      s[target].conditions = s[target].conditions.map((c) => (c.id === id ? fn(c) : c));
      return s;
    });
  };

  const removeCondition = (target: 'entryFilter' | 'exitFilter' | 'regimeFilter', id: string) => {
    updateDraftStrategy((s) => {
      s[target].conditions = s[target].conditions.filter((c) => c.id !== id);
      return s;
    });
  };

  const renderConditionEditor = (title: string, target: 'entryFilter' | 'exitFilter' | 'regimeFilter') => {
    const grp = draftStrategy[target];
    return (
      <div className="ql-surface rounded-[8px] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">{title}</h3>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={grp.combinator}
              disabled={isReadOnly}
              onChange={(e) =>
                updateDraftStrategy((s) => {
                  s[target].combinator = e.target.value as 'AND' | 'OR';
                  return s;
                })
              }
              className="ql-input text-[12px] py-1"
            >
              <option value="AND">Match ALL (AND)</option>
              <option value="OR">Match ANY (OR)</option>
            </select>
            <button type="button" disabled={isReadOnly} onClick={() => addCondition(target)} className="ql-btn ql-btn-xs">
              <Plus className="w-3 h-3" /> Add Condition
            </button>
          </div>
        </div>

        {grp.conditions.length === 0 ? (
          <div className="text-[12px] text-[var(--ql-text-muted)]">No conditions configured.</div>
        ) : (
          <div className="space-y-2">
            {grp.conditions.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-2 p-2 rounded-[6px] bg-[var(--ql-canvas)] border border-[var(--ql-border)] text-[12px]">
                <input
                  type="checkbox"
                  checked={c.enabled}
                  disabled={isReadOnly}
                  aria-label="Enable condition"
                  onChange={(e) => updateCondition(target, c.id, (x) => ({ ...x, enabled: e.target.checked }))}
                />
                <select
                  value={c.left.id}
                  disabled={isReadOnly}
                  onChange={(e) =>
                    updateCondition(target, c.id, (x) => ({ ...x, left: { ...x.left, id: e.target.value as IndicatorId } }))
                  }
                  className="ql-input text-[12px] py-1"
                >
                  {INDICATOR_LIST.map((ind) => (
                    <option key={ind.id} value={ind.id}>{ind.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={c.left.lookback}
                  disabled={isReadOnly}
                  aria-label="Lookback"
                  onChange={(e) =>
                    updateCondition(target, c.id, (x) => ({ ...x, left: { ...x.left, lookback: Math.max(1, Number(e.target.value) || 1) } }))
                  }
                  className="ql-input w-16 text-right tabular-nums py-1"
                />
                <select
                  value={c.op}
                  disabled={isReadOnly}
                  onChange={(e) => updateCondition(target, c.id, (x) => ({ ...x, op: e.target.value as ComparisonOp }))}
                  className="ql-input text-[12px] py-1"
                >
                  {['>', '>=', '<', '<=', '==', 'crosses_above', 'crosses_below'].map((op) => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
                <select
                  value={c.rightType}
                  disabled={isReadOnly}
                  onChange={(e) =>
                    updateCondition(target, c.id, (x) => ({
                      ...x,
                      rightType: e.target.value as 'constant' | 'indicator',
                      rightIndicator: e.target.value === 'indicator' ? x.rightIndicator ?? { id: 'sma', lookback: 200 } : undefined,
                    }))
                  }
                  className="ql-input text-[12px] py-1"
                >
                  <option value="constant">Value</option>
                  <option value="indicator">Indicator</option>
                </select>
                {c.rightType === 'constant' ? (
                  <input
                    type="number"
                    step="any"
                    value={c.rightValue ?? 0}
                    disabled={isReadOnly}
                    onChange={(e) => updateCondition(target, c.id, (x) => ({ ...x, rightValue: Number(e.target.value) }))}
                    className="ql-input w-20 text-right tabular-nums py-1"
                  />
                ) : (
                  <>
                    <select
                      value={c.rightIndicator?.id ?? 'sma'}
                      disabled={isReadOnly}
                      onChange={(e) =>
                        updateCondition(target, c.id, (x) => ({
                          ...x,
                          rightIndicator: { ...(x.rightIndicator ?? { lookback: 200 }), id: e.target.value as IndicatorId },
                        }))
                      }
                      className="ql-input text-[12px] py-1"
                    >
                      {INDICATOR_LIST.map((ind) => (
                        <option key={ind.id} value={ind.id}>{ind.name}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={c.rightIndicator?.lookback ?? 200}
                      disabled={isReadOnly}
                      onChange={(e) =>
                        updateCondition(target, c.id, (x) => ({
                          ...x,
                          rightIndicator: { ...(x.rightIndicator ?? { id: 'sma' }), lookback: Math.max(1, Number(e.target.value) || 1) },
                        }))
                      }
                      className="ql-input w-16 text-right tabular-nums py-1"
                    />
                  </>
                )}
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => removeCondition(target, c.id)}
                  className="ql-btn ql-btn-xs ql-btn-ghost text-[var(--ql-negative)] ml-auto"
                  aria-label="Remove condition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-[var(--ql-text)]">Strategy Builder</h1>
          <p className="text-[13px] text-[var(--ql-text-secondary)]">
            Three synchronized views of one declarative, long-only, unleveraged strategy schema. Drafts persist across reloads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={!canUndo} onClick={undoDraft} className="ql-btn ql-btn-sm" aria-label="Undo">
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" disabled={!canRedo} onClick={redoDraft} className="ql-btn ql-btn-sm" aria-label="Redo">
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" disabled={isReadOnly} onClick={discardDraft} className="ql-btn ql-btn-sm">
            <RotateCcw className="w-3.5 h-3.5" /> Discard
          </button>
          <button type="button" disabled={isReadOnly} onClick={() => commitDraftAsVersion()} className="ql-btn ql-btn-sm">
            <Save className="w-3.5 h-3.5" /> Save Version
          </button>
        </div>
      </div>

      {/* Mode segmented tabs */}
      <div className="flex items-center gap-1 p-1 bg-[var(--ql-surface)] border border-[var(--ql-border)] rounded-[7px] w-fit">
        {(['english', 'visual', 'rules'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`px-3.5 py-1.5 text-[13px] rounded-[5px] transition-colors ${
              mode === m
                ? 'bg-[var(--ql-raised)] text-[var(--ql-text)] font-medium'
                : 'text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)]'
            }`}
          >
            {m === 'english' ? 'English' : m === 'visual' ? 'Visual' : 'Rules Tree'}
          </button>
        ))}
      </div>

      {validationErrors.length > 0 && (
        <div className="p-3 rounded-[6px] border border-[var(--ql-negative)] bg-[var(--ql-negative-soft)] text-[12px] text-[var(--ql-text)] space-y-1">
          <div className="font-medium text-[var(--ql-negative)]">Validation issues</div>
          {validationErrors.map((e, i) => (
            <div key={i}>• {e}</div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
        {/* Main editor area */}
        <div className="xl:col-span-2 space-y-4">
          {mode === 'english' && (
            <div className="ql-surface rounded-[10px] p-4 space-y-4">
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
                  <label htmlFor="ql-english-input" className="text-[14px] font-semibold text-[var(--ql-text)]">
                    Describe your investment strategy
                  </label>
                  <span className="text-[11px] font-mono-id text-[var(--ql-text-muted)]">
                    Cmd/Ctrl + Enter to interpret
                  </span>
                </div>
                <p className="text-[12px] text-[var(--ql-text-muted)] mb-2.5">
                  Write rules in plain English — schedule, universe, ranking, entry/exit filters, benchmark regime gates, stops, weighting, costs, or capital. Preview updates live as you type; nothing changes in your draft until you apply.
                </p>
                <textarea
                  id="ql-english-input"
                  rows={6}
                  disabled={isReadOnly}
                  value={englishDraft}
                  onChange={(e) => {
                    setEnglishDraft(e.target.value);
                    setGeminiError(null);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isReadOnly && englishDraft.trim()) {
                      e.preventDefault();
                      if (geminiReady) void handleGeminiParse();
                      else handleLocalParse();
                    }
                  }}
                  placeholder="Example: At each month's last trading close, rank QQQ, IWM, EFA, EEM, TLT, and GLD by 12-1 momentum. Keep ETFs above their 200-day moving average with positive return, hold the top 2 equally weighted, add a 12% trailing stop, and fill at the next open."
                  className="ql-input w-full text-[13px] leading-relaxed"
                />
                {!isReadOnly && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                    <span className="text-[11px] text-[var(--ql-text-muted)] mr-1">Examples:</span>
                    {ENGLISH_EXAMPLES.map((ex) => (
                      <button
                        key={ex.label}
                        type="button"
                        onClick={() => {
                          setGeminiError(null);
                          skipAutoParseRef.current = true;
                          setEnglishDraft(ex.text);
                          setParsedPreview(parseEnglishStrategy(ex.text, draftStrategy, { replaceUnspecified }));
                        }}
                        className="px-2 py-0.5 rounded-[5px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] text-[11px] text-[var(--ql-text-secondary)] hover:text-[var(--ql-text)] hover:border-[var(--ql-text-muted)] transition-colors"
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--ql-border-subtle)]">
                <div className="flex flex-wrap items-center gap-2">
                  {geminiReady ? (
                    <>
                      <button
                        type="button"
                        disabled={isReadOnly || geminiLoading || !englishDraft.trim()}
                        onClick={handleGeminiParse}
                        className="ql-btn ql-btn-primary"
                      >
                        {geminiLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {geminiLoading ? 'Interpreting...' : 'Interpret with Gemini'}
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly || !englishDraft.trim()}
                        onClick={handleLocalParse}
                        className="ql-btn"
                      >
                        Parse Locally
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isReadOnly || !englishDraft.trim()}
                      onClick={handleLocalParse}
                      className="ql-btn ql-btn-primary"
                    >
                      Parse Locally
                    </button>
                  )}
                </div>

                {!isReadOnly && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-[var(--ql-text-secondary)]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        className="accent-[var(--ql-accent)]"
                        checked={autoPreview}
                        onChange={(e) => setAutoPreview(e.target.checked)}
                      />
                      Auto-update preview
                    </label>
                    <label
                      className="inline-flex items-center gap-1.5 cursor-pointer select-none"
                      title="Clears previous entry/exit filters, regime gates, and stops that are not mentioned in the new description."
                    >
                      <input
                        type="checkbox"
                        className="accent-[var(--ql-accent)]"
                        checked={replaceUnspecified}
                        onChange={(e) => setReplaceUnspecified(e.target.checked)}
                      />
                      Replace existing filters &amp; stops
                    </label>
                  </div>
                )}
              </div>

              <div className="text-[11.5px] text-[var(--ql-text-muted)]">
                {geminiReady
                  ? 'Live auto-preview runs strictly on-device while you type. Interpret with Gemini sends only the text and available tickers above.'
                  : 'Local deterministic parser · On-device only.'}
              </div>

              {geminiError && (
                <div className="p-2.5 rounded-[6px] border border-[var(--ql-negative)] bg-[var(--ql-negative-soft)] text-[12px] text-[var(--ql-negative)]">
                  {geminiError}
                </div>
              )}

              {parsedPreview && (
                <div className="p-4 rounded-[8px] border border-[var(--ql-accent)] bg-[var(--ql-canvas)] space-y-3.5 text-[12px]">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--ql-border)]">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[13px] text-[var(--ql-text)]">
                          Proposed Rule Mapping
                        </span>
                        <span className="text-[11px] font-mono-id text-[var(--ql-text-muted)]">
                          {parsedPreview.source === 'gemini'
                            ? `Gemini (${parsedPreview.model ?? 'gemini-helium'})`
                            : 'Local parser'}
                        </span>
                      </div>
                      {parsedPreview.summary && (
                        <p className="text-[12px] text-[var(--ql-text-secondary)] max-w-2xl">
                          {parsedPreview.summary}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" onClick={() => setParsedPreview(null)} className="ql-btn ql-btn-xs ql-btn-ghost">
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!parsedPreview.success}
                        onClick={() => handleApplyParsed(false)}
                        className="ql-btn ql-btn-xs"
                      >
                        <Check className="w-3 h-3" /> Apply to Draft
                      </button>
                      <button
                        type="button"
                        disabled={!parsedPreview.success}
                        onClick={() => handleApplyParsed(true)}
                        className="ql-btn ql-btn-primary ql-btn-xs"
                      >
                        <Play className="w-3 h-3 fill-current" /> Apply &amp; Run
                      </button>
                    </div>
                  </div>

                  {parsedPreview.conflicts.length > 0 && (
                    <div className="p-2.5 rounded-[6px] border border-[var(--ql-negative)] bg-[var(--ql-negative-soft)] text-[var(--ql-negative)] space-y-0.5">
                      <div className="font-semibold">Conflicts (Apply disabled until resolved):</div>
                      {parsedPreview.conflicts.map((c, i) => <div key={i}>• {c}</div>)}
                    </div>
                  )}

                  {missingSymbols.length > 0 && (
                    <div className="p-2.5 rounded-[6px] border border-[var(--ql-caution)] bg-[var(--ql-canvas)] text-[var(--ql-caution)] space-y-0.5">
                      <div className="font-semibold">Symbols not in active dataset ({activeDataset?.meta.name ?? 'current'}):</div>
                      <div>
                        {missingSymbols.join(', ')} — available tickers:{' '}
                        <span className="font-mono-id text-[var(--ql-text)]">
                          {availableSymbols.slice(0, 12).join(', ')}
                          {availableSymbols.length > 12 ? ` (+${availableSymbols.length - 12} more)` : ''}
                        </span>
                      </div>
                    </div>
                  )}

                  {previewDiffs.length > 0 ? (
                    <div className="space-y-1.5">
                      <div className="font-medium text-[var(--ql-text)]">
                        Changes vs current draft ({previewDiffs.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {previewDiffs.map((d) => {
                          const isLong = d.before.length + d.after.length > 22;
                          return (
                            <div
                              key={d.field}
                              className={`flex gap-1.5 px-2.5 py-1.5 rounded-[5px] bg-[var(--ql-surface)] border border-[var(--ql-border)] min-w-0 ${
                                isLong ? 'flex-col sm:col-span-2' : 'items-center justify-between'
                              }`}
                            >
                              <span className="text-[var(--ql-text-secondary)] shrink-0">{d.field}</span>
                              <span className="font-mono-id text-[11px] break-words min-w-0">
                                <span className="line-through text-[var(--ql-text-muted)] mr-1.5">{d.before}</span>
                                <span className="text-[var(--ql-accent)] font-medium">{d.after}</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11.5px] text-[var(--ql-text-muted)]">
                      Matches your current draft — no field changes detected.
                    </div>
                  )}

                  {(parsedPreview.strategyPatch.entryFilter?.conditions.length ||
                    parsedPreview.strategyPatch.exitFilter?.conditions.length ||
                    parsedPreview.strategyPatch.regimeFilter?.conditions.length) ? (
                    <div className="space-y-1 pt-1">
                      <div className="font-medium text-[var(--ql-text)]">Structured Conditions</div>
                      {parsedPreview.strategyPatch.entryFilter?.conditions.length ? (
                        <div className="text-[var(--ql-text-secondary)]">
                          <span className="text-[var(--ql-text)] font-medium">Entry ({parsedPreview.strategyPatch.entryFilter.combinator}): </span>
                          {parsedPreview.strategyPatch.entryFilter.conditions.map(describeCondition).join(` ${parsedPreview.strategyPatch.entryFilter.combinator} `)}
                        </div>
                      ) : null}
                      {parsedPreview.strategyPatch.exitFilter?.conditions.length ? (
                        <div className="text-[var(--ql-text-secondary)]">
                          <span className="text-[var(--ql-text)] font-medium">Exit ({parsedPreview.strategyPatch.exitFilter.combinator}): </span>
                          {parsedPreview.strategyPatch.exitFilter.conditions.map(describeCondition).join(` ${parsedPreview.strategyPatch.exitFilter.combinator} `)}
                        </div>
                      ) : null}
                      {parsedPreview.strategyPatch.regimeFilter?.conditions.length ? (
                        <div className="text-[var(--ql-text-secondary)]">
                          <span className="text-[var(--ql-text)] font-medium">Regime Gate ({parsedPreview.strategyPatch.regimeFilter.combinator}): </span>
                          {parsedPreview.strategyPatch.regimeFilter.conditions.map(describeCondition).join(` ${parsedPreview.strategyPatch.regimeFilter.combinator} `)}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {parsedPreview.recognizedClauses.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="font-medium text-[var(--ql-positive)]">Recognized clauses</div>
                      <div className="divide-y divide-[var(--ql-border-subtle)] border border-[var(--ql-border)] rounded-[6px] bg-[var(--ql-surface)]">
                        {parsedPreview.recognizedClauses.map((rc, i) => (
                          <div key={i} className="flex flex-col sm:flex-row sm:justify-between gap-1 px-2.5 py-1.5 text-[var(--ql-text-secondary)]">
                            <span className="italic">“{rc.clause}”</span>
                            <span className="text-[var(--ql-text)] sm:text-right">{rc.mappedTo}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {parsedPreview.unansweredDecisions.length > 0 && (
                    <div className="text-[var(--ql-caution)] space-y-0.5 pt-1">
                      <div className="font-medium">Assumptions &amp; unanswered decisions</div>
                      {parsedPreview.unansweredDecisions.map((u, i) => <div key={i}>• {u}</div>)}
                    </div>
                  )}

                  {parsedPreview.unsupportedWording.length > 0 && (
                    <div className="text-[var(--ql-negative)] space-y-0.5 pt-1">
                      <div className="font-medium">Unsupported wording (excluded)</div>
                      {parsedPreview.unsupportedWording.map((u, i) => <div key={i}>• {u}</div>)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {mode === 'visual' && (
            <div className="space-y-4">
              {/* Identity & Universe */}
              <div className="ql-surface rounded-[8px] p-4 space-y-3">
                <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Identity & Universe</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Strategy Name</label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftStrategy.name}
                      onChange={(e) => updateDraftStrategy((s) => ({ ...s, name: e.target.value }))}
                      className="ql-input w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Benchmark Symbol</label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftStrategy.benchmarkSymbol}
                      onChange={(e) => updateDraftStrategy((s) => ({ ...s, benchmarkSymbol: e.target.value.toUpperCase() }))}
                      className="ql-input w-full font-mono-id"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Start Date</label>
                    <input
                      type="date"
                      disabled={isReadOnly}
                      value={draftStrategy.dateRange.start}
                      onChange={(e) => updateDraftStrategy((s) => { s.dateRange.start = e.target.value; return s; })}
                      className="ql-input w-full font-mono-id"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">End Date</label>
                    <input
                      type="date"
                      disabled={isReadOnly}
                      value={draftStrategy.dateRange.end}
                      onChange={(e) => updateDraftStrategy((s) => { s.dateRange.end = e.target.value; return s; })}
                      className="ql-input w-full font-mono-id"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Universe Instruments</label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {draftStrategy.universe.map((sym) => (
                      <span key={sym} className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] border border-[var(--ql-border)] bg-[var(--ql-canvas)] font-mono-id text-[12px]">
                        {sym}
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => updateDraftStrategy((s) => ({ ...s, universe: s.universe.filter((x) => x !== sym) }))}
                            className="text-[var(--ql-text-muted)] hover:text-[var(--ql-negative)]"
                            aria-label={`Remove ${sym}`}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {!isReadOnly && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newTicker}
                        onChange={(e) => setNewTicker(e.target.value.toUpperCase())}
                        placeholder="Add symbol (e.g. QQQ, TLT, GLD)"
                        className="ql-input font-mono-id w-56"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const t = newTicker.trim().toUpperCase();
                          if (t && !draftStrategy.universe.includes(t)) {
                            updateDraftStrategy((s) => ({ ...s, universe: [...s.universe, t] }));
                            setNewTicker('');
                          }
                        }}
                        className="ql-btn ql-btn-sm"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Ranking & Portfolio */}
              <div className="ql-surface rounded-[8px] p-4 space-y-3">
                <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Ranking, Selection & Weighting</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[13px]">
                  <label className="flex items-center gap-2 col-span-full text-[12px]">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={draftStrategy.ranking.enabled}
                      onChange={(e) => updateDraftStrategy((s) => { s.ranking.enabled = e.target.checked; return s; })}
                    />
                    Enable cross-sectional ranking
                  </label>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Ranking Indicator</label>
                    <select
                      disabled={isReadOnly || !draftStrategy.ranking.enabled}
                      value={draftStrategy.ranking.indicator.id}
                      onChange={(e) => updateDraftStrategy((s) => { s.ranking.indicator.id = e.target.value as IndicatorId; return s; })}
                      className="ql-input w-full"
                    >
                      {INDICATOR_LIST.map((ind) => (
                        <option key={ind.id} value={ind.id}>{ind.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Lookback (sessions)</label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      disabled={isReadOnly || !draftStrategy.ranking.enabled}
                      value={draftStrategy.ranking.indicator.lookback}
                      onChange={(e) => updateDraftStrategy((s) => { s.ranking.indicator.lookback = Math.max(1, Number(e.target.value) || 1); return s; })}
                      className="ql-input w-full text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Direction / Ties</label>
                    <select
                      disabled={isReadOnly || !draftStrategy.ranking.enabled}
                      value={draftStrategy.ranking.direction}
                      onChange={(e) => updateDraftStrategy((s) => { s.ranking.direction = e.target.value as 'desc' | 'asc'; return s; })}
                      className="ql-input w-full"
                    >
                      <option value="desc">Highest first (descending)</option>
                      <option value="asc">Lowest first (ascending)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Max Holdings</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      disabled={isReadOnly}
                      value={draftStrategy.portfolio.maxHoldings}
                      onChange={(e) => updateDraftStrategy((s) => { s.portfolio.maxHoldings = Math.max(1, Number(e.target.value) || 1); return s; })}
                      className="ql-input w-full text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Weighting</label>
                    <select
                      disabled={isReadOnly}
                      value={draftStrategy.portfolio.weighting}
                      onChange={(e) => updateDraftStrategy((s) => { s.portfolio.weighting = e.target.value as typeof s.portfolio.weighting; return s; })}
                      className="ql-input w-full"
                    >
                      <option value="equal">Equal weight</option>
                      <option value="inverse_vol">Inverse volatility</option>
                      <option value="rank">Rank weighted</option>
                      <option value="momentum">Momentum weighted</option>
                      <option value="custom">Custom weights (%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Fallback if none eligible</label>
                    <select
                      disabled={isReadOnly}
                      value={draftStrategy.portfolio.otherwiseAction}
                      onChange={(e) => updateDraftStrategy((s) => { s.portfolio.otherwiseAction = e.target.value as 'cash' | 'defensive'; return s; })}
                      className="ql-input w-full"
                    >
                      <option value="cash">Hold cash</option>
                      <option value="defensive">Defensive asset ({draftStrategy.defensiveSymbol})</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Execution & Risk */}
              <div className="ql-surface rounded-[8px] p-4 space-y-3">
                <h3 className="text-[14px] font-semibold text-[var(--ql-text)]">Execution Policy & Risk Controls</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Profile Preset</label>
                    <select
                      disabled={isReadOnly}
                      value={draftStrategy.execution.profileId}
                      onChange={(e) => {
                        const pid = e.target.value as ExecutionProfileId;
                        updateDraftStrategy((s) => {
                          s.execution = { ...EXECUTION_PROFILES[pid].policy, initialCapital: s.execution.initialCapital };
                          return s;
                        });
                      }}
                      className="ql-input w-full"
                    >
                      {(Object.keys(EXECUTION_PROFILES) as ExecutionProfileId[]).map((pid) => (
                        <option key={pid} value={pid}>{EXECUTION_PROFILES[pid].label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Fill Timing</label>
                    <select
                      disabled={isReadOnly}
                      value={draftStrategy.execution.timing}
                      onChange={(e) => updateDraftStrategy((s) => { s.execution.timing = e.target.value as 'next_open' | 'next_close'; return s; })}
                      className="ql-input w-full"
                    >
                      <option value="next_open">Next tradable open</option>
                      <option value="next_close">Next tradable close</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Share Mode</label>
                    <select
                      disabled={isReadOnly}
                      value={draftStrategy.execution.fractionalShares ? 'frac' : 'whole'}
                      onChange={(e) => updateDraftStrategy((s) => {
                        s.execution.fractionalShares = e.target.value === 'frac';
                        s.execution.sharePrecision = e.target.value === 'frac' ? 6 : 0;
                        return s;
                      })}
                      className="ql-input w-full"
                    >
                      <option value="frac">Fractional shares</option>
                      <option value="whole">Whole shares</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">All-In Cost (bp/side)</label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      disabled={isReadOnly}
                      value={draftStrategy.execution.allInBpsPerSide}
                      onChange={(e) => updateDraftStrategy((s) => { s.execution.allInBpsPerSide = Math.max(0, Number(e.target.value) || 0); return s; })}
                      className="ql-input w-full text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Idle Cash Yield (% p.a.)</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.1}
                      disabled={isReadOnly}
                      value={draftStrategy.execution.idleCashAnnualYieldPct}
                      onChange={(e) => updateDraftStrategy((s) => { s.execution.idleCashAnnualYieldPct = Math.max(0, Number(e.target.value) || 0); return s; })}
                      className="ql-input w-full text-right tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[var(--ql-text-secondary)] mb-1">Stop Loss % (optional)</label>
                    <input
                      type="number"
                      min={1}
                      max={95}
                      disabled={isReadOnly}
                      placeholder="None"
                      value={draftStrategy.risk.stopLossPct ?? ''}
                      onChange={(e) => updateDraftStrategy((s) => { s.risk.stopLossPct = e.target.value === '' ? null : Number(e.target.value); return s; })}
                      className="ql-input w-full text-right tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {mode === 'rules' && (
            <div className="space-y-4">
              {renderConditionEditor('Entry / Eligibility Filter (IF)', 'entryFilter')}
              {renderConditionEditor('Exit Filter (optional override for held positions)', 'exitFilter')}
              {renderConditionEditor('Portfolio Regime Gate (evaluated against benchmark)', 'regimeFilter')}
            </div>
          )}
        </div>

        {/* Live Plain-English Rule Sheet */}
        <div className={`ql-surface rounded-[8px] p-4 space-y-3 ${parsedPreview && previewDiffs.length > 0 ? 'border-[var(--ql-accent)]' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[14px] font-semibold text-[var(--ql-text)]">
              {parsedPreview && previewDiffs.length > 0 ? 'Live Preview (unapplied)' : 'Live Plain-English Rule Sheet'}
            </div>
            {parsedPreview && (
              <span className="text-[11px] font-mono-id text-[var(--ql-accent)]">
                {parsedPreview.source === 'gemini' ? 'Gemini' : 'Local'}
              </span>
            )}
          </div>
          {parsedPreview && previewDiffs.length > 0 && (
            <div className="text-[11.5px] text-[var(--ql-text-muted)]">
              Showing your proposed changes above before applying to the draft.
            </div>
          )}
          <ul className="space-y-2 text-[12.5px] text-[var(--ql-text-secondary)]">
            {(parsedPreview ? parsedPreview.plainEnglishSheet : plainSheet).map((line, i) => (
              <li key={i} className="pb-2 border-b border-[var(--ql-border-subtle)] last:border-b-0">
                {line}
              </li>
            ))}
          </ul>

          {pendingDiffs.length > 0 && (
            <div className="pt-2 space-y-1.5 text-[12px]">
              <div className="font-medium text-[var(--ql-caution)]">Unrun Differences vs Last Run</div>
              {pendingDiffs.map((d) => (
                <div key={d.field} className="flex justify-between gap-2">
                  <span className="text-[var(--ql-text-secondary)]">{d.field}</span>
                  <span className="font-mono-id">
                    <span className="line-through text-[var(--ql-text-muted)] mr-1">{d.before}</span>
                    <span className="text-[var(--ql-accent)]">{d.after}</span>
                  </span>
                </div>
              ))}
              <button
                type="button"
                disabled={validationErrors.length > 0}
                onClick={() => executeBacktest()}
                className="ql-btn ql-btn-primary ql-btn-sm w-full mt-2"
              >
                Run Updated Strategy
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
