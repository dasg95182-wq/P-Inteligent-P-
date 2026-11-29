import { useMemo, useState, type FormEvent } from "react";
import { Plus, Search, Sparkles, Trash2 } from "lucide-react";
import type { MemoryCategory, MemoryItem } from "../types/pee";

interface MemoryVaultProps {
  memories: MemoryItem[];
  onAddMemory: (fact: string, category: MemoryCategory | "auto") => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
}

interface CategoryStyle {
  label: string;
  chipClass: string;
  dotClass: string;
  activeNavClass: string;
  navDotClass: string;
  accentBarClass: string;
}

const CATEGORY_META: Record<MemoryCategory, CategoryStyle> = {
  family: {
    label: "Family",
    chipClass: "bg-rose-500/15 text-rose-300 border border-rose-500/35",
    dotClass: "bg-rose-400",
    activeNavClass: "bg-rose-600/90 text-white border-rose-400/60 shadow-sm shadow-rose-950/50",
    navDotClass: "bg-rose-400",
    accentBarClass: "bg-rose-400/80",
  },
  friends: {
    label: "Friends",
    chipClass: "bg-cyan-500/15 text-cyan-300 border border-cyan-500/35",
    dotClass: "bg-cyan-400",
    activeNavClass: "bg-cyan-600/90 text-white border-cyan-400/60 shadow-sm shadow-cyan-950/50",
    navDotClass: "bg-cyan-400",
    accentBarClass: "bg-cyan-400/80",
  },
  preference: {
    label: "Preferences",
    chipClass: "bg-violet-500/15 text-violet-300 border border-violet-500/35",
    dotClass: "bg-violet-400",
    activeNavClass: "bg-violet-600/90 text-white border-violet-400/60 shadow-sm shadow-violet-950/50",
    navDotClass: "bg-violet-400",
    accentBarClass: "bg-violet-400/80",
  },
  important_date: {
    label: "Important Dates",
    chipClass: "bg-amber-500/15 text-amber-300 border border-amber-500/35",
    dotClass: "bg-amber-400",
    activeNavClass: "bg-amber-600/90 text-white border-amber-400/60 shadow-sm shadow-amber-950/50",
    navDotClass: "bg-amber-400",
    accentBarClass: "bg-amber-400/80",
  },
  task: {
    label: "Tasks",
    chipClass: "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35",
    dotClass: "bg-emerald-400",
    activeNavClass: "bg-emerald-600/90 text-white border-emerald-400/60 shadow-sm shadow-emerald-950/50",
    navDotClass: "bg-emerald-400",
    accentBarClass: "bg-emerald-400/80",
  },
  location: {
    label: "Locations",
    chipClass: "bg-sky-500/15 text-sky-300 border border-sky-500/35",
    dotClass: "bg-sky-400",
    activeNavClass: "bg-sky-600/90 text-white border-sky-400/60 shadow-sm shadow-sky-950/50",
    navDotClass: "bg-sky-400",
    accentBarClass: "bg-sky-400/80",
  },
  personal: {
    label: "Personal",
    chipClass: "bg-indigo-500/15 text-indigo-300 border border-indigo-500/35",
    dotClass: "bg-indigo-400",
    activeNavClass: "bg-indigo-600/90 text-white border-indigo-400/60 shadow-sm shadow-indigo-950/50",
    navDotClass: "bg-indigo-400",
    accentBarClass: "bg-indigo-400/80",
  },
  other: {
    label: "Other",
    chipClass: "bg-slate-500/15 text-slate-300 border border-slate-500/35",
    dotClass: "bg-slate-400",
    activeNavClass: "bg-slate-600 text-white border-slate-400/50",
    navDotClass: "bg-slate-400",
    accentBarClass: "bg-slate-400/60",
  },
};

const FILTER_ORDER: MemoryCategory[] = [
  "family",
  "friends",
  "preference",
  "important_date",
  "task",
  "location",
  "personal",
  "other",
];

export function MemoryVault({
  memories,
  onAddMemory,
  onDeleteMemory,
}: MemoryVaultProps) {
  const [filter, setFilter] = useState<"all" | MemoryCategory>("all");
  const [search, setSearch] = useState("");
  const [newFact, setNewFact] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryCategory | "auto">("auto");
  const [saving, setSaving] = useState(false);

  const categoryCounts = useMemo(() => {
    const counts: Record<MemoryCategory, number> = {
      family: 0,
      friends: 0,
      preference: 0,
      important_date: 0,
      task: 0,
      location: 0,
      personal: 0,
      other: 0,
    };
    for (const item of memories) {
      if (item.category in counts) {
        counts[item.category] += 1;
      } else {
        counts.other += 1;
      }
    }
    return counts;
  }, [memories]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return memories.filter((item) => {
      const matchesCat = filter === "all" || item.category === filter;
      const matchesQuery = !query || item.fact.toLowerCase().includes(query);
      return matchesCat && matchesQuery;
    });
  }, [memories, filter, search]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFact.trim() || saving) return;
    setSaving(true);
    try {
      await onAddMemory(newFact.trim(), newCategory);
      setNewFact("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-semibold text-white">
          Goutam's Memory Vault
        </h2>
        <p className="text-sm text-slate-400 max-w-2xl">
          P.I automatically sorts memories into Family, Friends, Preferences, Important Dates, Tasks, and Locations—and recognizes your people whenever they ask.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-4 sm:p-5 rounded-2xl bg-[#141A23] border border-white/8 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newFact}
            onChange={(e) => setNewFact(e.target.value)}
            placeholder="Save a memory (e.g. Amit mera school friend hai, ya Mummy ka birthday 15 Aug)"
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0D1117] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory | "auto")}
            aria-label="Memory category"
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0D1117] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="auto">Auto-Categorize (Smart)</option>
            <option value="family">Family</option>
            <option value="friends">Friends</option>
            <option value="preference">Preferences</option>
            <option value="important_date">Important Dates</option>
            <option value="task">Tasks</option>
            <option value="location">Locations</option>
            <option value="personal">Personal</option>
            <option value="other">Other</option>
          </select>
          <button
            type="submit"
            disabled={!newFact.trim() || saving}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-sm font-medium text-white flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Memory"}</span>
          </button>
        </div>
        {newCategory === "auto" && (
          <p className="text-xs text-slate-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Smart mode automatically detects Family, Friends, Preferences, Important Dates, Locations, or Tasks from your text.
            </span>
          </p>
        )}
      </form>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 p-2 bg-[#141A23] border border-white/8 rounded-2xl">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap flex items-center gap-2 cursor-pointer ${
              filter === "all"
                ? "bg-blue-600 text-white border-blue-400/60"
                : "bg-[#0D1117]/70 text-slate-300 border-white/8 hover:border-white/20 hover:text-white"
            }`}
          >
            <span>All</span>
            <span className="font-mono-tabular text-[11px] opacity-80">{memories.length}</span>
          </button>

          {FILTER_ORDER.map((cat) => {
            const meta = CATEGORY_META[cat];
            const count = categoryCounts[cat];
            const isActive = filter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap flex items-center gap-2 cursor-pointer ${
                  isActive
                    ? meta.activeNavClass
                    : `${meta.chipClass} opacity-85 hover:opacity-100`
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isActive ? "bg-white" : meta.navDotClass
                  }`}
                />
                <span>{meta.label}</span>
                <span className="font-mono-tabular text-[11px] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72 md:self-end">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memories, names, dates..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#141A23] border border-white/8 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <div className="rounded-2xl bg-[#141A23] border border-white/8 divide-y divide-white/6 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No matching memories in this category yet. Tell P "Remember that..." or add one above.
          </div>
        ) : (
          filtered.map((item) => {
            const meta = CATEGORY_META[item.category] ?? CATEGORY_META.other;
            return (
              <div
                key={item.id}
                className="relative flex items-center justify-between gap-4 pl-6 pr-5 py-4 hover:bg-white/[0.02] transition-colors"
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-3 bottom-3 w-1 rounded-r-full ${meta.accentBarClass}`}
                />
                <div className="min-w-0 space-y-1.5">
                  <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
                    {item.fact}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-medium ${meta.chipClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </span>
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono-tabular text-slate-400">
                      {new Date(item.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteMemory(item.id)}
                  aria-label="Forget memory"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-400 hover:bg-white/5 transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
