import React, { useState, useEffect, useMemo, useCallback, useRef, Component } from 'react';
import {
  Calendar,
  Gamepad2,
  Flame,
  Shuffle,
  Sun,
  Moon,
  Search,
  CheckCircle2,
  XCircle,
  Layers,
  ChevronRight,
  ChevronLeft,
  Lightbulb,
  Zap,
  Play,
  ArrowLeftRight,
  SlidersHorizontal,
  X,
  RotateCw,
  Newspaper,
  BookOpen,
  Globe,
  Tv,
  Cpu,
  HardDrive,
  Sparkles,
} from 'lucide-react';

// ============================================================================
// 1. TYPESCRIPT INTERFACES & DATA ARCHITECTURE
// ============================================================================

export type RegionCode = 'HK' | 'JP' | 'US' | 'UK' | 'EU' | 'Global';

export type CategoryCode =
  | 'HK_News'
  | 'HK_Magazines'
  | 'Global_News'
  | 'JP_Gaming'
  | 'JP_Anime'
  | 'IT_Tech'
  | 'Hardware';

export type DecadeKey = '90s' | '00s' | '10s' | '20s';

export interface ChronoEvent {
  id: string;
  year: number;
  month: number | null;
  region: RegionCode;
  category: CategoryCode;
  title: string;
  summary: string;
  cross_link_hint: string;
  puzzle_keyword: string;
  puzzle_clue: string;
}

export interface EventMasteryRecord {
  attempts: number;
  correct: number;
  lastReviewedAt: number;
  easeScore: number;
}

export interface BucketStats {
  attempts: number;
  correct: number;
}

export interface MasteryStore {
  xp: number;
  streak: number;
  bestStreak: number;
  totalPlayed: number;
  totalCorrect: number;
  byEvent: Record<string, EventMasteryRecord>;
  byYear: Record<number, BucketStats>;
  byCategory: Partial<Record<CategoryCode, BucketStats>>;
  byDecade: Record<DecadeKey, BucketStats>;
}

// ============================================================================
// 2. MONOTONE METADATA & LOOKUP TABLES
// ============================================================================

const DECADE_RANGES: { key: DecadeKey | 'ALL'; label: string }[] = [
  { key: 'ALL', label: '全部' },
  { key: '90s', label: '90s' },
  { key: '00s', label: '00s' },
  { key: '10s', label: '10s' },
  { key: '20s', label: '20s' },
];

const REGION_META: Record<RegionCode, { label: string }> = {
  HK: { label: '香港 HK' },
  JP: { label: '日本 JP' },
  US: { label: '美國 US' },
  UK: { label: '英國 UK' },
  EU: { label: '歐洲 EU' },
  Global: { label: '全球 Global' },
};

const CATEGORY_META: Record<
  CategoryCode,
  {
    label: string;
    shortLabel: string;
    pillar: 'HK' | 'ACG' | 'TECH';
    suit: string;
    icon: React.ComponentType<{ className?: string }>;
    pillLight: string;
    pillDark: string;
  }
> = {
  HK_News: {
    label: '香港時事與社會轉折',
    shortLabel: '港聞',
    pillar: 'HK',
    suit: '♠',
    icon: Newspaper,
    pillLight: 'bg-neutral-900 text-white border-neutral-900',
    pillDark: 'bg-white text-black border-white',
  },
  HK_Magazines: {
    label: '香港雜誌與流行文化',
    shortLabel: '雜誌',
    pillar: 'HK',
    suit: '♥',
    icon: BookOpen,
    pillLight: 'bg-black/[0.06] text-neutral-800 border-black/[0.08]',
    pillDark: 'bg-white/[0.12] text-neutral-100 border-white/[0.14]',
  },
  Global_News: {
    label: '日美英歐重大新聞',
    shortLabel: '國際',
    pillar: 'TECH',
    suit: '♣',
    icon: Globe,
    pillLight: 'bg-black/[0.05] text-neutral-700 border-black/[0.08]',
    pillDark: 'bg-white/[0.10] text-neutral-200 border-white/[0.12]',
  },
  JP_Gaming: {
    label: '日本遊戲機與經典遊戲',
    shortLabel: '遊戲',
    pillar: 'ACG',
    suit: '♦',
    icon: Gamepad2,
    pillLight: 'bg-black/[0.07] text-neutral-900 border-black/[0.10]',
    pillDark: 'bg-white/[0.14] text-white border-white/[0.16]',
  },
  JP_Anime: {
    label: '日本動畫與文化現象',
    shortLabel: '動漫',
    pillar: 'ACG',
    suit: '♥',
    icon: Tv,
    pillLight: 'bg-black/[0.05] text-neutral-800 border-black/[0.08]',
    pillDark: 'bg-white/[0.11] text-neutral-100 border-white/[0.14]',
  },
  IT_Tech: {
    label: '互聯網、軟件與 AI',
    shortLabel: '科技',
    pillar: 'TECH',
    suit: '♠',
    icon: Cpu,
    pillLight: 'bg-black/[0.06] text-neutral-800 border-black/[0.08]',
    pillDark: 'bg-white/[0.12] text-neutral-100 border-white/[0.14]',
  },
  Hardware: {
    label: 'CPU/GPU 與消費電子硬件',
    shortLabel: '硬件',
    pillar: 'TECH',
    suit: '♦',
    icon: HardDrive,
    pillLight: 'bg-black/[0.05] text-neutral-700 border-black/[0.08]',
    pillDark: 'bg-white/[0.10] text-neutral-200 border-white/[0.12]',
  },
};


// ============================================================================
// RUNTIME CATALOG — events come from data/*.json, never from this bundle
// ============================================================================

type YearLoadState = 'pending' | 'loading' | 'loaded' | 'error';

interface YearManifestEntry {
  year: number;
  file?: string;
  count?: number;
  categories?: string[];
  status?: string;
}

interface Manifest {
  range: { start: number; end: number };
  categories?: { code: string; label: string }[];
  years: YearManifestEntry[];
}

interface CatalogValue {
  allYears: number[];
  readyYears: number[];
  yearState: Record<number, YearLoadState>;
  eventsByYear: Record<number, ChronoEvent[]>;
  loadedEvents: ChronoEvent[];
  quizEvents: ChronoEvent[];
  settled: boolean;
  categoryLabels: Partial<Record<CategoryCode, string>>;
}

const EMPTY_EVENTS: ChronoEvent[] = [];
const CatalogContext = React.createContext<CatalogValue | null>(null);

function useCatalog(): CatalogValue {
  const value = React.useContext(CatalogContext);
  if (!value) {
    throw new Error('Catalog missing');
  }
  return value;
}

function dataUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base}${path.replace(/^\//, '')}`;
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(dataUrl(path), { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(String(response.status));
  return response.json() as Promise<T>;
}

const CatalogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [indexReady, setIndexReady] = useState(false);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [allYears, setAllYears] = useState<number[]>([]);
  const [yearState, setYearState] = useState<Record<number, YearLoadState>>({});
  const [eventsByYear, setEventsByYear] = useState<Record<number, ChronoEvent[]>>({});
  const [settled, setSettled] = useState(false);
  const [categoryLabels, setCategoryLabels] = useState<Partial<Record<CategoryCode, string>>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const index = await fetchJson<Manifest>('data/index.json');
        if (cancelled) return;
        const start = Number(index.range.start);
        const end = Number(index.range.end);
        const listed = new Map(index.years.map((item) => [item.year, item]));
        const years: number[] = [];
        const state: Record<number, YearLoadState> = {};
        const labels: Partial<Record<CategoryCode, string>> = {};
        (index.categories || []).forEach((cat) => {
          if (cat.code && cat.label) labels[cat.code as CategoryCode] = cat.label;
        });
        const jobs: { year: number; file: string }[] = [];
        for (let year = start; year <= end; year += 1) {
          years.push(year);
          const meta = listed.get(year);
          if (meta && meta.status === 'ready' && meta.file) {
            state[year] = 'loading';
            jobs.push({ year, file: String(meta.file) });
          } else {
            state[year] = 'pending';
          }
        }
        setAllYears(years);
        setYearState(state);
        setCategoryLabels(labels);
        setIndexReady(true);

        await Promise.all(
          jobs.map(async (job) => {
            try {
              const data = await fetchJson<ChronoEvent[]>(job.file);
              if (cancelled) return;
              if (!Array.isArray(data)) throw new Error('bad year file');
              setEventsByYear((prev) => ({ ...prev, [job.year]: data }));
              setYearState((prev) => ({ ...prev, [job.year]: 'loaded' }));
            } catch {
              if (cancelled) return;
              setYearState((prev) => ({ ...prev, [job.year]: 'error' }));
            }
          })
        );
        if (!cancelled) setSettled(true);
      } catch {
        if (!cancelled) setIndexError('未能讀取年份目錄 data/index.json。');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadedEvents = useMemo(
    () => allYears.flatMap((year) => eventsByYear[year] ?? []),
    [allYears, eventsByYear]
  );
  const readyYears = useMemo(
    () =>
      allYears.filter(
        (year) => yearState[year] === 'loaded' && (eventsByYear[year]?.length ?? 0) > 0
      ),
    [allYears, yearState, eventsByYear]
  );
  const quizEvents = settled ? loadedEvents : EMPTY_EVENTS;

  const value = useMemo<CatalogValue>(
    () => ({
      allYears,
      readyYears,
      yearState,
      eventsByYear,
      loadedEvents,
      quizEvents,
      settled,
      categoryLabels,
    }),
    [allYears, readyYears, yearState, eventsByYear, loadedEvents, quizEvents, settled, categoryLabels]
  );

  if (indexError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#F2F2F7] text-neutral-900">
        <p className="text-sm font-medium">{indexError}</p>
      </div>
    );
  }
  if (!indexReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F2F7] text-neutral-900">
        <p className="text-sm font-medium tracking-tight">載入時間軸…</p>
      </div>
    );
  }
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
};

const STORAGE_KEY = 'chronoanchor_mastery_v2';

function getDecadeForYear(year: number): DecadeKey {
  if (year < 2000) return '90s';
  if (year < 2010) return '00s';
  if (year < 2020) return '10s';
  return '20s';
}

function createEmptyMastery(): MasteryStore {
  return {
    xp: 0,
    streak: 0,
    bestStreak: 0,
    totalPlayed: 0,
    totalCorrect: 0,
    byEvent: {},
    byYear: {},
    byCategory: {},
    byDecade: {
      '90s': { attempts: 0, correct: 0 },
      '00s': { attempts: 0, correct: 0 },
      '10s': { attempts: 0, correct: 0 },
      '20s': { attempts: 0, correct: 0 },
    },
  };
}

function loadMasteryStore(): MasteryStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyMastery();
    const parsed = JSON.parse(raw) as Partial<MasteryStore>;
    return {
      ...createEmptyMastery(),
      ...parsed,
      byDecade: { ...createEmptyMastery().byDecade, ...(parsed.byDecade || {}) },
    };
  } catch {
    return createEmptyMastery();
  }
}

function saveMasteryStore(store: MasteryStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore private browsing / quota errors gracefully
  }
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Computes spaced-repetition weight: weaker or unseen events get higher probability */
function computeEventPriority(event: ChronoEvent, mastery: MasteryStore): number {
  const evStat = mastery.byEvent[event.id];
  const yrStat = mastery.byYear[event.year];
  let weight = 10;

  if (!evStat || evStat.attempts === 0) {
    weight += 8; // Unseen boost
  } else {
    const acc = evStat.correct / evStat.attempts;
    weight += Math.round((1 - acc) * 20);
    const hoursAgo = (Date.now() - evStat.lastReviewedAt) / 3600000;
    if (hoursAgo > 24) weight += 5;
  }

  if (yrStat && yrStat.attempts > 0) {
    const yrAcc = yrStat.correct / yrStat.attempts;
    weight += Math.round((1 - yrAcc) * 10);
  }

  return Math.max(1, weight);
}

function weightedSample<T>(items: T[], getWeight: (item: T) => number, count: number): T[] {
  const pool = [...items];
  const picked: T[] = [];

  while (picked.length < count && pool.length > 0) {
    const weights = pool.map(getWeight);
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    let idx = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

/** Masks the target year (both Arabic digits and Chinese numerals) so quizzes don't spoil answers */
function maskYearInText(text: string, year: number): string {
  const digitMap: Record<string, string> = {
    '0': '零',
    '1': '一',
    '2': '二',
    '3': '三',
    '4': '四',
    '5': '五',
    '6': '六',
    '7': '七',
    '8': '八',
    '9': '九',
  };
  const yearStr = String(year);
  const zhYear = yearStr
    .split('')
    .map((d) => digitMap[d] || d)
    .join('');

  return text
    .replace(new RegExp(yearStr, 'g'), '████')
    .replace(new RegExp(zhYear, 'g'), '████');
}

// ============================================================================
// 5. ERROR BOUNDARY & SHARED UI COMPONENTS
// ============================================================================

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F2F2F7] text-neutral-900">
          <div className="max-w-sm w-full rounded-[28px] border border-black/[0.06] bg-white p-6 shadow-[0_12px_36px_rgba(0,0,0,0.08)] space-y-4 text-center">
            <h2 className="font-semibold text-lg tracking-tight">時間軸出現小插曲</h2>
            <p className="text-xs text-neutral-500 leading-relaxed">
              請重新載入畫面以繼續使用 ChronoAnchor。
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-3 rounded-full bg-neutral-900 text-white font-semibold text-sm cursor-pointer active:scale-[0.98] transition-transform"
            >
              重新載入
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const CategoryPill: React.FC<{
  category: CategoryCode;
  dark: boolean;
  compact?: boolean;
  inverted?: boolean;
}> = ({ category, dark, compact, inverted }) => {
  const meta = CATEGORY_META[category];
  if (!meta) return null;
  const Icon = meta.icon;

  const toneClass = inverted
    ? dark
      ? 'bg-black/[0.07] text-neutral-800 border-black/[0.08]'
      : 'bg-white/[0.14] text-neutral-100 border-white/[0.14]'
    : dark
    ? meta.pillDark
    : meta.pillLight;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-medium leading-none tracking-tight ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1 text-xs'
      } ${toneClass}`}
    >
      <Icon className={compact ? 'w-3 h-3 opacity-80' : 'w-3.5 h-3.5 opacity-80'} />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
};

// ============================================================================
// 6. VIEW A: APPLE-STYLE MONOTONE TIMELINE & YEAR SNAPSHOT
// ============================================================================

interface TimelineViewProps {
  dark: boolean;
  selectedYear: number;
  setSelectedYear: (year: number) => void;
  onStartYearDrill: (year: number) => void;
}

type PillarFilter = 'ALL' | 'HK' | 'ACG' | 'TECH';

const TimelineView: React.FC<TimelineViewProps> = ({
  dark,
  selectedYear,
  setSelectedYear,
  onStartYearDrill,
}) => {
  const {
    loadedEvents: CHRONO_EVENTS,
    allYears: ANCHOR_YEARS,
    yearState,
    eventsByYear,
    categoryLabels,
    settled,
  } = useCatalog();
  const [decadeFilter, setDecadeFilter] = useState<DecadeKey | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CategoryCode | 'ALL'>('ALL');
  const [regionFilter, setRegionFilter] = useState<RegionCode | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [snapshotPillar, setSnapshotPillar] = useState<PillarFilter>('ALL');
  const [snapshotCatTab, setSnapshotCatTab] = useState<CategoryCode | 'ALL'>('ALL');
  const [expandedHints, setExpandedHints] = useState<Record<string, boolean>>({});

  // Refs for interactive "Dot & Line" horizontal draggable timeline track
  const trackScrollRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const isTrackDraggingRef = useRef<boolean>(false);
  const trackDragMovedRef = useRef<boolean>(false);
  const trackDragStartXRef = useRef<number>(0);
  const trackScrollLeftStartRef = useRef<number>(0);

  // Filtered events list for search & category archive
  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CHRONO_EVENTS.filter((ev) => {
      if (decadeFilter !== 'ALL' && getDecadeForYear(ev.year) !== decadeFilter) return false;
      if (categoryFilter !== 'ALL' && ev.category !== categoryFilter) return false;
      if (regionFilter !== 'ALL' && ev.region !== regionFilter) return false;
      if (q) {
        const hay = `${ev.year} ${ev.title} ${ev.summary} ${ev.puzzle_keyword}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [decadeFilter, categoryFilter, regionFilter, searchQuery]);

  // Years available under current decade filter
  const visibleYears = useMemo(() => {
    if (decadeFilter === 'ALL') return ANCHOR_YEARS;
    return ANCHOR_YEARS.filter((yr) => getDecadeForYear(yr) === decadeFilter);
  }, [decadeFilter]);

  // Keep selectedYear synced when decade changes
  useEffect(() => {
    if (visibleYears.length > 0 && !visibleYears.includes(selectedYear)) {
      setSelectedYear(visibleYears[0]);
    }
  }, [visibleYears, selectedYear, setSelectedYear]);

  // Smoothly center the active year node along the dot-and-line track
  const scrollNodeToCenter = useCallback((year: number, smooth = true) => {
    const container = trackScrollRef.current;
    const node = nodeRefs.current[year];
    if (!container || !node) return;
    const targetLeft =
      node.offsetLeft - container.clientWidth / 2 + node.offsetWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: smooth ? 'smooth' : 'auto',
    });
  }, []);

  useEffect(() => {
    scrollNodeToCenter(selectedYear, true);
  }, [selectedYear, visibleYears, scrollNodeToCenter]);

  // Select nearest year dot to the track center after user drags/scrolls
  const snapNearestNodeToCenter = useCallback(() => {
    const container = trackScrollRef.current;
    if (!container || visibleYears.length === 0) return;
    const centerPos = container.scrollLeft + container.clientWidth / 2;
    let bestYear = visibleYears[0];
    let minDiff = Infinity;
    visibleYears.forEach((yr) => {
      const node = nodeRefs.current[yr];
      if (!node) return;
      const nodeCenter = node.offsetLeft + node.offsetWidth / 2;
      const diff = Math.abs(nodeCenter - centerPos);
      if (diff < minDiff) {
        minDiff = diff;
        bestYear = yr;
      }
    });
    if (bestYear !== selectedYear) {
      setSelectedYear(bestYear);
    } else {
      scrollNodeToCenter(bestYear, true);
    }
  }, [visibleYears, selectedYear, setSelectedYear, scrollNodeToCenter]);

  const handleTrackMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = trackScrollRef.current;
    if (!container) return;
    isTrackDraggingRef.current = true;
    trackDragMovedRef.current = false;
    trackDragStartXRef.current = e.pageX - container.offsetLeft;
    trackScrollLeftStartRef.current = container.scrollLeft;
  };

  const handleTrackMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isTrackDraggingRef.current || !trackScrollRef.current) return;
    const x = e.pageX - trackScrollRef.current.offsetLeft;
    const delta = x - trackDragStartXRef.current;
    if (Math.abs(delta) > 5) {
      trackDragMovedRef.current = true;
      e.preventDefault();
      trackScrollRef.current.scrollLeft = trackScrollLeftStartRef.current - delta;
    }
  };

  const handleTrackMouseUpOrLeave = () => {
    if (!isTrackDraggingRef.current) return;
    isTrackDraggingRef.current = false;
    if (trackDragMovedRef.current) {
      snapNearestNodeToCenter();
    }
  };

  // Events for the selected Year Snapshot. Declared before the memos that read it.
  const snapshotEvents = eventsByYear[selectedYear] ?? EMPTY_EVENTS;
  const selectedState = yearState[selectedYear];

  // Regions represented in the selected year
  const activeYearRegions = useMemo(() => {
    const regs = new Set<RegionCode>();
    snapshotEvents.forEach((ev) => regs.add(ev.region));
    return Array.from(regs);
  }, [snapshotEvents]);

  const activeFilterCount =
    (categoryFilter !== 'ALL' ? 1 : 0) +
    (regionFilter !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const clearAllFilters = () => {
    setDecadeFilter('ALL');
    setCategoryFilter('ALL');
    setRegionFilter('ALL');
    setSearchQuery('');
  };

  const displayedSnapshotEvents = useMemo(() => {
    return snapshotEvents.filter((ev) => {
      if (snapshotPillar !== 'ALL' && CATEGORY_META[ev.category].pillar !== snapshotPillar) {
        return false;
      }
      if (snapshotCatTab !== 'ALL' && ev.category !== snapshotCatTab) {
        return false;
      }
      return true;
    });
  }, [snapshotEvents, snapshotPillar, snapshotCatTab]);

  const toggleHint = (id: string) => {
    setExpandedHints((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const hasSearchOrFilter = activeFilterCount > 0;

  const cardSurface = dark
    ? 'bg-[#1C1C1E] border border-white/[0.08] text-neutral-100 shadow-[0_6px_24px_rgba(0,0,0,0.45)]'
    : 'bg-white border border-black/[0.05] text-neutral-900 shadow-[0_2px_16px_rgba(0,0,0,0.04)]';

  return (
    <div className="space-y-4">
      {/* APPLE-STYLE DECADE PILLS + FILTER TRIGGER */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {DECADE_RANGES.map((d) => {
            const active = decadeFilter === d.key;
            return (
              <button
                key={d.key}
                onClick={() => setDecadeFilter(d.key)}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer active:scale-95 ${
                  active
                    ? dark
                      ? 'bg-white text-black shadow-sm'
                      : 'bg-neutral-900 text-white shadow-sm'
                    : dark
                    ? 'bg-[#1C1C1E] text-neutral-400 border border-white/[0.08] hover:text-white'
                    : 'bg-white text-neutral-600 border border-black/[0.05] hover:text-neutral-900'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => setShowFilters((s) => !s)}
          className={`px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-all cursor-pointer active:scale-95 ${
            showFilters || activeFilterCount > 0
              ? dark
                ? 'bg-white text-black'
                : 'bg-neutral-900 text-white'
              : dark
              ? 'bg-[#1C1C1E] text-neutral-200 border border-white/[0.08]'
              : 'bg-white text-neutral-800 border border-black/[0.05]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>篩選</span>
          {activeFilterCount > 0 && (
            <span
              className={`w-4 h-4 rounded-full text-[10px] font-bold inline-flex items-center justify-center ${
                dark ? 'bg-black text-white' : 'bg-white text-black'
              }`}
            >
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* COLLAPSIBLE iOS SHEET FILTER DRAWER */}
      {showFilters && (
        <div className={`rounded-[24px] p-4 space-y-4 ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-tight opacity-60">
              搜尋與跨界分類
            </span>
            {activeFilterCount > 0 && (
              <button
                onClick={clearAllFilters}
                className="text-xs font-semibold opacity-70 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>重設</span>
              </button>
            )}
          </div>

          {/* iOS Rounded Search Field */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 opacity-40" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋關鍵字（例如：啟德、EVA、iPhone）"
              className={`w-full pl-10 pr-9 py-2.5 rounded-2xl text-sm outline-none transition-colors ${
                dark
                  ? 'bg-[#2C2C2E] text-white placeholder:text-neutral-500 focus:ring-2 focus:ring-white/25'
                  : 'bg-[#F2F2F7] text-neutral-900 placeholder:text-neutral-400 focus:ring-2 focus:ring-black/15'
              }`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full opacity-50 hover:opacity-100 cursor-pointer"
                aria-label="清除搜尋"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Category Pills */}
          <div className="space-y-2">
            <div className="text-[11px] font-medium opacity-50">分類</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setCategoryFilter('ALL')}
                className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                  categoryFilter === 'ALL'
                    ? dark
                      ? 'bg-white text-black'
                      : 'bg-neutral-900 text-white'
                    : dark
                    ? 'bg-[#2C2C2E] text-neutral-300'
                    : 'bg-[#F2F2F7] text-neutral-700'
                }`}
              >
                全部
              </button>
              {(Object.keys(CATEGORY_META) as CategoryCode[]).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(categoryFilter === cat ? 'ALL' : cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                    categoryFilter === cat
                      ? dark
                        ? 'bg-white text-black'
                        : 'bg-neutral-900 text-white'
                      : dark
                      ? 'bg-[#2C2C2E] text-neutral-300'
                      : 'bg-[#F2F2F7] text-neutral-700'
                  }`}
                >
                  {categoryLabels[cat] || CATEGORY_META[cat].label}
                </button>
              ))}
            </div>
          </div>

          {/* Region Pills */}
          <div className="space-y-2">
            <div className="text-[11px] font-medium opacity-50">地區</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setRegionFilter('ALL')}
                className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                  regionFilter === 'ALL'
                    ? dark
                      ? 'bg-white text-black'
                      : 'bg-neutral-900 text-white'
                    : dark
                    ? 'bg-[#2C2C2E] text-neutral-300'
                    : 'bg-[#F2F2F7] text-neutral-700'
                }`}
              >
                全部
              </button>
              {(Object.keys(REGION_META) as RegionCode[]).map((reg) => (
                <button
                  key={reg}
                  onClick={() => setRegionFilter(regionFilter === reg ? 'ALL' : reg)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                    regionFilter === reg
                      ? dark
                        ? 'bg-white text-black'
                        : 'bg-neutral-900 text-white'
                      : dark
                      ? 'bg-[#2C2C2E] text-neutral-300'
                      : 'bg-[#F2F2F7] text-neutral-700'
                  }`}
                >
                  {REGION_META[reg].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* FILTERED RESULTS VIEW OR YEAR SNAPSHOT */}
      {hasSearchOrFilter ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold opacity-65">
              找到 {filteredEvents.length} 個時間錨點{settled ? '' : ' · 其餘年份載入緊'}
            </span>
            <button
              onClick={clearAllFilters}
              className="text-xs font-semibold opacity-80 hover:opacity-100 cursor-pointer"
            >
              返回年度快照
            </button>
          </div>

          {filteredEvents.length === 0 ? (
            <div className={`rounded-[24px] p-10 text-center space-y-1.5 ${cardSurface}`}>
              <p className="font-semibold text-sm">搵唔到符合條件嘅歷史事件</p>
              <p className="text-xs opacity-55">試下換個關鍵字或者重設篩選。</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredEvents.map((ev) => (
                <article
                  key={ev.id}
                  className={`rounded-[22px] p-4 space-y-2.5 ${cardSurface}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        onClick={() => {
                          setSelectedYear(ev.year);
                          clearAllFilters();
                          setShowFilters(false);
                        }}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums cursor-pointer ${
                          dark ? 'bg-white text-black' : 'bg-neutral-900 text-white'
                        }`}
                      >
                        {ev.year}
                        {ev.month ? `.${String(ev.month).padStart(2, '0')}` : ''}
                      </button>
                      <CategoryPill category={ev.category} dark={dark} compact />
                    </div>
                    <span className="text-[11px] font-medium opacity-45">
                      {REGION_META[ev.region].label}
                    </span>
                  </div>
                  <h3 className="font-semibold text-[15px] leading-snug tracking-tight">
                    {ev.title}
                  </h3>
                  <p className="text-xs leading-relaxed opacity-70">{ev.summary}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* DOT & LINE DRAGGABLE TIMELINE TRACK */}
          <div className={`rounded-[24px] px-3 py-3.5 space-y-1.5 ${cardSurface}`}>
            <div className="flex items-center justify-between px-1.5">
              <span className="text-[11px] font-medium opacity-55">
                左右拉動時間線 · 點選年份圓點
              </span>
              <span className="text-[11px] font-semibold opacity-55 tabular-nums">
                {selectedYear} · {visibleYears.indexOf(selectedYear) + 1}/{visibleYears.length}
              </span>
            </div>

            <div className="relative">
              {/* Left & Right subtle edge fades */}
              <div
                className={`pointer-events-none absolute inset-y-0 left-0 w-7 z-10 bg-gradient-to-r ${
                  dark ? 'from-[#1C1C1E] to-transparent' : 'from-white to-transparent'
                }`}
              />
              <div
                className={`pointer-events-none absolute inset-y-0 right-0 w-7 z-10 bg-gradient-to-l ${
                  dark ? 'from-[#1C1C1E] to-transparent' : 'from-white to-transparent'
                }`}
              />

              <div
                ref={trackScrollRef}
                onMouseDown={handleTrackMouseDown}
                onMouseMove={handleTrackMouseMove}
                onMouseUp={handleTrackMouseUpOrLeave}
                onMouseLeave={handleTrackMouseUpOrLeave}
                className="relative flex items-center overflow-x-auto no-scrollbar snap-x snap-mandatory py-2 px-[36%] cursor-grab active:cursor-grabbing select-none"
              >
                {/* Continuous Horizontal Hairline Connecting All Year Dots */}
                <div
                  className={`pointer-events-none absolute left-0 right-0 top-[34px] h-[2px] ${
                    dark ? 'bg-white/[0.14]' : 'bg-black/[0.10]'
                  }`}
                  style={{ width: `${Math.max(visibleYears.length * 88 + 260, 400)}px` }}
                />

                {visibleYears.map((yr) => {
                  const active = yr === selectedYear;
                  return (
                    <button
                      key={yr}
                      ref={(el) => {
                        nodeRefs.current[yr] = el;
                      }}
                      onClick={() => {
                        if (trackDragMovedRef.current) {
                          trackDragMovedRef.current = false;
                          return;
                        }
                        setSelectedYear(yr);
                      }}
                      className="snap-center shrink-0 w-[88px] flex flex-col items-center justify-center relative z-10 py-1 group cursor-pointer focus:outline-none"
                      aria-label={`選擇 ${yr} 年`}
                    >
                      {/* Year Label Above Dot */}
                      <span
                        className={`text-[13px] font-bold tracking-tight tabular-nums transition-all duration-200 ${
                          active
                            ? dark
                              ? 'text-white scale-110'
                              : 'text-neutral-950 scale-110'
                            : dark
                            ? 'text-neutral-500 group-hover:text-neutral-300'
                            : 'text-neutral-400 group-hover:text-neutral-700'
                        }`}
                      >
                        {yr}
                      </span>

                      {/* Anchor Dot on the Line */}
                      <div className="h-6 flex items-center justify-center my-0.5">
                        <span
                          className={`rounded-full transition-all duration-200 ${
                            active
                              ? dark
                                ? 'w-4 h-4 bg-white ring-4 ring-white/25 shadow-[0_0_12px_rgba(255,255,255,0.6)]'
                                : 'w-4 h-4 bg-neutral-950 ring-4 ring-black/15 shadow-sm'
                              : dark
                              ? 'w-2.5 h-2.5 bg-neutral-600 group-hover:bg-neutral-400'
                              : 'w-2.5 h-2.5 bg-neutral-300 group-hover:bg-neutral-500'
                          }`}
                        />
                      </div>

                      {/* Decade Subtitle Below Dot */}
                      <span
                        className={`text-[10px] font-medium transition-opacity ${
                          active ? 'opacity-70' : 'opacity-35'
                        }`}
                      >
                        {yearState[yr] === 'pending' || yearState[yr] === 'error'
                          ? '待補'
                          : getDecadeForYear(yr).toUpperCase()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* APPLE MONOTONE HERO SNAPSHOT CARD */}
          <section
            className={`rounded-[28px] p-5 space-y-4 ${
              dark
                ? 'bg-[#1C1C1E] border border-white/[0.10] text-white shadow-[0_12px_36px_rgba(0,0,0,0.5)]'
                : 'bg-neutral-950 text-white shadow-[0_14px_34px_rgba(0,0,0,0.14)]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium tracking-wide text-neutral-400">
                  年度快照 · 同一年發生緊咩
                </div>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <h2 className="text-4xl sm:text-5xl font-bold tracking-tight tabular-nums leading-none">
                    {selectedYear}
                  </h2>
                  <span className="text-xs font-medium text-neutral-400">
                    {selectedState === 'pending' || selectedState === 'error'
                      ? '待補'
                      : selectedState !== 'loaded'
                      ? '載入緊…'
                      : `${snapshotEvents.length} 件跨界大事`}
                  </span>
                </div>
                {/* Region Pills for Current Year */}
                <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                  {activeYearRegions.map((reg) => (
                    <span
                      key={reg}
                      className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.10] text-neutral-300"
                    >
                      {REGION_META[reg].label}
                    </span>
                  ))}
                </div>
              </div>

              <button
                onClick={() => onStartYearDrill(selectedYear)}
                className={`px-4 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-neutral-200 font-semibold text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all ${
                  selectedState === 'loaded' ? '' : 'hidden'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>特訓呢年</span>
              </button>
            </div>

            {/* iOS Segmented Control inside Hero Card */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-white/[0.09]">
              {[
                { key: 'ALL' as PillarFilter, label: '全部' },
                { key: 'HK' as PillarFilter, label: '香港' },
                { key: 'ACG' as PillarFilter, label: '動漫遊戲' },
                { key: 'TECH' as PillarFilter, label: '科技世界' },
              ].map((tab) => {
                const active = snapshotPillar === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => {
                      setSnapshotPillar(tab.key);
                      setSnapshotCatTab('ALL');
                    }}
                    className={`py-2 px-1 rounded-xl text-[11px] font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-neutral-950 shadow-sm'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Category Sub-Chips with Per-Category Counts for Quick Navigation */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
              <button
                onClick={() => setSnapshotCatTab('ALL')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 transition-all cursor-pointer ${
                  snapshotCatTab === 'ALL'
                    ? 'bg-white text-neutral-950'
                    : 'bg-white/[0.08] text-neutral-300 hover:bg-white/[0.14]'
                }`}
              >
                全部分類 ({snapshotEvents.filter((e) => snapshotPillar === 'ALL' || CATEGORY_META[e.category].pillar === snapshotPillar).length})
              </button>
              {(Object.keys(CATEGORY_META) as CategoryCode[])
                .filter((cat) => snapshotPillar === 'ALL' || CATEGORY_META[cat].pillar === snapshotPillar)
                .map((cat) => {
                  const count = snapshotEvents.filter((e) => e.category === cat).length;
                  const active = snapshotCatTab === cat;
                  return (
                    <button
                      key={cat}
                      onClick={() => setSnapshotCatTab(active ? 'ALL' : cat)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 transition-all cursor-pointer ${
                        active
                          ? 'bg-white text-neutral-950 font-semibold'
                          : 'bg-white/[0.08] text-neutral-300 hover:bg-white/[0.14]'
                      }`}
                    >
                      {CATEGORY_META[cat].shortLabel} ({count})
                    </button>
                  );
                })}
            </div>
          </section>

          {/* SNAPSHOT EVENT CARDS */}
          {(selectedState === 'pending' || selectedState === 'error') && (
            <div className={`rounded-[24px] p-10 text-center space-y-1 ${cardSurface}`}>
              <p className="font-semibold">待補</p>
              <p className="text-xs opacity-60">呢一年尚未收錄。</p>
            </div>
          )}
          {selectedState === 'loading' && (
            <div className={`rounded-[24px] p-10 text-center text-sm opacity-60 ${cardSurface}`}>
              載入緊…
            </div>
          )}
          {selectedState === 'loaded' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {displayedSnapshotEvents.map((ev) => {
              const isHintOpen = !!expandedHints[ev.id];
              return (
                <article
                  key={ev.id}
                  className={`rounded-[24px] p-4.5 p-4 flex flex-col justify-between gap-3.5 ${cardSurface}`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <CategoryPill category={ev.category} dark={dark} compact />
                      <span className="text-[11px] font-medium opacity-45 tabular-nums">
                        {ev.month ? `${ev.month}月` : '全年'} · {REGION_META[ev.region].label}
                      </span>
                    </div>

                    <h3 className="font-semibold text-[15px] leading-snug tracking-tight">
                      {ev.title}
                    </h3>
                    <p className="text-[13px] leading-relaxed opacity-70">{ev.summary}</p>
                  </div>

                  {/* Subtle Apple-style Disclosure Toggle */}
                  <div>
                    <button
                      onClick={() => toggleHint(ev.id)}
                      className={`w-full py-2.5 px-3.5 rounded-2xl text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        dark
                          ? 'bg-white/[0.06] hover:bg-white/[0.10] text-neutral-200'
                          : 'bg-[#F2F2F7] hover:bg-black/[0.07] text-neutral-700'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 opacity-65 shrink-0" />
                        <span>{isHintOpen ? '收起時代聯想' : '時代記憶聯想'}</span>
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 opacity-50 transition-transform duration-200 ${
                          isHintOpen ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {isHintOpen && (
                      <div
                        className={`mt-2 p-3 rounded-2xl text-xs leading-relaxed ${
                          dark
                            ? 'bg-white/[0.04] text-neutral-300 border border-white/[0.06]'
                            : 'bg-neutral-50 text-neutral-600 border border-black/[0.05]'
                        }`}
                      >
                        {ev.cross_link_hint}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          )}
        </>
      )}
    </div>
  );
};

// ============================================================================
// 7. VIEW B: INTERACTIVE REVIEW ARCADE (4-CHOICE PAIRING + REALISTIC DECK)
// ============================================================================

type ArcadeSubTab = 'quiz' | 'swipe';
type QuizDirection = 'event-to-year' | 'year-to-event';

interface ArcadeProps {
  dark: boolean;
  mastery: MasteryStore;
  focusYear: number | null;
  clearFocusYear: () => void;
  recordAttempt: (events: ChronoEvent[], isCorrect: boolean, xpEarned?: number) => void;
}

// ----------------------------------------------------------------------------
// MODE A: 年份 ⇄ 事件配對 (Apple Monotone 4選1，支援正反方向)
// ----------------------------------------------------------------------------
const YearEventQuizGame: React.FC<{
  dark: boolean;
  mastery: MasteryStore;
  focusYear: number | null;
  clearFocusYear: () => void;
  recordAttempt: (events: ChronoEvent[], isCorrect: boolean, xpEarned?: number) => void;
}> = ({ dark, mastery, focusYear, clearFocusYear, recordAttempt }) => {
  const { quizEvents: CHRONO_EVENTS, readyYears: ANCHOR_YEARS, settled } = useCatalog();
  const [direction, setDirection] = useState<QuizDirection>('event-to-year');
  const [weakSpotFirst, setWeakSpotFirst] = useState<boolean>(true);
  const [selectedChoiceIdx, setSelectedChoiceIdx] = useState<number | null>(null);
  const [roundSeed, setRoundSeed] = useState<number>(0);
  const [pinnedYear, setPinnedYear] = useState<number | null>(null);

  useEffect(() => {
    if (focusYear && ANCHOR_YEARS.includes(focusYear)) {
      setPinnedYear(focusYear);
      setSelectedChoiceIdx(null);
      setRoundSeed((s) => s + 1);
      clearFocusYear();
    }
  }, [focusYear, clearFocusYear]);

  const question = useMemo(() => {
    if (!CHRONO_EVENTS.length || ANCHOR_YEARS.length < 2) return null;
    let targetEvent: ChronoEvent;
    if (pinnedYear && ANCHOR_YEARS.includes(pinnedYear)) {
      const yearEvents = CHRONO_EVENTS.filter((e) => e.year === pinnedYear);
      targetEvent = yearEvents[Math.floor(Math.random() * yearEvents.length)];
    } else if (weakSpotFirst) {
      targetEvent =
        weightedSample(CHRONO_EVENTS, (e) => computeEventPriority(e, mastery), 1)[0] ||
        CHRONO_EVENTS[0];
    } else {
      targetEvent = CHRONO_EVENTS[Math.floor(Math.random() * CHRONO_EVENTS.length)];
    }

    if (!targetEvent) return null;

    const otherYears = shuffleArray(ANCHOR_YEARS.filter((y) => y !== targetEvent.year)).slice(0, 3);

    if (direction === 'event-to-year') {
      const yearOptions = shuffleArray([targetEvent.year, ...otherYears]).map((yr) => ({
        id: String(yr),
        isCorrect: yr === targetEvent.year,
        year: yr,
        decade: getDecadeForYear(yr).toUpperCase(),
        eventRef: targetEvent,
      }));
      return { targetEvent, options: yearOptions };
    } else {
      const distractorEvents = otherYears
        .map((yr) => {
          const pool = CHRONO_EVENTS.filter((e) => e.year === yr);
          return pool[Math.floor(Math.random() * pool.length)];
        })
        .filter((ev): ev is ChronoEvent => Boolean(ev));
      const eventOptions = shuffleArray([targetEvent, ...distractorEvents]).map((ev) => ({
        id: ev.id,
        isCorrect: ev.year === targetEvent.year,
        year: ev.year,
        decade: getDecadeForYear(ev.year).toUpperCase(),
        eventRef: ev,
      }));
      return { targetEvent, options: eventOptions };
    }
  }, [direction, weakSpotFirst, roundSeed, pinnedYear, CHRONO_EVENTS, ANCHOR_YEARS]);

  if (!question || !question.targetEvent) {
    return (
      <div
        className={`rounded-[28px] p-8 text-center text-sm ${
          dark
            ? 'bg-[#1C1C1E] border border-white/[0.08] text-neutral-300'
            : 'bg-white border border-black/[0.05] text-neutral-600'
        }`}
      >
        {settled ? '未有足夠事件可以配對。' : '載入緊題目…'}
      </div>
    );
  }

  const handleChoose = (idx: number) => {
    if (selectedChoiceIdx !== null) return;
    setSelectedChoiceIdx(idx);
    const chosen = question.options[idx];
    recordAttempt([question.targetEvent], chosen.isCorrect, chosen.isCorrect ? 25 : 5);
  };

  const handleNextQuestion = () => {
    setPinnedYear(null);
    setSelectedChoiceIdx(null);
    setRoundSeed((s) => s + 1);
  };

  const handleSwitchDirection = (nextDir: QuizDirection) => {
    if (nextDir === direction) return;
    setDirection(nextDir);
    setSelectedChoiceIdx(null);
    setRoundSeed((s) => s + 1);
  };

  const isAnswered = selectedChoiceIdx !== null;
  const isUserCorrect = isAnswered && question.options[selectedChoiceIdx]?.isCorrect;

  const containerSurface = dark
    ? 'bg-[#1C1C1E] border border-white/[0.08] text-neutral-100 shadow-[0_12px_36px_rgba(0,0,0,0.5)]'
    : 'bg-white border border-black/[0.05] text-neutral-900 shadow-[0_4px_24px_rgba(0,0,0,0.05)]';

  return (
    <div className={`rounded-[28px] p-4 sm:p-5 ${containerSurface} space-y-4`}>
      {/* Top Status & Smart Mode Pill */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
              dark ? 'bg-white/[0.1] text-neutral-200' : 'bg-[#F2F2F7] text-neutral-700'
            }`}
          >
            4選1 配對
          </span>
          {pinnedYear && (
            <span
              className={`px-3 py-1 rounded-full text-[11px] font-semibold tabular-nums ${
                dark ? 'bg-white text-black' : 'bg-neutral-900 text-white'
              }`}
            >
              特訓 {pinnedYear}
            </span>
          )}
        </div>

        <button
          onClick={() => setWeakSpotFirst((w) => !w)}
          className={`px-3 py-1.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
            weakSpotFirst
              ? dark
                ? 'bg-white text-black'
                : 'bg-neutral-900 text-white'
              : dark
              ? 'bg-[#2C2C2E] text-neutral-400'
              : 'bg-[#F2F2F7] text-neutral-500'
          }`}
        >
          <Zap className="w-3 h-3" />
          <span>{weakSpotFirst ? '弱項優先' : '完全隨機'}</span>
        </button>
      </div>

      {/* Apple iOS Segmented Control (正 / 反) */}
      <div
        className={`grid grid-cols-2 p-1 rounded-2xl ${
          dark ? 'bg-[#2C2C2E]' : 'bg-[#F2F2F7]'
        }`}
      >
        <button
          onClick={() => handleSwitchDirection('event-to-year')}
          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            direction === 'event-to-year'
              ? dark
                ? 'bg-[#48484A] text-white shadow-sm'
                : 'bg-white text-neutral-950 shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
              : 'opacity-55 hover:opacity-85'
          }`}
        >
          正：事件 ➔ 年份
        </button>
        <button
          onClick={() => handleSwitchDirection('year-to-event')}
          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            direction === 'year-to-event'
              ? dark
                ? 'bg-[#48484A] text-white shadow-sm'
                : 'bg-white text-neutral-950 shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
              : 'opacity-55 hover:opacity-85'
          }`}
        >
          反：年份 ➔ 事件
        </button>
      </div>

      {/* QUESTION PROMPT CARD */}
      {direction === 'event-to-year' ? (
        <div
          className={`rounded-[22px] p-4 space-y-2.5 ${
            dark
              ? 'bg-[#2C2C2E]/70 border border-white/[0.06]'
              : 'bg-[#F2F2F7]/80 border border-black/[0.04]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <CategoryPill category={question.targetEvent.category} dark={dark} compact />
            <span className="text-[11px] font-medium opacity-50">
              {REGION_META[question.targetEvent.region].label}
            </span>
          </div>
          <h3 className="font-semibold text-base sm:text-lg leading-snug tracking-tight">
            {isAnswered
              ? question.targetEvent.title
              : maskYearInText(question.targetEvent.title, question.targetEvent.year)}
          </h3>
          <p className="text-xs sm:text-sm leading-relaxed opacity-70">
            {isAnswered
              ? question.targetEvent.summary
              : maskYearInText(question.targetEvent.summary, question.targetEvent.year)}
          </p>
        </div>
      ) : (
        <div
          className={`rounded-[24px] p-6 text-center space-y-1.5 ${
            dark ? 'bg-black border border-white/[0.08]' : 'bg-neutral-950 text-white'
          }`}
        >
          <div className="text-[11px] font-medium text-neutral-400">
            邊件事喺呢一年發生？
          </div>
          <div className="text-5xl sm:text-6xl font-bold tracking-tight tabular-nums text-white py-1">
            {question.targetEvent.year}
          </div>
          <div className="text-xs text-neutral-400">
            {getDecadeForYear(question.targetEvent.year).toUpperCase()} · 選出正確對應事件
          </div>
        </div>
      )}

      {/* 4 OPTIONS (Monotone High-Contrast States) */}
      {direction === 'event-to-year' ? (
        <div className="grid grid-cols-2 gap-2.5">
          {question.options.map((opt, idx) => {
            const picked = selectedChoiceIdx === idx;
            let btnStyle = dark
              ? 'bg-[#2C2C2E] border-white/[0.06] text-white hover:bg-[#3A3A3C]'
              : 'bg-[#F2F2F7] border-black/[0.04] text-neutral-900 hover:bg-neutral-200/80';

            if (isAnswered) {
              if (opt.isCorrect) {
                btnStyle = dark
                  ? 'bg-white border-white text-black shadow-[0_6px_20px_rgba(255,255,255,0.2)]'
                  : 'bg-neutral-950 border-neutral-950 text-white shadow-[0_6px_20px_rgba(0,0,0,0.18)]';
              } else if (picked) {
                btnStyle = dark
                  ? 'bg-[#1C1C1E] border-white/30 border-dashed text-neutral-400 line-through'
                  : 'bg-neutral-100 border-neutral-400 border-dashed text-neutral-500 line-through';
              } else {
                btnStyle = dark
                  ? 'bg-[#1C1C1E] border-transparent text-neutral-600 opacity-45'
                  : 'bg-neutral-100/70 border-transparent text-neutral-400 opacity-50';
              }
            }

            return (
              <button
                key={opt.id}
                onClick={() => handleChoose(idx)}
                disabled={isAnswered}
                className={`p-4 rounded-[20px] border text-center transition-all flex flex-col items-center justify-center gap-1 min-h-[84px] cursor-pointer active:scale-[0.97] ${btnStyle}`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums">
                    {opt.year}
                  </span>
                  {isAnswered && opt.isCorrect && <CheckCircle2 className="w-4 h-4" />}
                  {isAnswered && picked && !opt.isCorrect && <XCircle className="w-4 h-4" />}
                </div>
                <span className="text-[10px] font-medium opacity-60">{opt.decade}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {question.options.map((opt, idx) => {
            const picked = selectedChoiceIdx === idx;
            let cardStyle = dark
              ? 'bg-[#2C2C2E] border-white/[0.06] text-white hover:bg-[#3A3A3C]'
              : 'bg-[#F2F2F7] border-black/[0.04] text-neutral-900 hover:bg-neutral-200/80';

            if (isAnswered) {
              if (opt.isCorrect) {
                cardStyle = dark
                  ? 'bg-white border-white text-black shadow-md'
                  : 'bg-neutral-950 border-neutral-950 text-white shadow-md';
              } else if (picked) {
                cardStyle = dark
                  ? 'bg-[#1C1C1E] border-white/30 border-dashed text-neutral-400'
                  : 'bg-neutral-100 border-neutral-400 border-dashed text-neutral-500';
              } else {
                cardStyle = 'opacity-40 border-transparent';
              }
            }

            const isHighlighted = isAnswered && opt.isCorrect;

            return (
              <button
                key={opt.id}
                onClick={() => handleChoose(idx)}
                disabled={isAnswered}
                className={`w-full p-3.5 rounded-[20px] border text-left transition-all flex items-start gap-3 min-h-[68px] cursor-pointer active:scale-[0.98] ${cardStyle}`}
              >
                <span
                  className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                    isHighlighted
                      ? dark
                        ? 'bg-black text-white'
                        : 'bg-white text-black'
                      : dark
                      ? 'bg-white/[0.12] text-neutral-200'
                      : 'bg-black/[0.08] text-neutral-700'
                  }`}
                >
                  {['A', 'B', 'C', 'D'][idx]}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <CategoryPill
                      category={opt.eventRef.category}
                      dark={dark}
                      compact
                      inverted={isHighlighted}
                    />
                    {isAnswered && (
                      <span className="text-xs font-semibold tabular-nums opacity-75">
                        {opt.year} 年
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-sm leading-snug">
                    {isAnswered
                      ? opt.eventRef.title
                      : maskYearInText(opt.eventRef.title, opt.year)}
                  </div>
                </div>
                {isAnswered && opt.isCorrect && (
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                )}
                {isAnswered && picked && !opt.isCorrect && (
                  <XCircle className="w-5 h-5 shrink-0 mt-0.5 opacity-70" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* ANSWER FEEDBACK SHEET + NEXT BUTTON */}
      {isAnswered && (
        <div
          className={`p-4 rounded-[22px] space-y-3 ${
            dark
              ? 'bg-[#2C2C2E] border border-white/[0.08] text-neutral-100'
              : 'bg-[#F2F2F7] border border-black/[0.05] text-neutral-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {isUserCorrect ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-5 h-5 shrink-0 mt-0.5 opacity-60" />
            )}
            <div className="text-xs sm:text-sm space-y-1">
              <div className="font-semibold">
                {isUserCorrect
                  ? `答啱咗 · 正確年份係 ${question.targetEvent.year} 年`
                  : `爭少少 · 正確年份係 ${question.targetEvent.year} 年`}
              </div>
              <p className="opacity-70 leading-relaxed text-xs">
                {question.targetEvent.cross_link_hint}
              </p>
            </div>
          </div>

          <button
            onClick={handleNextQuestion}
            className={`w-full py-3.5 rounded-full font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-transform ${
              dark ? 'bg-white text-black' : 'bg-neutral-950 text-white'
            }`}
          >
            <Play className="w-4 h-4 fill-current" />
            <span>下一題</span>
          </button>
        </div>
      )}
    </div>
  );
};

// ----------------------------------------------------------------------------
// MODE B: 擬真啤牌滑動卡片重溫 (Realistic Layered Playing-Card Deck)
// ----------------------------------------------------------------------------
const SwipeFlashcardsGame: React.FC<{
  dark: boolean;
}> = ({ dark }) => {
  const { quizEvents: CHRONO_EVENTS, settled } = useCatalog();
  const [decadeScope, setDecadeScope] = useState<DecadeKey | 'ALL'>('ALL');
  const [deck, setDeck] = useState<ChronoEvent[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);

  // Tactile playing-card drag & fly-out physics state
  const [dragPos, setDragPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [exitDirection, setExitDirection] = useState<'left' | 'right' | null>(null);

  const pointerStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const gestureLockRef = useRef<'horizontal' | 'vertical' | null>(null);
  const didMoveRef = useRef<boolean>(false);
  const exitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, []);

  const buildDeck = useCallback((scope: DecadeKey | 'ALL') => {
    if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    const pool =
      scope === 'ALL'
        ? CHRONO_EVENTS
        : CHRONO_EVENTS.filter((ev) => getDecadeForYear(ev.year) === scope);
    setDeck(shuffleArray(pool));
    setCurrentIndex(0);
    setIsFlipped(false);
    setDragPos({ x: 0, y: 0 });
    setExitDirection(null);
    setIsDragging(false);
  }, [CHRONO_EVENTS]);

  useEffect(() => {
    if (!settled) return;
    buildDeck(decadeScope);
    // Rebuild the deck once the year files have all settled, and when the player changes decade via buildDeck itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled, CHRONO_EVENTS]);

  // Fly card smoothly off-screen like dealing/flicking a real playing card
  const flingCard = useCallback(
    (dir: 'left' | 'right') => {
      if (exitDirection || deck.length === 0) return;
      setExitDirection(dir);
      setIsDragging(false);

      exitTimerRef.current = window.setTimeout(() => {
        setIsFlipped(false);
        setExitDirection(null);
        setDragPos({ x: 0, y: 0 });
        setCurrentIndex((prev) => {
          if (dir === 'left') {
            if (prev + 1 >= deck.length) {
              setDeck((old) => shuffleArray(old));
              return 0;
            }
            return prev + 1;
          } else {
            return (prev - 1 + deck.length) % deck.length;
          }
        });
      }, 260);
    },
    [deck.length, exitDirection]
  );

  // Unified pointer start/move/end for touch & mouse
  const handleStart = (clientX: number, clientY: number) => {
    if (exitDirection) return;
    pointerStartRef.current = { x: clientX, y: clientY, time: Date.now() };
    gestureLockRef.current = null;
    didMoveRef.current = false;
    setIsDragging(true);
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (!pointerStartRef.current || exitDirection) return;
    const dx = clientX - pointerStartRef.current.x;
    const dy = clientY - pointerStartRef.current.y;

    if (!gestureLockRef.current) {
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
        gestureLockRef.current = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical';
      }
    }

    if (gestureLockRef.current === 'horizontal') {
      didMoveRef.current = true;
      // Natural arc resistance vertically while gliding smoothly horizontally
      setDragPos({ x: dx, y: dy * 0.28 });
    }
  };

  const handleEnd = () => {
    if (!pointerStartRef.current) return;
    const elapsed = Math.max(1, Date.now() - pointerStartRef.current.time);
    const velocity = Math.abs(dragPos.x) / elapsed; // px per ms

    const shouldFling = Math.abs(dragPos.x) > 82 || (Math.abs(dragPos.x) > 36 && velocity > 0.45);

    if (gestureLockRef.current === 'horizontal' && shouldFling) {
      flingCard(dragPos.x < 0 ? 'left' : 'right');
    } else {
      setIsDragging(false);
      setDragPos({ x: 0, y: 0 });
    }

    pointerStartRef.current = null;
    gestureLockRef.current = null;
  };

  const handleCardClick = () => {
    if (didMoveRef.current || exitDirection) return;
    setIsFlipped((f) => !f);
  };

  // Top 3 visible cards in the stacked playing-card deck
  const stackCards = useMemo(() => {
    if (deck.length === 0) return [];
    const list: { event: ChronoEvent; offset: number }[] = [];
    const visibleCount = Math.min(3, deck.length);
    for (let i = 0; i < visibleCount; i++) {
      list.push({
        event: deck[(currentIndex + i) % deck.length],
        offset: i,
      });
    }
    return list;
  }, [deck, currentIndex]);

  // Real-time progress (0 -> 1) used to smoothly raise underlying cards as you drag the top card
  const dragProgress = exitDirection ? 1 : Math.min(1, Math.abs(dragPos.x) / 160);

  const frontFaceClass = dark
    ? 'bg-[#1C1C1E] text-white border border-white/[0.14] shadow-[0_18px_40px_rgba(0,0,0,0.65)]'
    : 'bg-white text-neutral-950 border border-black/[0.08] shadow-[0_16px_38px_rgba(0,0,0,0.10)]';

  const backFaceClass = dark
    ? 'bg-[#F5F5F7] text-neutral-950 border border-white shadow-[0_18px_40px_rgba(0,0,0,0.65)]'
    : 'bg-[#111113] text-white border border-neutral-800 shadow-[0_18px_40px_rgba(0,0,0,0.22)]';

  return (
    <div className="space-y-4">
      {/* Decade Filter Pills + Shuffle Button */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {DECADE_RANGES.map((d) => {
            const active = decadeScope === d.key;
            return (
              <button
                key={d.key}
                onClick={() => {
                  setDecadeScope(d.key);
                  buildDeck(d.key);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer active:scale-95 ${
                  active
                    ? dark
                      ? 'bg-white text-black'
                      : 'bg-neutral-900 text-white'
                    : dark
                    ? 'bg-[#1C1C1E] text-neutral-400 border border-white/[0.08]'
                    : 'bg-white text-neutral-600 border border-black/[0.05]'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => buildDeck(decadeScope)}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all ${
            dark
              ? 'bg-[#1C1C1E] text-neutral-200 border border-white/[0.10]'
              : 'bg-white text-neutral-800 border border-black/[0.06] shadow-xs'
          }`}
        >
          <Shuffle className="w-3.5 h-3.5" />
          <span>洗牌</span>
        </button>
      </div>

      {/* Subtle Counter Row */}
      <div className="flex items-center justify-between px-1 text-[11px] font-medium opacity-55">
        <span>左右掃動出牌 · 輕點翻轉啤牌</span>
        <span className="tabular-nums font-semibold">
          {deck.length === 0 ? (settled ? '未有牌' : '載入緊') : `${currentIndex + 1} / ${deck.length}`}
        </span>
      </div>

      {/* REALISTIC 3-LAYER PLAYING CARD STACK STAGE */}
      <div className="relative mx-auto w-full max-w-[360px] h-[440px] sm:h-[465px] select-none touch-pan-y">
        {[...stackCards].reverse().map(({ event, offset }) => {
          const isTop = offset === 0;
          const suit = CATEGORY_META[event.category].suit;
          const shortYear = String(event.year).slice(-2);

          // Underlying cards smoothly lift up & straighten as the top card is dragged away
          let cardTransform = '';
          let cardOpacity = 1;

          if (isTop) {
            if (exitDirection === 'left') {
              cardTransform = 'translate3d(-440px, 34px, 0) rotate(-24deg)';
              cardOpacity = 0;
            } else if (exitDirection === 'right') {
              cardTransform = 'translate3d(440px, 34px, 0) rotate(24deg)';
              cardOpacity = 0;
            } else {
              const tiltDeg = dragPos.x * 0.065;
              cardTransform = `translate3d(${dragPos.x}px, ${dragPos.y}px, 0) rotate(${tiltDeg}deg)`;
              cardOpacity = 1;
            }
          } else if (offset === 1) {
            const scale = 0.94 + dragProgress * 0.06;
            const yShift = 14 - dragProgress * 14;
            const rot = -2.2 + dragProgress * 2.2;
            cardTransform = `translate3d(0, ${yShift}px, 0) scale(${scale}) rotate(${rot}deg)`;
            cardOpacity = 0.86 + dragProgress * 0.14;
          } else {
            const scale = 0.88 + dragProgress * 0.06;
            const yShift = 28 - dragProgress * 14;
            const rot = 2.4 - dragProgress * 0.2;
            cardTransform = `translate3d(0, ${yShift}px, 0) scale(${scale}) rotate(${rot}deg)`;
            cardOpacity = 0.62 + dragProgress * 0.24;
          }

          const swipeBadgeOpacity = isTop
            ? Math.min(1, Math.max(0, (Math.abs(dragPos.x) - 24) / 70))
            : 0;
          const isSwipingLeft = isTop && dragPos.x < -24;
          const isSwipingRight = isTop && dragPos.x > 24;

          return (
            <div
              key={`${event.id}-${offset}`}
              onTouchStart={
                isTop ? (e) => handleStart(e.touches[0].clientX, e.touches[0].clientY) : undefined
              }
              onTouchMove={
                isTop ? (e) => handleMove(e.touches[0].clientX, e.touches[0].clientY) : undefined
              }
              onTouchEnd={isTop ? handleEnd : undefined}
              onMouseDown={isTop ? (e) => handleStart(e.clientX, e.clientY) : undefined}
              onMouseMove={
                isTop
                  ? (e) => {
                      if (isDragging) handleMove(e.clientX, e.clientY);
                    }
                  : undefined
              }
              onMouseUp={isTop ? handleEnd : undefined}
              onMouseLeave={isTop && isDragging ? handleEnd : undefined}
              onClick={isTop ? handleCardClick : undefined}
              style={{
                zIndex: 30 - offset * 10,
                transform: cardTransform,
                opacity: cardOpacity,
                transition:
                  isTop && isDragging
                    ? 'none'
                    : exitDirection && isTop
                    ? 'transform 0.26s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.24s ease-out'
                    : 'transform 0.36s cubic-bezier(0.22, 1.18, 0.36, 1), opacity 0.3s ease',
              }}
              className={`absolute inset-0 ${
                isTop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
              }`}
            >
              {/* 3D Perspective Flip Container */}
              <div className="w-full h-full card-perspective">
                <div
                  className="relative w-full h-full card-preserve-3d"
                  style={{
                    transform: isTop && isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                    transition: 'transform 0.56s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  {/* ==================== FRONT FACE (謎題牌面) ==================== */}
                  <div
                    className={`absolute inset-0 rounded-[28px] p-3.5 card-backface-hidden flex flex-col ${frontFaceClass}`}
                  >
                    {/* Luxury Playing Card Inner Hairline Frame */}
                    <div
                      className={`flex-1 rounded-[20px] border p-4 flex flex-col justify-between relative overflow-hidden ${
                        dark ? 'border-white/[0.10]' : 'border-black/[0.08]'
                      }`}
                    >
                      {/* Swipe Direction Stamp Feedback */}
                      {isSwipingLeft && (
                        <div
                          style={{ opacity: swipeBadgeOpacity }}
                          className={`pointer-events-none absolute top-4 right-4 z-20 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide ${
                            dark ? 'bg-white text-black' : 'bg-neutral-950 text-white'
                          }`}
                        >
                          下一張 ➔
                        </div>
                      )}
                      {isSwipingRight && (
                        <div
                          style={{ opacity: swipeBadgeOpacity }}
                          className={`pointer-events-none absolute top-4 left-4 z-20 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide ${
                            dark ? 'bg-white text-black' : 'bg-neutral-950 text-white'
                          }`}
                        >
                          ⬅ 上一張
                        </div>
                      )}

                      {/* Top Playing-Card Corner Index + Category */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col items-center leading-none">
                          <span className="text-lg font-bold tracking-tight">?</span>
                          <span className="text-base mt-0.5 opacity-80">{suit}</span>
                        </div>
                        <CategoryPill category={event.category} dark={dark} compact />
                      </div>

                      {/* Center Editorial Card Body */}
                      <div className="my-auto py-3 space-y-3 text-center">
                        <div className="text-[11px] font-medium tracking-widest uppercase opacity-40">
                          {REGION_META[event.region].label} · TIME ANCHOR
                        </div>

                        <h3 className="font-bold text-xl leading-snug tracking-tight px-1">
                          {maskYearInText(event.title, event.year)}
                        </h3>

                        <p className="text-[13px] leading-relaxed opacity-65 line-clamp-5 px-1">
                          {maskYearInText(event.summary, event.year)}
                        </p>
                      </div>

                      {/* Bottom Playing-Card Mirror Index + Tap Hint */}
                      <div className="flex items-end justify-between gap-2 pt-2">
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium opacity-45">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>輕點翻牌睇年份</span>
                        </div>
                        <div className="flex flex-col items-center leading-none rotate-180">
                          <span className="text-lg font-bold tracking-tight">?</span>
                          <span className="text-base mt-0.5 opacity-80">{suit}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ==================== BACK FACE (翻牌揭曉面) ==================== */}
                  <div
                    className={`absolute inset-0 rounded-[28px] p-3.5 card-backface-hidden card-rotate-y-180 flex flex-col ${backFaceClass}`}
                  >
                    <div
                      className={`flex-1 rounded-[20px] border p-4 flex flex-col justify-between relative overflow-hidden ${
                        dark ? 'border-black/[0.10]' : 'border-white/[0.14]'
                      }`}
                    >
                      {/* Top-Left Revealed Year Corner Index */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col items-center leading-none">
                          <span className="text-base font-bold tabular-nums">{shortYear}</span>
                          <span className="text-base mt-0.5 opacity-80">{suit}</span>
                        </div>
                        <CategoryPill category={event.category} dark={dark} compact inverted />
                      </div>

                      {/* Giant Revealed Year + Memory Link */}
                      <div className="my-auto py-2 space-y-3.5 text-center">
                        <div>
                          <div className="text-[11px] font-medium opacity-55">
                            {event.month ? `${event.month} 月` : '全年'} ·{' '}
                            {getDecadeForYear(event.year).toUpperCase()}
                          </div>
                          <div className="text-5xl font-bold tracking-tighter tabular-nums mt-0.5">
                            {event.year}
                          </div>
                        </div>

                        <h3 className="font-semibold text-[15px] leading-snug px-1">
                          {event.title}
                        </h3>

                        <div
                          className={`p-3.5 rounded-2xl text-xs leading-relaxed text-left ${
                            dark ? 'bg-black/[0.06] text-neutral-800' : 'bg-white/[0.09] text-neutral-200'
                          }`}
                        >
                          <div className="font-semibold mb-1 inline-flex items-center gap-1 opacity-75">
                            <Lightbulb className="w-3.5 h-3.5" />
                            <span>時代聯想</span>
                          </div>
                          <p className="opacity-90">{event.cross_link_hint}</p>
                        </div>
                      </div>

                      {/* Bottom-Right Mirrored Playing-Card Index */}
                      <div className="flex items-end justify-between gap-2 pt-1">
                        <span className="text-[11px] font-medium opacity-50">
                          左右滑出下一張牌
                        </span>
                        <div className="flex flex-col items-center leading-none rotate-180">
                          <span className="text-base font-bold tabular-nums">{shortYear}</span>
                          <span className="text-base mt-0.5 opacity-80">{suit}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* TACTILE APPLE ROUNDED DECK CONTROLS */}
      <div className="flex items-center justify-center gap-3.5 pt-1">
        <button
          onClick={() => flingCard('right')}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
            dark
              ? 'bg-[#1C1C1E] border border-white/[0.10] text-white hover:bg-[#2C2C2E]'
              : 'bg-white border border-black/[0.06] text-neutral-800 shadow-[0_4px_16px_rgba(0,0,0,0.06)] hover:bg-neutral-50'
          }`}
          aria-label="上一張牌"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          onClick={() => setIsFlipped((f) => !f)}
          className={`px-6 h-14 rounded-full font-semibold text-sm inline-flex items-center gap-2 transition-all cursor-pointer active:scale-95 ${
            dark
              ? 'bg-white text-black shadow-[0_8px_24px_rgba(255,255,255,0.16)]'
              : 'bg-neutral-950 text-white shadow-[0_8px_24px_rgba(0,0,0,0.18)]'
          }`}
        >
          <RotateCw className={`w-4 h-4 transition-transform duration-300 ${isFlipped ? 'rotate-180' : ''}`} />
          <span>{isFlipped ? '翻回正面' : '翻牌揭曉'}</span>
        </button>

        <button
          onClick={() => flingCard('left')}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
            dark
              ? 'bg-[#1C1C1E] border border-white/[0.10] text-white hover:bg-[#2C2C2E]'
              : 'bg-white border border-black/[0.06] text-neutral-800 shadow-[0_4px_16px_rgba(0,0,0,0.06)] hover:bg-neutral-50'
          }`}
          aria-label="下一張牌"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// ARCADE CONTAINER (Apple Segmented Switcher for Pairing & Playing-Card Deck)
// ----------------------------------------------------------------------------
const ArcadeView: React.FC<ArcadeProps> = ({
  dark,
  mastery,
  focusYear,
  clearFocusYear,
  recordAttempt,
}) => {
  const [subTab, setSubTab] = useState<ArcadeSubTab>('quiz');

  useEffect(() => {
    if (focusYear) setSubTab('quiz');
  }, [focusYear]);

  return (
    <div className="space-y-4">
      {/* Apple-Style Dual Mode Switcher */}
      <div
        className={`grid grid-cols-2 gap-1.5 p-1.5 rounded-[22px] ${
          dark
            ? 'bg-[#1C1C1E] border border-white/[0.08]'
            : 'bg-black/[0.05]'
        }`}
      >
        <button
          onClick={() => setSubTab('quiz')}
          className={`py-2.5 px-3 rounded-[16px] text-left transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] ${
            subTab === 'quiz'
              ? dark
                ? 'bg-white text-black shadow-sm'
                : 'bg-white text-neutral-950 shadow-[0_2px_10px_rgba(0,0,0,0.08)]'
              : 'opacity-60 hover:opacity-90'
          }`}
        >
          <ArrowLeftRight className="w-4 h-4 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold leading-tight truncate">
              年份事件配對
            </div>
          </div>
        </button>

        <button
          onClick={() => setSubTab('swipe')}
          className={`py-2.5 px-3 rounded-[16px] text-left transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] ${
            subTab === 'swipe'
              ? dark
                ? 'bg-white text-black shadow-sm'
                : 'bg-white text-neutral-950 shadow-[0_2px_10px_rgba(0,0,0,0.08)]'
              : 'opacity-60 hover:opacity-90'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold leading-tight truncate">
              啤牌滑動重溫
            </div>
          </div>
        </button>
      </div>

      {subTab === 'quiz' ? (
        <YearEventQuizGame
          dark={dark}
          mastery={mastery}
          focusYear={focusYear}
          clearFocusYear={clearFocusYear}
          recordAttempt={recordAttempt}
        />
      ) : (
        <SwipeFlashcardsGame dark={dark} />
      )}
    </div>
  );
};

// ============================================================================
// 8. MAIN APPLICATION SHELL (Apple Official App Aesthetic + Monotone Palette)
// ============================================================================

type MainTab = 'timeline' | 'arcade';

function ChronoAnchorApp() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('chronoanchor_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<MainTab>('timeline');
  const [selectedYear, setSelectedYear] = useState<number>(1997);
  const [focusDrillYear, setFocusDrillYear] = useState<number | null>(null);
  const [mastery, setMastery] = useState<MasteryStore>(() => loadMasteryStore());
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem('chronoanchor_theme', dark ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [dark]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2000);
  }, []);

  /** Silent background spaced-repetition recorder (powers smart quiz selection) */
  const recordAttempt = useCallback(
    (events: ChronoEvent[], isCorrect: boolean, xpEarned = 20) => {
      let nextStreak = 0;
      setMastery((prev) => {
        nextStreak = isCorrect ? prev.streak + 1 : 0;
        const next: MasteryStore = {
          ...prev,
          xp: prev.xp + (isCorrect ? xpEarned : Math.min(5, xpEarned)),
          streak: nextStreak,
          bestStreak: isCorrect ? Math.max(prev.bestStreak, nextStreak) : prev.bestStreak,
          totalPlayed: prev.totalPlayed + 1,
          totalCorrect: prev.totalCorrect + (isCorrect ? 1 : 0),
          byEvent: { ...prev.byEvent },
          byYear: { ...prev.byYear },
          byCategory: { ...prev.byCategory },
          byDecade: { ...prev.byDecade },
        };

        const seenYears = new Set<number>();
        const seenDecades = new Set<DecadeKey>();

        events.forEach((ev) => {
          const oldEv = next.byEvent[ev.id] || {
            attempts: 0,
            correct: 0,
            lastReviewedAt: Date.now(),
            easeScore: 50,
          };
          const attempts = oldEv.attempts + 1;
          const correct = oldEv.correct + (isCorrect ? 1 : 0);
          next.byEvent[ev.id] = {
            attempts,
            correct,
            lastReviewedAt: Date.now(),
            easeScore: Math.round((correct / attempts) * 100),
          };

          const oldCat = next.byCategory[ev.category] || { attempts: 0, correct: 0 };
          next.byCategory[ev.category] = {
            attempts: oldCat.attempts + 1,
            correct: oldCat.correct + (isCorrect ? 1 : 0),
          };

          if (!seenYears.has(ev.year)) {
            seenYears.add(ev.year);
            const oldYr = next.byYear[ev.year] || { attempts: 0, correct: 0 };
            next.byYear[ev.year] = {
              attempts: oldYr.attempts + 1,
              correct: oldYr.correct + (isCorrect ? 1 : 0),
            };
          }

          const dec = getDecadeForYear(ev.year);
          if (!seenDecades.has(dec)) {
            seenDecades.add(dec);
            const oldDec = next.byDecade[dec] || { attempts: 0, correct: 0 };
            next.byDecade[dec] = {
              attempts: oldDec.attempts + 1,
              correct: oldDec.correct + (isCorrect ? 1 : 0),
            };
          }
        });

        saveMasteryStore(next);
        return next;
      });

      if (isCorrect) {
        showToast(`+${xpEarned} XP · 連勝 ${mastery.streak + 1}`);
      }
    },
    [showToast, mastery.streak]
  );

  const handleDrillYear = (year: number) => {
    setFocusDrillYear(year);
    setActiveTab('arcade');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className={`min-h-screen transition-colors duration-300 pb-28 sm:pb-12 overflow-x-hidden apple-font ${
        dark ? 'bg-black text-neutral-100' : 'bg-[#F2F2F7] text-neutral-900'
      }`}
    >
      <style>{`
        .apple-font {
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang HK", "Helvetica Neue", sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        .card-perspective { perspective: 1200px; }
        .card-preserve-3d { transform-style: preserve-3d; }
        .card-backface-hidden {
          backface-visibility: hidden;
          -webkit-backface-visibility: hidden;
        }
        .card-rotate-y-180 { transform: rotateY(180deg); }
      `}</style>

      {/* APPLE TRANSLUCENT GLASS NAVIGATION HEADER */}
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-xl ${
          dark
            ? 'bg-black/75 border-white/[0.08]'
            : 'bg-[#F2F2F7]/80 border-black/[0.06]'
        }`}
      >
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          {/* Minimal Monotone Brand */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 shrink-0 rounded-xl flex items-center justify-center font-bold text-sm ${
                dark ? 'bg-white text-black' : 'bg-neutral-950 text-white'
              }`}
            >
              錨
            </div>
            <div className="min-w-0">
              <h1 className="font-semibold text-[15px] tracking-tight leading-none truncate">
                ChronoAnchor
              </h1>
              <p className="text-[11px] opacity-50 mt-0.5 truncate">
                時間錨點 · 1990–2027
              </p>
            </div>
          </div>

          {/* Desktop iOS Segmented Tab Switcher */}
          <nav
            className={`hidden sm:flex items-center p-1 rounded-full ${
              dark ? 'bg-[#1C1C1E] border border-white/[0.08]' : 'bg-black/[0.06]'
            }`}
          >
            {[
              { id: 'timeline' as MainTab, label: '時間軸', icon: Calendar },
              { id: 'arcade' as MainTab, label: '記憶遊樂場', icon: Gamepad2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? dark
                        ? 'bg-white text-black shadow-sm'
                        : 'bg-white text-neutral-950 shadow-sm'
                      : 'opacity-60 hover:opacity-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact Monotone Streak Pill & Theme Button */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold tabular-nums ${
                dark
                  ? 'bg-[#1C1C1E] border border-white/[0.08] text-neutral-200'
                  : 'bg-white border border-black/[0.05] text-neutral-800 shadow-2xs'
              }`}
            >
              <Flame className="w-3.5 h-3.5 opacity-75" />
              <span>{mastery.streak}</span>
              <span className="opacity-25">·</span>
              <span className="opacity-70">{mastery.xp}</span>
            </div>

            <button
              onClick={() => setDark((d) => !d)}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
                dark
                  ? 'bg-[#1C1C1E] border border-white/[0.08] text-neutral-200'
                  : 'bg-white border border-black/[0.05] text-neutral-800 shadow-2xs'
              }`}
              aria-label="切換深淺色主題"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT VIEWPORT */}
      <main className="max-w-5xl mx-auto px-4 py-4 sm:py-6">
        {activeTab === 'timeline' ? (
          <TimelineView
            dark={dark}
            selectedYear={selectedYear}
            setSelectedYear={setSelectedYear}
            onStartYearDrill={handleDrillYear}
          />
        ) : (
          <div className="max-w-lg mx-auto">
            <ArcadeView
              dark={dark}
              mastery={mastery}
              focusYear={focusDrillYear}
              clearFocusYear={() => setFocusDrillYear(null)}
              recordAttempt={recordAttempt}
            />
          </div>
        )}
      </main>

      {/* FLOATING DYNAMIC-ISLAND STYLE TOAST */}
      {toastMsg && (
        <div
          className={`fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-semibold tracking-tight shadow-xl backdrop-blur-md ${
            dark
              ? 'bg-white text-black'
              : 'bg-neutral-950/95 text-white'
          }`}
        >
          {toastMsg}
        </div>
      )}

      {/* MOBILE FLOATING iOS TAB BAR */}
      <div
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 px-5 pt-2 pointer-events-none"
        style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}
      >
        <nav
          className={`pointer-events-auto max-w-xs mx-auto p-1.5 rounded-full grid grid-cols-2 gap-1 backdrop-blur-2xl border shadow-[0_10px_32px_rgba(0,0,0,0.14)] ${
            dark
              ? 'bg-[#1C1C1E]/88 border-white/[0.12]'
              : 'bg-white/88 border-black/[0.08]'
          }`}
        >
          {[
            { id: 'timeline' as MainTab, label: '時間軸', icon: Calendar },
            { id: 'arcade' as MainTab, label: '記憶遊樂場', icon: Gamepad2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`py-2.5 px-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer transition-all active:scale-95 ${
                  active
                    ? dark
                      ? 'bg-white text-black shadow-sm'
                      : 'bg-neutral-950 text-white shadow-sm'
                    : 'opacity-55'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <CatalogProvider>
        <ChronoAnchorApp />
      </CatalogProvider>
    </AppErrorBoundary>
  );
}