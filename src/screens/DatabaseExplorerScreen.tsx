import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Database,
  FileCode2,
  Filter,
  FolderTree,
  HardDrive,
  Info,
  KeyRound,
  Layers,
  ListTree,
  Lock,
  PanelLeft,
  RefreshCw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import type {
  InspectorCollectionSnapshot,
  InspectorValueType,
  LocalDatabaseInspectorSnapshot,
} from '../types';
import { getLocalDatabaseInspectorSnapshot } from '../lib/localDb';

type ExplorerTab = 'documents' | 'schema' | 'storage';
type DocumentViewMode = 'tree' | 'json';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function detectType(val: unknown): InspectorValueType {
  if (val === null || val === undefined) return 'Null';
  if (Array.isArray(val)) return 'Array';
  if (typeof val === 'boolean') return 'Boolean';
  if (typeof val === 'number') return 'Number';
  if (typeof val === 'object') return 'Object';
  if (typeof val === 'string') {
    if (ISO_DATE_RE.test(val) && !Number.isNaN(Date.parse(val))) return 'Date';
    return 'String';
  }
  return 'String';
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return 'Unavailable';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestampShort(iso: unknown): string | null {
  if (typeof iso !== 'string' || !iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

const TYPE_BADGE_STYLES: Record<InspectorValueType, string> = {
  String: 'text-[#7EE787] bg-[#7EE787]/10 border-[#7EE787]/25',
  Number: 'text-[#79C0FF] bg-[#79C0FF]/10 border-[#79C0FF]/25',
  Boolean: 'text-[#FFA657] bg-[#FFA657]/10 border-[#FFA657]/25',
  Date: 'text-[#D2A8FF] bg-[#D2A8FF]/10 border-[#D2A8FF]/25',
  Array: 'text-[#58A6FF] bg-[#58A6FF]/10 border-[#58A6FF]/25',
  Object: 'text-[#E3B341] bg-[#E3B341]/10 border-[#E3B341]/25',
  Null: 'text-[#8B949E] bg-[#8B949E]/10 border-[#8B949E]/25',
};

const TYPE_BAR_COLORS: Record<InspectorValueType, string> = {
  String: '#3FB950',
  Number: '#58A6FF',
  Boolean: '#F0883E',
  Date: '#BC8CFF',
  Array: '#388BFD',
  Object: '#D29922',
  Null: '#6E7681',
};

const VALUE_COLOR: Record<InspectorValueType, string> = {
  String: 'text-[#A5D6A7]',
  Number: 'text-[#79C0FF]',
  Boolean: 'text-[#FFA657]',
  Date: 'text-[#D2A8FF]',
  Array: 'text-[#58A6FF]',
  Object: 'text-[#E3B341]',
  Null: 'text-[#8B949E] italic',
};

/**
 * Recursive MongoDB Compass-style tree node for nested objects, arrays, and primitives.
 */
const FieldTreeNode: React.FC<{
  fieldKey: string;
  value: unknown;
  depth?: number;
  defaultExpandNested?: boolean;
}> = ({ fieldKey, value, depth = 0, defaultExpandNested = false }) => {
  const valueType = detectType(value);
  const isExpandable = valueType === 'Object' || valueType === 'Array';
  const [expanded, setExpanded] = useState(defaultExpandNested && depth < 2);
  const [showFullString, setShowFullString] = useState(false);

  useEffect(() => {
    setExpanded(defaultExpandNested && depth < 2);
  }, [defaultExpandNested, depth]);

  const childEntries = useMemo(() => {
    if (valueType === 'Array' && Array.isArray(value)) {
      return value.map((item, idx) => [String(idx), item] as [string, unknown]);
    }
    if (valueType === 'Object' && value && typeof value === 'object') {
      return Object.entries(value as Record<string, unknown>);
    }
    return [];
  }, [value, valueType]);

  const renderPrimitive = () => {
    if (valueType === 'Null') {
      return <span className={VALUE_COLOR.Null}>null</span>;
    }
    if (valueType === 'Boolean') {
      return <span className={VALUE_COLOR.Boolean}>{String(value)}</span>;
    }
    if (valueType === 'Number') {
      return <span className={`${VALUE_COLOR.Number} tabular-nums`}>{String(value)}</span>;
    }
    if (valueType === 'Date') {
      return <span className={VALUE_COLOR.Date}>ISODate(&quot;{String(value)}&quot;)</span>;
    }
    const strVal = String(value);
    const isLong = strVal.length > 140;
    const displayStr = isLong && !showFullString ? `${strVal.slice(0, 140)}…` : strVal;
    return (
      <span className="break-all">
        <span className={VALUE_COLOR.String}>&quot;{displayStr}&quot;</span>
        {isLong && (
          <button
            type="button"
            onClick={() => setShowFullString((v) => !v)}
            className="ml-2 text-[10px] font-sans font-semibold text-[#00ED64] hover:underline"
          >
            {showFullString ? 'Collapse' : `Show all (${strVal.length} chars)`}
          </button>
        )}
      </span>
    );
  };

  return (
    <div className="font-mono text-[12px] leading-relaxed">
      <div
        className="flex items-start gap-2 py-1 px-2 rounded hover:bg-[#1D2632] group transition-colors"
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
      >
        {isExpandable ? (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? `Collapse ${fieldKey}` : `Expand ${fieldKey}`}
            className="mt-0.5 text-[#8B949E] hover:text-[#E6EDF3] shrink-0"
          >
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        ) : (
          <span className="w-3.5 shrink-0" />
        )}

        <span className="text-[#E6EDF3] font-medium shrink-0">{fieldKey}</span>
        <span className="text-[#6E7681] shrink-0">:</span>

        <div className="flex-1 min-w-0">
          {isExpandable ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className={`text-left hover:underline ${VALUE_COLOR[valueType]}`}
            >
              {valueType === 'Array'
                ? `Array [${childEntries.length}]`
                : `Object {${childEntries.length} ${childEntries.length === 1 ? 'field' : 'fields'}}`}
            </button>
          ) : (
            renderPrimitive()
          )}
        </div>

        <span
          className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded border font-medium select-none ${TYPE_BADGE_STYLES[valueType]}`}
        >
          {valueType}
        </span>
      </div>

      {isExpandable && expanded && (
        <div className="border-l border-[#263140] ml-4">
          {childEntries.length === 0 ? (
            <div
              className="text-[11px] text-[#6E7681] italic py-1"
              style={{ paddingLeft: `${(depth + 1) * 16 + 8}px` }}
            >
              (empty {valueType.toLowerCase()})
            </div>
          ) : (
            childEntries.map(([childKey, childVal]) => (
              <FieldTreeNode
                key={`${fieldKey}.${childKey}`}
                fieldKey={childKey}
                value={childVal}
                depth={depth + 1}
                defaultExpandNested={defaultExpandNested}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
};

const DocumentCard: React.FC<{
  doc: Record<string, unknown>;
  index: number;
  viewMode: DocumentViewMode;
  globalExpandSignal: { version: number; expanded: boolean };
}> = ({ doc, index, viewMode, globalExpandSignal }) => {
  const [expanded, setExpanded] = useState(index < 5);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (globalExpandSignal.version > 0) {
      setExpanded(globalExpandSignal.expanded);
    }
  }, [globalExpandSignal]);

  const entries = useMemo(() => Object.entries(doc), [doc]);
  const docId = doc.id ?? doc._id ?? index + 1;
  const createdAt = formatTimestampShort(doc.created_at);
  const updatedAt = formatTimestampShort(doc.updated_at);

  // Pick a concise preview field (title, full_name, name, email, query, or content)
  const previewLabel = useMemo(() => {
    const candidate =
      doc.title ?? doc.full_name ?? doc.name ?? doc.email ?? doc.query ?? doc.content ?? doc.reason;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.length > 64 ? `${candidate.slice(0, 64)}…` : candidate;
    }
    return null;
  }, [doc]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(doc, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="bg-[#161D26] border border-[#263140] rounded-lg overflow-hidden hover:border-[#37475E] transition-colors">
      {/* Document Header Row */}
      <div className="px-3 py-2 bg-[#131920] border-b border-[#263140] flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="flex items-center gap-2 min-w-0 text-left flex-1"
        >
          <span className="text-[#8B949E] shrink-0">
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </span>
          <span className="font-mono text-xs font-semibold text-[#00ED64] bg-[#00ED64]/10 border border-[#00ED64]/25 px-2 py-0.5 rounded tabular-nums shrink-0">
            id: {String(docId)}
          </span>
          {previewLabel && (
            <span className="text-xs text-[#C9D1D9] truncate font-medium">{previewLabel}</span>
          )}
          <span className="font-mono text-[11px] text-[#7D8590] shrink-0 tabular-nums">
            ({entries.length} fields)
          </span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {createdAt && (
            <span
              title={`created_at: ${String(doc.created_at)}`}
              className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-[#8B949E]"
            >
              <Clock className="w-3 h-3" />
              {createdAt}
            </span>
          )}
          {updatedAt && updatedAt !== createdAt && (
            <span
              title={`updated_at: ${String(doc.updated_at)}`}
              className="hidden xl:inline-flex items-center gap-1 font-mono text-[11px] text-[#7D8590]"
            >
              upd {updatedAt.slice(0, 10)}
            </span>
          )}
          <button
            type="button"
            onClick={handleCopy}
            title="Copy JSON document"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1D2632] border border-transparent hover:border-[#2E3B4E] transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#00ED64]" />
                <span className="text-[#00ED64]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Document Body */}
      {expanded && (
        <div className="p-2.5">
          {viewMode === 'tree' ? (
            <div className="space-y-0.5">
              {entries.map(([key, val]) => (
                <FieldTreeNode
                  key={key}
                  fieldKey={key}
                  value={val}
                  defaultExpandNested={globalExpandSignal.version > 0 && globalExpandSignal.expanded}
                />
              ))}
            </div>
          ) : (
            <pre className="font-mono text-[12px] text-[#C9D1D9] bg-[#0D1117] border border-[#263140] rounded p-3 overflow-x-auto leading-relaxed">
              {JSON.stringify(doc, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

function matchesFilterQuery(doc: Record<string, unknown>, rawQuery: string): boolean {
  const q = rawQuery.trim();
  if (!q) return true;

  // Support JSON filter subset e.g. {"exchange_type": "RENT", "owner_id": 2}
  if (q.startsWith('{') && q.endsWith('}')) {
    try {
      const parsed = JSON.parse(q) as Record<string, unknown>;
      return Object.entries(parsed).every(([k, expected]) => {
        const actual = doc[k];
        if (typeof expected === 'string' && typeof actual === 'string') {
          return actual.toLowerCase().includes(expected.toLowerCase());
        }
        return String(actual).toLowerCase() === String(expected).toLowerCase();
      });
    } catch {
      // Fall through to key:value or full-text search
    }
  }

  // Support key:value filter syntax e.g. status:PENDING or category_id:1
  const kvMatch = q.match(/^([a-zA-Z0-9_]+)\s*[:=]\s*(.+)$/);
  if (kvMatch) {
    const [, field, rawVal] = kvMatch;
    if (field in doc) {
      const needle = rawVal.trim().replace(/^["']|["']$/g, '').toLowerCase();
      return String(doc[field] ?? '').toLowerCase().includes(needle);
    }
  }

  // Fallback: case-insensitive full-document substring search
  const lower = q.toLowerCase();
  return Object.entries(doc).some(([k, v]) => {
    if (k.toLowerCase().includes(lower)) return true;
    if (v === null || v === undefined) return false;
    if (typeof v === 'string') return v.toLowerCase().includes(lower);
    if (typeof v === 'number' || typeof v === 'boolean') return String(v).toLowerCase().includes(lower);
    return JSON.stringify(v).toLowerCase().includes(lower);
  });
}

export const DatabaseExplorerScreen: React.FC<{
  onBack: () => void;
}> = ({ onBack }) => {
  const [snapshot, setSnapshot] = useState<LocalDatabaseInspectorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCollectionName, setSelectedCollectionName] = useState<string>('listings');
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [dbTreeExpanded, setDbTreeExpanded] = useState(true);

  const [activeTab, setActiveTab] = useState<ExplorerTab>('documents');
  const [viewMode, setViewMode] = useState<DocumentViewMode>('tree');
  const [filterInput, setFilterInput] = useState('');
  const [appliedFilter, setAppliedFilter] = useState('');
  const [page, setPage] = useState(1);
  const [expandSignal, setExpandSignal] = useState({ version: 0, expanded: false });

  const PAGE_SIZE = 25;

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await getLocalDatabaseInspectorSnapshot();
      setSnapshot(snap);
      setSelectedCollectionName((prev) =>
        snap.collections.some((c) => c.name === prev)
          ? prev
          : snap.collections[0]?.name || 'listings'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to inspect local database storage.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const filteredSidebarCollections = useMemo(() => {
    if (!snapshot) return [];
    const q = sidebarFilter.trim().toLowerCase();
    if (!q) return snapshot.collections;
    return snapshot.collections.filter((c) => c.name.toLowerCase().includes(q));
  }, [snapshot, sidebarFilter]);

  const selectedCollection: InspectorCollectionSnapshot | null = useMemo(() => {
    if (!snapshot) return null;
    return snapshot.collections.find((c) => c.name === selectedCollectionName) || snapshot.collections[0] || null;
  }, [snapshot, selectedCollectionName]);

  const filteredDocuments = useMemo(() => {
    if (!selectedCollection) return [];
    if (!appliedFilter.trim()) return selectedCollection.documents;
    return selectedCollection.documents.filter((doc) => matchesFilterQuery(doc, appliedFilter));
  }, [selectedCollection, appliedFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredDocuments.length / PAGE_SIZE));
  const pagedDocuments = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredDocuments.slice(start, start + PAGE_SIZE);
  }, [filteredDocuments, page]);

  const handleSelectCollection = (name: string) => {
    setSelectedCollectionName(name);
    setFilterInput('');
    setAppliedFilter('');
    setPage(1);
    setExpandSignal({ version: 0, expanded: false });
    setSidebarOpenMobile(false);
  };

  const handleApplyFilter = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedFilter(filterInput);
    setPage(1);
  };

  const handleResetFilter = () => {
    setFilterInput('');
    setAppliedFilter('');
    setPage(1);
  };

  return (
    <div className="db-explorer-root min-h-screen bg-[#0D1117] text-[#E6EDF3] flex flex-col font-sans antialiased">
      {/* Top Developer Utility Bar */}
      <header className="h-12 bg-[#131920] border-b border-[#263140] px-3 sm:px-4 flex items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#C9D1D9] bg-[#161D26] hover:bg-[#1D2632] border border-[#2E3B4E] transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Profile</span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpenMobile((v) => !v)}
            aria-label="Toggle collections sidebar"
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md text-[#C9D1D9] bg-[#161D26] hover:bg-[#1D2632] border border-[#2E3B4E] shrink-0"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="hidden sm:block h-4 w-px bg-[#263140] shrink-0" />

          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded bg-[#00ED64]/15 border border-[#00ED64]/40 flex items-center justify-center shrink-0">
              <Database className="w-3.5 h-3.5 text-[#00ED64]" />
            </div>
            <span className="text-sm font-semibold text-[#E6EDF3] tracking-tight truncate">
              Database Explorer
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-mono text-[#8B949E] bg-[#0D1117] border border-[#263140] px-2 py-0.5 rounded truncate">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00ED64] shrink-0" />
              {snapshot?.databaseName || 'student_stack_local_db'} · Local IndexedDB
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-[#E3B341] bg-[#E3B341]/10 border border-[#E3B341]/25 px-2 py-1 rounded">
            <Lock className="w-3 h-3" />
            READ-ONLY
          </span>
          <button
            type="button"
            onClick={loadSnapshot}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#E6EDF3] bg-[#161D26] hover:bg-[#1D2632] border border-[#2E3B4E] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Mobile Sidebar Backdrop */}
        {sidebarOpenMobile && (
          <div
            className="lg:hidden fixed inset-0 top-12 z-20 bg-black/60"
            onClick={() => setSidebarOpenMobile(false)}
          />
        )}

        {/* Left Compass-Style Database & Collections Sidebar */}
        <aside
          className={`${
            sidebarOpenMobile ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } fixed lg:static inset-y-0 top-12 left-0 z-20 w-72 bg-[#131920] border-r border-[#263140] flex flex-col transition-transform duration-150 shrink-0`}
        >
          {/* Connection / Storage Engine Block */}
          <div className="p-3 border-b border-[#263140] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#7D8590]">
                On-Device Storage Engine
              </span>
              <span className="text-[10px] font-mono text-[#00ED64]">
                v{snapshot?.schemaVersion ?? '—'}
              </span>
            </div>
            <div className="text-xs font-medium text-[#C9D1D9] flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-[#00ED64] shrink-0" />
              <span className="truncate">IndexedDB + localStorage</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <div className="bg-[#0D1117] border border-[#263140] rounded px-2 py-1.5">
                <div className="text-[10px] text-[#7D8590]">Collections</div>
                <div className="font-mono text-xs font-semibold text-[#E6EDF3] tabular-nums">
                  {snapshot?.totalCollections ?? 0}
                </div>
              </div>
              <div className="bg-[#0D1117] border border-[#263140] rounded px-2 py-1.5">
                <div className="text-[10px] text-[#7D8590]">Docs</div>
                <div className="font-mono text-xs font-semibold text-[#E6EDF3] tabular-nums">
                  {snapshot?.totalDocuments ?? 0}
                </div>
              </div>
              <div className="bg-[#0D1117] border border-[#263140] rounded px-2 py-1.5">
                <div className="text-[10px] text-[#7D8590]">Size</div>
                <div className="font-mono text-xs font-semibold text-[#E6EDF3] tabular-nums">
                  {formatBytes(snapshot?.estimatedTotalBytes)}
                </div>
              </div>
            </div>
          </div>

          {/* Collection Search Input */}
          <div className="p-2.5 border-b border-[#263140]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7D8590] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sidebarFilter}
                onChange={(e) => setSidebarFilter(e.target.value)}
                placeholder="Filter collections..."
                className="w-full bg-[#0D1117] border border-[#263140] focus:border-[#00ED64] rounded-md pl-8 pr-7 py-1.5 text-xs text-[#E6EDF3] focus:outline-none"
              />
              {sidebarFilter && (
                <button
                  type="button"
                  onClick={() => setSidebarFilter('')}
                  aria-label="Clear collection filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7D8590] hover:text-[#E6EDF3]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Database Tree */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            <button
              type="button"
              onClick={() => setDbTreeExpanded((v) => !v)}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded text-xs font-semibold text-[#E6EDF3] hover:bg-[#1D2632] transition-colors"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {dbTreeExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#8B949E] shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[#8B949E] shrink-0" />
                )}
                <Database className="w-3.5 h-3.5 text-[#00ED64] shrink-0" />
                <span className="font-mono truncate">{snapshot?.databaseName || 'student_stack_local_db'}</span>
              </span>
              <span className="font-mono text-[10px] text-[#7D8590] tabular-nums">
                {filteredSidebarCollections.length}
              </span>
            </button>

            {dbTreeExpanded && (
              <div className="pl-3 space-y-0.5">
                {filteredSidebarCollections.map((col) => {
                  const active = selectedCollection?.name === col.name;
                  return (
                    <button
                      key={col.name}
                      type="button"
                      onClick={() => handleSelectCollection(col.name)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                        active
                          ? 'bg-[#00ED64]/12 text-[#00ED64] border border-[#00ED64]/30 font-semibold'
                          : 'text-[#C9D1D9] hover:bg-[#1D2632] border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Table2
                          className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#00ED64]' : 'text-[#7D8590]'}`}
                        />
                        <span className="font-mono truncate">{col.name}</span>
                      </span>
                      <span
                        className={`font-mono text-[11px] px-1.5 py-0.2 rounded tabular-nums shrink-0 ${
                          active
                            ? 'bg-[#00ED64]/20 text-[#00ED64]'
                            : col.documentCount === 0
                            ? 'text-[#6E7681]'
                            : 'bg-[#1D2632] text-[#8B949E]'
                        }`}
                      >
                        {col.documentCount}
                      </span>
                    </button>
                  );
                })}
                {filteredSidebarCollections.length === 0 && (
                  <div className="px-3 py-4 text-xs text-[#7D8590] text-center">
                    No collections match &quot;{sidebarFilter}&quot;
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sidebar Footer Attribution */}
          <div className="p-2.5 border-t border-[#263140] text-[11px] text-[#7D8590] leading-snug">
            Inspecting live on-device browser storage. Credential hashes are redacted.
          </div>
        </aside>

        {/* Main Collection Inspector Area */}
        <main className="flex-1 min-w-0 flex flex-col bg-[#0D1117]">
          {loading && !snapshot ? (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#8B949E] font-mono">
              Loading live on-device database snapshot...
            </div>
          ) : error ? (
            <div className="p-6 max-w-xl mx-auto mt-10 bg-[#161D26] border border-[#F85149]/40 rounded-lg space-y-3">
              <div className="text-sm font-semibold text-[#F85149]">Storage Inspection Error</div>
              <p className="text-xs text-[#C9D1D9]">{error}</p>
              <button
                type="button"
                onClick={loadSnapshot}
                className="px-3 py-1.5 rounded bg-[#1D2632] hover:bg-[#263140] text-xs font-medium text-[#E6EDF3] border border-[#2E3B4E]"
              >
                Retry Inspection
              </button>
            </div>
          ) : selectedCollection && snapshot ? (
            <>
              {/* Collection Header & Metadata Strip */}
              <div className="px-4 sm:px-6 pt-4 pb-0 bg-[#131920] border-b border-[#263140]">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-mono text-xs text-[#7D8590]">
                      <span>{snapshot.databaseName}</span>
                      <span>/</span>
                      <span className="text-[#00ED64] font-semibold">{selectedCollection.name}</span>
                    </div>
                    <p className="text-xs text-[#8B949E] mt-1">{selectedCollection.description}</p>
                  </div>

                  {/* Compact Collection Stats */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="bg-[#0D1117] border border-[#263140] rounded px-2.5 py-1 text-right">
                      <div className="text-[10px] uppercase tracking-wider text-[#7D8590]">Documents</div>
                      <div className="font-mono text-xs font-semibold text-[#E6EDF3] tabular-nums">
                        {selectedCollection.documentCount}
                      </div>
                    </div>
                    <div className="bg-[#0D1117] border border-[#263140] rounded px-2.5 py-1 text-right">
                      <div className="text-[10px] uppercase tracking-wider text-[#7D8590]">Coll. Size</div>
                      <div className="font-mono text-xs font-semibold text-[#E6EDF3] tabular-nums">
                        {formatBytes(selectedCollection.estimatedBytes)}
                      </div>
                    </div>
                    <div className="bg-[#0D1117] border border-[#263140] rounded px-2.5 py-1 text-right">
                      <div className="text-[10px] uppercase tracking-wider text-[#7D8590]">Avg Doc</div>
                      <div className="font-mono text-xs font-semibold text-[#E6EDF3] tabular-nums">
                        {formatBytes(selectedCollection.avgDocumentBytes)}
                      </div>
                    </div>
                    <div className="bg-[#0D1117] border border-[#263140] rounded px-2.5 py-1 text-right">
                      <div className="text-[10px] uppercase tracking-wider text-[#7D8590]">Fields</div>
                      <div className="font-mono text-xs font-semibold text-[#E6EDF3] tabular-nums">
                        {selectedCollection.schemaFields.length}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Compass-Style Section Tabs */}
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'documents' as ExplorerTab, label: 'Documents', Icon: FolderTree, count: selectedCollection.documentCount },
                    { id: 'schema' as ExplorerTab, label: 'Schema', Icon: Layers, count: selectedCollection.schemaFields.length },
                    { id: 'storage' as ExplorerTab, label: 'Storage Metadata', Icon: Info },
                  ].map(({ id, label, Icon, count }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[#00ED64] text-[#00ED64]'
                            : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                        {count !== undefined && (
                          <span className="font-mono text-[10px] bg-[#1D2632] text-[#C9D1D9] px-1.5 py-0.5 rounded tabular-nums">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* TAB 1: DOCUMENTS EXPLORER */}
              {activeTab === 'documents' && (
                <div className="flex-1 flex flex-col min-h-0">
                  {/* Query / Filter Toolbar */}
                  <div className="px-4 sm:px-6 py-3 bg-[#10161D] border-b border-[#263140] space-y-2.5">
                    <form onSubmit={handleApplyFilter} className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Filter className="w-3.5 h-3.5 text-[#7D8590] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={filterInput}
                          onChange={(e) => setFilterInput(e.target.value)}
                          placeholder='Filter docs: text, field:value (e.g. exchange_type:RENT), or JSON {"status":"PENDING"}'
                          className="w-full bg-[#0D1117] border border-[#2E3B4E] focus:border-[#00ED64] rounded-md pl-9 pr-3 py-1.5 font-mono text-xs text-[#E6EDF3] focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 rounded-md bg-[#00ED64] hover:bg-[#00D65A] text-[#042112] text-xs font-semibold transition-colors"
                        >
                          Find
                        </button>
                        <button
                          type="button"
                          onClick={handleResetFilter}
                          disabled={!filterInput && !appliedFilter}
                          className="px-3 py-1.5 rounded-md bg-[#161D26] hover:bg-[#1D2632] text-[#C9D1D9] border border-[#2E3B4E] text-xs font-medium disabled:opacity-40 transition-colors"
                        >
                          Reset
                        </button>
                      </div>
                    </form>

                    {/* Toolbar Row: Result Summary, View Switcher, Expand/Collapse */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-mono text-[#8B949E] tabular-nums">
                        Displaying{' '}
                        <span className="text-[#E6EDF3] font-semibold">
                          {filteredDocuments.length === 0
                            ? '0'
                            : `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, filteredDocuments.length)}`}
                        </span>{' '}
                        of <span className="text-[#E6EDF3] font-semibold">{filteredDocuments.length}</span>{' '}
                        {appliedFilter ? `matching (total ${selectedCollection.documentCount})` : 'documents'}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="inline-flex rounded-md border border-[#2E3B4E] bg-[#0D1117] p-0.5">
                          <button
                            type="button"
                            onClick={() => setViewMode('tree')}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                              viewMode === 'tree'
                                ? 'bg-[#1D2632] text-[#00ED64]'
                                : 'text-[#8B949E] hover:text-[#E6EDF3]'
                            }`}
                          >
                            <ListTree className="w-3.5 h-3.5" />
                            Tree
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewMode('json')}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                              viewMode === 'json'
                                ? 'bg-[#1D2632] text-[#00ED64]'
                                : 'text-[#8B949E] hover:text-[#E6EDF3]'
                            }`}
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                            JSON
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandSignal((prev) => ({ version: prev.version + 1, expanded: true }))
                          }
                          className="px-2 py-1 rounded text-[11px] font-medium text-[#C9D1D9] bg-[#161D26] hover:bg-[#1D2632] border border-[#263140]"
                        >
                          Expand All
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandSignal((prev) => ({ version: prev.version + 1, expanded: false }))
                          }
                          className="px-2 py-1 rounded text-[11px] font-medium text-[#C9D1D9] bg-[#161D26] hover:bg-[#1D2632] border border-[#263140]"
                        >
                          Collapse All
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Document List */}
                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-2.5">
                    {pagedDocuments.length === 0 ? (
                      <div className="bg-[#161D26] border border-[#263140] rounded-lg p-10 text-center space-y-2">
                        <Braces className="w-8 h-8 text-[#6E7681] mx-auto" />
                        <div className="text-sm font-semibold text-[#E6EDF3]">
                          {selectedCollection.documentCount === 0
                            ? `Collection "${selectedCollection.name}" is currently empty`
                            : 'No documents match your filter'}
                        </div>
                        <p className="text-xs text-[#8B949E] max-w-md mx-auto">
                          {selectedCollection.documentCount === 0
                            ? 'No records have been stored in this local collection yet. Records will appear here automatically as you use Student Stack.'
                            : 'Try clearing the query filter or searching by a different field name or value.'}
                        </p>
                        {appliedFilter && (
                          <button
                            type="button"
                            onClick={handleResetFilter}
                            className="mt-2 px-3 py-1.5 rounded bg-[#1D2632] hover:bg-[#263140] text-xs text-[#00ED64] border border-[#2E3B4E]"
                          >
                            Reset Filter
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        {pagedDocuments.map((doc, idx) => (
                          <DocumentCard
                            key={`${selectedCollection.name}-${String(doc.id ?? idx)}-${idx}`}
                            doc={doc}
                            index={(page - 1) * PAGE_SIZE + idx}
                            viewMode={viewMode}
                            globalExpandSignal={expandSignal}
                          />
                        ))}

                        {totalPages > 1 && (
                          <div className="pt-3 flex items-center justify-between border-t border-[#263140] text-xs font-mono">
                            <span className="text-[#8B949E] tabular-nums">
                              Page {page} of {totalPages}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={page <= 1}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                                className="px-3 py-1.5 rounded bg-[#161D26] hover:bg-[#1D2632] text-[#E6EDF3] border border-[#2E3B4E] disabled:opacity-40"
                              >
                                Prev
                              </button>
                              <button
                                type="button"
                                disabled={page >= totalPages}
                                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                className="px-3 py-1.5 rounded bg-[#161D26] hover:bg-[#1D2632] text-[#E6EDF3] border border-[#2E3B4E] disabled:opacity-40"
                              >
                                Next
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: DYNAMICALLY DERIVED SCHEMA ANALYZER */}
              {activeTab === 'schema' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#161D26] border border-[#263140] rounded-lg px-4 py-3">
                    <div>
                      <div className="text-xs font-semibold text-[#E6EDF3]">
                        Inferred Collection Schema · <span className="font-mono text-[#00ED64]">{selectedCollection.name}</span>
                      </div>
                      <div className="text-[11px] text-[#8B949E] mt-0.5">
                        Dynamically analyzed from {selectedCollection.documentCount} live stored document
                        {selectedCollection.documentCount === 1 ? '' : 's'}.
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedCollection.logicalKeys.map((k) => (
                        <span
                          key={k}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-[#E3B341] bg-[#E3B341]/10 border border-[#E3B341]/25 px-2 py-0.5 rounded"
                        >
                          <KeyRound className="w-3 h-3" />
                          {k}
                        </span>
                      ))}
                    </div>
                  </div>

                  {selectedCollection.schemaFields.length === 0 ? (
                    <div className="bg-[#161D26] border border-[#263140] rounded-lg p-10 text-center space-y-1.5">
                      <div className="text-sm font-semibold text-[#E6EDF3]">No schema fields inferred</div>
                      <p className="text-xs text-[#8B949E]">
                        This collection currently has 0 stored documents, so field types cannot be sampled yet.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {selectedCollection.schemaFields.map((field) => (
                        <div
                          key={field.field}
                          className="bg-[#161D26] border border-[#263140] rounded-lg p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[#E6EDF3]">
                                {field.field}
                              </span>
                              <span className="font-mono text-[11px] text-[#7D8590] tabular-nums">
                                {field.presentCount}/{selectedCollection.documentCount} docs ({field.presencePercent}%)
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {field.types.map((t) => (
                                <span
                                  key={t.type}
                                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded border tabular-nums ${TYPE_BADGE_STYLES[t.type]}`}
                                >
                                  {t.type} · {t.percentage}%
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Type distribution bar */}
                          <div className="h-1.5 w-full bg-[#0D1117] rounded-full overflow-hidden flex">
                            {field.types.map((t) => (
                              <div
                                key={t.type}
                                style={{
                                  width: `${Math.max(2, t.percentage)}%`,
                                  backgroundColor: TYPE_BAR_COLORS[t.type],
                                }}
                                title={`${t.type}: ${t.count} (${t.percentage}%)`}
                              />
                            ))}
                          </div>

                          {/* Sample values */}
                          {field.sampleValues.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="text-[10px] uppercase tracking-wider text-[#7D8590] mr-1">
                                Samples:
                              </span>
                              {field.sampleValues.map((sample, idx) => (
                                <span
                                  key={idx}
                                  className="font-mono text-[11px] text-[#C9D1D9] bg-[#0D1117] border border-[#263140] px-2 py-0.5 rounded max-w-xs truncate"
                                >
                                  {sample}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: HONEST LOCAL STORAGE METADATA */}
              {activeTab === 'storage' && (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-[#161D26] border border-[#263140] rounded-lg p-4 space-y-3">
                      <div className="text-xs font-semibold text-[#00ED64] uppercase tracking-wider font-mono">
                        Storage Engine Details
                      </div>
                      <dl className="space-y-2 text-xs">
                        {[
                          ['Engine', snapshot.storageEngine],
                          ['Database Name', snapshot.databaseName],
                          ['IndexedDB Object Store', snapshot.objectStore],
                          ['Primary Record Key', snapshot.storageKey],
                          ['localStorage Backup Key', snapshot.backupStorageKey],
                          ['IndexedDB Available', snapshot.indexedDbAvailable ? 'Yes (Active)' : 'No (Fallback Only)'],
                          ['Schema Version', `v${snapshot.schemaVersion}`],
                          ['Access Mode', 'Read-Only Inspector (No Writes)'],
                          ['Last Inspected', formatTimestampShort(snapshot.inspectedAt) || snapshot.inspectedAt],
                        ].map(([k, v]) => (
                          <div
                            key={k}
                            className="flex items-start justify-between gap-3 py-1.5 border-b border-[#263140]/60 last:border-0"
                          >
                            <dt className="text-[#8B949E] shrink-0">{k}</dt>
                            <dd className="font-mono text-[#E6EDF3] text-right break-all">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>

                    <div className="bg-[#161D26] border border-[#263140] rounded-lg p-4 space-y-3">
                      <div className="text-xs font-semibold text-[#00ED64] uppercase tracking-wider font-mono">
                        Footprint & Sequence Counters
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="bg-[#0D1117] border border-[#263140] rounded p-3">
                          <div className="text-[10px] uppercase text-[#7D8590]">Serialized Collections</div>
                          <div className="font-mono text-base font-semibold text-[#E6EDF3] tabular-nums mt-0.5">
                            {formatBytes(snapshot.estimatedTotalBytes)}
                          </div>
                        </div>
                        <div className="bg-[#0D1117] border border-[#263140] rounded p-3">
                          <div className="text-[10px] uppercase text-[#7D8590]">localStorage Mirror</div>
                          <div className="font-mono text-base font-semibold text-[#E6EDF3] tabular-nums mt-0.5">
                            {formatBytes(snapshot.localStorageBackupBytes)}
                          </div>
                        </div>
                      </div>

                      <div className="pt-1">
                        <div className="text-[11px] font-medium text-[#8B949E] mb-2">
                          Auto-Increment ID Counters
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-56 overflow-y-auto">
                          {Object.entries(snapshot.counters).map(([table, nextVal]) => (
                            <div
                              key={table}
                              className="bg-[#0D1117] border border-[#263140] rounded px-2 py-1.5 flex items-center justify-between gap-2 font-mono text-[11px]"
                            >
                              <span className="text-[#8B949E] truncate">{table}</span>
                              <span className="text-[#79C0FF] tabular-nums">{nextVal}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Collection Footprint Table */}
                  <div className="bg-[#161D26] border border-[#263140] rounded-lg overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#131920] border-b border-[#263140] text-xs font-semibold text-[#E6EDF3]">
                      All Collections Summary ({snapshot.totalCollections})
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#263140] text-[11px] text-[#7D8590] font-mono">
                            <th className="py-2 px-4 font-medium">Collection</th>
                            <th className="py-2 px-4 font-medium text-right">Documents</th>
                            <th className="py-2 px-4 font-medium text-right">Fields</th>
                            <th className="py-2 px-4 font-medium text-right">Est. Size</th>
                            <th className="py-2 px-4 font-medium">Logical Keys</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#263140]/60 font-mono">
                          {snapshot.collections.map((col) => (
                            <tr
                              key={col.name}
                              onClick={() => {
                                handleSelectCollection(col.name);
                                setActiveTab('documents');
                              }}
                              className="hover:bg-[#1D2632] cursor-pointer transition-colors"
                            >
                              <td className="py-2 px-4 text-[#00ED64]">{col.name}</td>
                              <td className="py-2 px-4 text-right text-[#E6EDF3] tabular-nums">
                                {col.documentCount}
                              </td>
                              <td className="py-2 px-4 text-right text-[#8B949E] tabular-nums">
                                {col.schemaFields.length}
                              </td>
                              <td className="py-2 px-4 text-right text-[#C9D1D9] tabular-nums">
                                {formatBytes(col.estimatedBytes)}
                              </td>
                              <td className="py-2 px-4 text-[#8B949E]">{col.logicalKeys.join(', ')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
};
