import { useState, type FormEvent } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import type { MemoryItem } from "../types/pee";

interface MemoryVaultProps {
  memories: MemoryItem[];
  onAddMemory: (fact: string, category: MemoryItem["category"]) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
}

const CATEGORIES: { value: "all" | MemoryItem["category"]; label: string }[] = [
  { value: "all", label: "All" },
  { value: "personal", label: "Personal" },
  { value: "location", label: "Locations" },
  { value: "task", label: "Tasks" },
  { value: "preference", label: "Preferences" },
  { value: "other", label: "Other" },
];

export function MemoryVault({
  memories,
  onAddMemory,
  onDeleteMemory,
}: MemoryVaultProps) {
  const [filter, setFilter] = useState<"all" | MemoryItem["category"]>("all");
  const [search, setSearch] = useState("");
  const [newFact, setNewFact] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryItem["category"]>("location");
  const [saving, setSaving] = useState(false);

  const filtered = memories.filter((item) => {
    const matchesCat = filter === "all" || item.category === filter;
    const matchesQuery =
      !search.trim() ||
      item.fact.toLowerCase().includes(search.trim().toLowerCase());
    return matchesCat && matchesQuery;
  });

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
          Everything you ask P.I ("P") to remember is saved here and recalled automatically when you ask later.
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
            placeholder="Save something for P to remember (e.g. Spare bike key is in top drawer)"
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0D1117] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryItem["category"])}
            aria-label="Memory category"
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0D1117] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="location">Location</option>
            <option value="task">Task</option>
            <option value="preference">Preference</option>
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
      </form>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#141A23] border border-white/8 rounded-xl overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.value}
              type="button"
              onClick={() => setFilter(cat.value)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === cat.value
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memories..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#141A23] border border-white/8 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <div className="rounded-2xl bg-[#141A23] border border-white/8 divide-y divide-white/6">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No matching memories yet. Tell P "Remember that..." or add one above.
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-4 px-5 py-4"
            >
              <div className="min-w-0">
                <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
                  {item.fact}
                </p>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                  <span className="capitalize">{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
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
          ))
        )}
      </div>
    </div>
  );
}
