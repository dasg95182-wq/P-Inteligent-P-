import { useMemo, useState, type FormEvent } from "react";
import { BookOpen, MessageSquare, Plus, Search, Trash2, Trophy, Volume2 } from "lucide-react";
import {
  CRICKET_CATEGORY_META,
  CRICKET_RULES_DATA,
  type CricketRuleCategory,
} from "../data/cricketRules";
import type { CustomCricketRule } from "../types/pee";

interface CricketRulesHubProps {
  language: "hi" | "en" | "or";
  customRules: CustomCricketRule[];
  onAddCustomRule: (payload: { title: string; category: string; details: string }) => Promise<void>;
  onDeleteCustomRule: (id: string) => Promise<void>;
  onPlayVoice: (text: string) => void;
  onAskPi: (prompt: string) => void;
}

const CATEGORY_ORDER: CricketRuleCategory[] = [
  "basics",
  "dismissals",
  "extras",
  "overs_powerplay",
  "bowling_fielding",
  "drs_tiebreak",
  "equipment_spirit",
];

export function CricketRulesHub({
  language,
  customRules,
  onAddCustomRule,
  onDeleteCustomRule,
  onPlayVoice,
  onAskPi,
}: CricketRulesHubProps) {
  const [viewLang, setViewLang] = useState<"hi" | "en" | "or">(language);
  const [category, setCategory] = useState<"all" | CricketRuleCategory>("all");
  const [search, setSearch] = useState("");
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customCategory, setCustomCategory] = useState("Local / Tournament Rule");
  const [customDetails, setCustomDetails] = useState("");
  const [saving, setSaving] = useState(false);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CRICKET_RULES_DATA.filter((rule) => {
      if (category !== "all" && rule.category !== category) return false;
      if (!q) return true;
      const haystack = [
        rule.lawRef,
        rule.title.en,
        rule.title.hi,
        rule.title.or,
        rule.summary.en,
        rule.summary.hi,
        rule.summary.or,
        ...rule.keywords,
        ...rule.details.en,
        ...rule.details.hi,
        ...rule.details.or,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [category, search]);

  const filteredCustomRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customRules;
    return customRules.filter((r) =>
      `${r.title} ${r.category} ${r.details}`.toLowerCase().includes(q)
    );
  }, [customRules, search]);

  const handleSubmitCustom = async (e: FormEvent) => {
    e.preventDefault();
    const title = customTitle.trim();
    const details = customDetails.trim();
    if (!title || !details || saving) return;
    setSaving(true);
    try {
      await onAddCustomRule({
        title,
        category: customCategory.trim() || "Custom Rule",
        details,
      });
      setCustomTitle("");
      setCustomDetails("");
      setShowUploadForm(false);
    } finally {
      setSaving(false);
    }
  };

  const headingTitle =
    viewLang === "hi"
      ? "क्रिकेट के सभी नियम और कानून (ICC & MCC Guide)"
      : viewLang === "or"
      ? "କ୍ରିକେଟ୍‌ର ସମସ୍ତ ନିୟମ ଓ ଆଇନ (ICC & MCC Guide)"
      : "Complete Cricket Rules & Regulations (ICC & MCC)";

  const headingSubtitle =
    viewLang === "hi"
      ? "यहाँ क्रिकेट का हर बड़ा नियम, आउट होने के 10 तरीके, वाइड/नो-बॉल/फ्री-हिट, पावरप्ले, DRS, सुपर ओवर और DLS नियम अपलोड हैं — पढ़ने, सुनने या P.I से पूछने के लिए।"
      : viewLang === "or"
      ? "ଏଠାରେ କ୍ରିକେଟ୍‌ର ପ୍ରତ୍ୟେକ ନିୟମ, ଆଉଟ୍ ହେବାର ୧୦ଟି ଉପାୟ, ୱାଇଡ୍/ନୋ-ବଲ୍, ପାୱାରପ୍ଲେ, DRS ଓ DLS ନିୟମ ଅପଲୋଡ୍ ହୋଇଛି।"
      : "Every official ICC & MCC Law of Cricket uploaded for quick reference — search, listen with P.I's voice, ask follow-ups, or upload your own tournament rules.";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--hud-accent-text)]">
            <Trophy className="w-4 h-4" />
            <span>{CRICKET_RULES_DATA.length} Official Rulebooks + {customRules.length} Uploaded</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-white">
            {headingTitle}
          </h2>
          <p className="text-sm text-slate-400 max-w-3xl leading-relaxed">
            {headingSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl bg-[var(--hud-surface)] border border-white/10 p-1">
            {(
              [
                { id: "hi", label: "हिंदी" },
                { id: "or", label: "ଓଡ଼ିଆ" },
                { id: "en", label: "English" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewLang(opt.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  viewLang === opt.id
                    ? "bg-[var(--hud-accent)] text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowUploadForm((prev) => !prev)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[var(--hud-accent)] hover:brightness-110 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>
              {viewLang === "hi"
                ? "नया नियम अपलोड करें"
                : viewLang === "or"
                ? "ନୂଆ ନିୟମ ଯୋଡ଼ନ୍ତୁ"
                : "Upload Custom Rule"}
            </span>
          </button>
        </div>
      </div>

      {showUploadForm && (
        <form
          onSubmit={handleSubmitCustom}
          className="p-5 rounded-2xl bg-[var(--hud-surface)] border border-white/12 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              {viewLang === "hi"
                ? "अपना क्रिकेट या टूर्नामेंट नियम अपलोड करें"
                : viewLang === "or"
                ? "ନିଜର କ୍ରିକେଟ୍ ନିୟମ ଅପଲୋଡ୍ କରନ୍ତୁ"
                : "Upload Custom Cricket / Tournament Rule"}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={
                viewLang === "hi"
                  ? "नियम का नाम (जैसे: ओवरथ्रो / गली क्रिकेट वन-टिप आउट)"
                  : "Rule title (e.g. Local Powerplay or One-Bounce Catch)"
              }
              required
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--hud-bg)] border border-white/12 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent)]"
            />
            <input
              type="text"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              placeholder="Category (e.g. Tournament / Local Rule)"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--hud-bg)] border border-white/12 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent)]"
            />
          </div>

          <textarea
            value={customDetails}
            onChange={(e) => setCustomDetails(e.target.value)}
            rows={3}
            required
            placeholder={
              viewLang === "hi"
                ? "नियम की पूरी जानकारी लिखें ताकि P.I इसे हमेशा याद रखे..."
                : "Write full rule details so P.I remembers and answers with it..."
            }
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--hud-bg)] border border-white/12 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent)]"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowUploadForm(false)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-white/6 hover:bg-white/10 text-xs font-medium text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !customTitle.trim() || !customDetails.trim()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
            >
              {saving ? "Saving..." : "Save & Upload Rule"}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              viewLang === "hi"
                ? "कोई भी नियम खोजें (जैसे: LBW, No ball, Powerplay, Super Over, DLS, Timed Out)..."
                : viewLang === "or"
                ? "ଯେକୌଣସି ନିୟମ ଖୋଜନ୍ତୁ (ଯେପରି: LBW, No ball, Powerplay, Super Over)..."
                : "Search any cricket rule (e.g. LBW, Free Hit, Powerplay, DLS, Mankad, Bouncer)..."
            }
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[var(--hud-surface)] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent)]"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              category === "all"
                ? "bg-[var(--hud-accent)] text-white border-transparent"
                : "bg-[var(--hud-surface)] text-slate-300 border-white/10 hover:text-white"
            }`}
          >
            {viewLang === "hi"
              ? `सभी (${CRICKET_RULES_DATA.length})`
              : viewLang === "or"
              ? `ସମସ୍ତ (${CRICKET_RULES_DATA.length})`
              : `All Rules (${CRICKET_RULES_DATA.length})`}
          </button>

          {CATEGORY_ORDER.map((cat) => {
            const meta = CRICKET_CATEGORY_META[cat];
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--hud-accent)] text-white border-transparent"
                    : "bg-[var(--hud-surface)] text-slate-300 border-white/10 hover:text-white"
                }`}
              >
                {meta.label[viewLang]}
              </button>
            );
          })}
        </div>
      </div>

      {filteredCustomRules.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-emerald-300 flex items-center gap-2">
            <BookOpen className="w-4 h-4" />
            <span>Uploaded Custom Rules ({filteredCustomRules.length})</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredCustomRules.map((rule) => (
              <div
                key={rule.id}
                className="p-5 rounded-2xl bg-[var(--hud-surface)] border border-emerald-500/25 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {rule.category}
                    </span>
                    <h4 className="font-display text-base font-semibold text-white">
                      {rule.title}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteCustomRule(rule.id)}
                    aria-label="Delete custom rule"
                    className="min-w-[34px] min-h-[34px] rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                  {rule.details}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onPlayVoice(`${rule.title}. ${rule.details}`)}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-[var(--hud-accent-text)]" />
                    <span>Listen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAskPi(`Is cricket rule ke baare me aur batao: ${rule.title}`)}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Ask P.I</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredRules.map((rule) => {
          const catMeta = CRICKET_CATEGORY_META[rule.category];
          const title = rule.title[viewLang];
          const summary = rule.summary[viewLang];
          const points = rule.details[viewLang];
          return (
            <article
              key={rule.id}
              className="p-5 rounded-2xl bg-[var(--hud-surface)] border border-white/8 flex flex-col justify-between gap-4 transition-colors duration-500"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-md text-[11px] font-medium ${catMeta.badgeClass}`}
                  >
                    {catMeta.label[viewLang]}
                  </span>
                  <span className="text-xs font-mono-tabular text-slate-400">
                    {rule.lawRef}
                  </span>
                </div>

                <h3 className="font-display text-lg font-semibold text-white leading-snug">
                  {title}
                </h3>

                <p className="text-sm text-slate-200 leading-relaxed">
                  {summary}
                </p>

                <ul className="space-y-1.5 pt-1 border-t border-white/6">
                  {points.map((pt, idx) => (
                    <li
                      key={idx}
                      className="text-xs text-slate-300 leading-relaxed flex items-start gap-2"
                    >
                      <span className="text-[var(--hud-accent-text)] font-semibold mt-0.5">
                        •
                      </span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/6">
                <button
                  type="button"
                  onClick={() => onPlayVoice(`${title}. ${summary}`)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--hud-bg)] hover:brightness-125 border border-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[var(--hud-accent-text)]" />
                  <span>
                    {viewLang === "hi"
                      ? "सुनें"
                      : viewLang === "or"
                      ? "ଶୁଣନ୍ତୁ"
                      : "Listen"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onAskPi(
                      viewLang === "hi"
                        ? `क्रिकेट के इस नियम को उदाहरण के साथ आसान भाषा में समझाओ: ${rule.title.hi}`
                        : viewLang === "or"
                        ? `କ୍ରିକେଟ୍‌ର ଏହି ନିୟମକୁ ଉଦାହରଣ ସହିତ ବୁଝାଅ: ${rule.title.or}`
                        : `Explain this cricket rule simply with a real match example: ${rule.title.en}`
                    )
                  }
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--hud-bg)] hover:brightness-125 border border-white/10 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    {viewLang === "hi"
                      ? "P.I से विस्तार से पूछें"
                      : viewLang === "or"
                      ? "P.I କୁ ପଚାରନ୍ତୁ"
                      : "Ask P.I for Example"}
                  </span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {filteredRules.length === 0 && filteredCustomRules.length === 0 && (
        <div className="p-8 rounded-2xl bg-[var(--hud-surface)] border border-white/8 text-center text-sm text-slate-400">
          No matching cricket rule found. Clear search or ask P.I directly in the Assistant tab.
        </div>
      )}
    </div>
  );
}
