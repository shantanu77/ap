"use client";

import MathText from "@/components/genius/MathText";
import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import LessonRenderer from "@/components/genius/LessonRenderer";
import SavedLearningSummary from "@/components/genius/SavedLearningSummary";
import { GENIUS_QUESTION_MAX_LENGTH } from "@/lib/geniusLimits";
import type { GeniusContent, GeniusExplorationDTO, GeniusNode, GeniusSubject, StudyLevel } from "@/types/genius";

interface SavedExploration {
  id: string;
  displayTitle: string;
  defaultLevel: StudyLevel;
  content: GeniusContent;
  savedAt: string;
  subject: GeniusSubject;
}

type LessonRatingValue = { rating: number; feedback: string };

function LessonRating({ explorationId, nodeId, initial, onSaved }: {
  explorationId: string;
  nodeId: string;
  initial?: LessonRatingValue;
  onSaved: (nodeId: string, value: LessonRatingValue) => void;
}) {
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [feedback, setFeedback] = useState(initial?.feedback ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setRating(initial?.rating ?? 0);
    setFeedback(initial?.feedback ?? "");
  }, [initial?.rating, initial?.feedback]);

  const save = async () => {
    if (!rating || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/genius/explorations/${explorationId}/rating`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeId, rating, feedback }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save your rating.");
      onSaved(nodeId, data);
      setMessage("Thanks for helping us make lessons better! 🌟");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not save your rating.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4" aria-label="Rate this lesson card">
      <p className="text-sm font-black text-amber-950">How helpful was this lesson card?</p>
      <div className="mt-2 flex gap-1" role="group" aria-label="Choose a rating from one to five stars">
        {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" onClick={() => setRating(value)} aria-pressed={rating === value} aria-label={`${value} out of 5 stars`} className={`rounded-lg px-2 py-1 text-2xl ${value <= rating ? "text-amber-500" : "text-slate-300"}`}>★</button>)}
      </div>
      <label className="mt-2 block text-xs font-semibold text-amber-950">Anything we should explain better? (optional)
        <textarea value={feedback} maxLength={500} onChange={(event) => setFeedback(event.target.value)} rows={2} className="mt-1 block w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-slate-900" placeholder="A short note helps us improve." />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void save()} disabled={!rating || saving} className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-black text-amber-950 hover:bg-amber-400 disabled:opacity-50">{saving ? "Saving…" : initial ? "Update rating" : "Send rating"}</button>
        {message && <span className="text-xs font-semibold text-amber-950" role="status">{message}</span>}
      </div>
    </section>
  );
}

export default function GeniusExplorer({ id, saved = false }: { id: string; saved?: boolean }) {
  const [exploration, setExploration] = useState<GeniusExplorationDTO | SavedExploration | null>(null);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState("");
  const [error, setError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [question, setQuestion] = useState("");
  const [level, setLevel] = useState<StudyLevel>(6);
  const [ratings, setRatings] = useState<Record<string, LessonRatingValue>>({});
  const newestNodeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoading(true);
    fetch(saved ? `/api/genius/saved/${id}` : `/api/genius/explorations/${id}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load this topic.");
        setExploration(data);
        setLevel(data.defaultLevel);
        const ratingResponse = await fetch(`/api/genius/explorations/${id}/rating`);
        if (ratingResponse.ok) {
          const ratingData = await ratingResponse.json();
          setRatings(ratingData.ratings ?? {});
        }
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not load this topic."))
      .finally(() => setLoading(false));
  }, [id, saved]);

  const expand = async (node: GeniusNode, label: string, intent: string, askedQuestion?: string, targetLevel?: StudyLevel) => {
    if (saved || action) return;
    setAction(label);
    setError("");
    setSavedNotice("");
    try {
      const response = await fetch(`/api/genius/explorations/${id}/expand`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentNodeId: node.id,
          label,
          intent,
          level: targetLevel ?? level,
          question: askedQuestion,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not grow this idea.");
      setExploration(data);
      setQuestion("");
      window.setTimeout(() => newestNodeRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not grow this idea.");
    } finally {
      setAction("");
    }
  };

  const saveTopic = async () => {
    if (saved || action) return;
    setAction("save");
    setError("");
    try {
      const response = await fetch(`/api/genius/explorations/${id}/save`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save this topic.");
      setExploration(data);
      setSavedNotice("Saved! You can reopen every card and simulation without calling AI. 🔖");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this topic.");
    } finally {
      setAction("");
    }
  };

  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (!exploration) return;
    const node = exploration.content.nodes.at(-1);
    if (!node || question.trim().length < 3) return;
    expand(node, question.trim(), `Answer this question about ${exploration.displayTitle}`, question.trim());
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center">
        <div className="relative w-20 h-20">
          <span className="absolute inset-0 rounded-full border-4 border-violet-100" />
          <span className="absolute inset-0 rounded-full border-4 border-transparent border-t-violet-600 animate-spin" />
          <span className="absolute inset-0 grid place-items-center text-3xl">⚛️</span>
        </div>
        <p className="font-black text-slate-800 mt-5">{saved ? "Opening your saved discovery…" : "Gathering tiny ideas into a big explanation…"}</p>
        <p className="text-sm text-slate-400 mt-1">Drawing particle pictures 🎨</p>
      </div>
    );
  }

  if (error && !exploration) {
    return (
      <div className="rounded-3xl bg-white border border-rose-200 p-10 text-center">
        <p className="text-5xl">😕</p><p className="mt-4 text-slate-700">{error}</p>
        <Link href="/genius-corner" className="inline-block mt-4 rounded-xl bg-violet-600 text-white px-4 py-2 font-bold">Back to Genius Corner</Link>
      </div>
    );
  }

  if (!exploration) return null;
  const nodes = exploration.content.nodes;
  const savedContent = saved
    ? exploration.content
    : "savedSnapshot" in exploration
      ? exploration.savedSnapshot
      : null;
  const subjectEmoji = exploration.subject === "physics" ? "🚀" : exploration.subject === "biology" ? "🧬" : exploration.subject === "math" ? "➗" : "⚗️";

  return (
    <div className="pb-16">
      <header className="sticky top-14 z-30 -mx-3 mb-7 border-b border-slate-200 bg-slate-50/95 px-3 py-3 backdrop-blur sm:top-16 sm:-mx-4 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Link href={saved ? "/genius-corner/saved" : "/genius-corner"} className="text-xs font-bold text-violet-700 hover:underline">← {saved ? "Saved Topics" : "Genius Corner"}</Link>
            <h1 className="font-black text-slate-950 truncate max-w-xl"><MathText text={exploration.displayTitle} /></h1>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-2">
            {!saved && (
              <>
                <label className="rounded-xl bg-white border border-slate-200 px-2 py-1.5 text-xs text-slate-500">
                  Grade{" "}
                  <select value={level} onChange={(event) => setLevel(Number(event.target.value) as StudyLevel)} className="font-black text-slate-900 bg-transparent">
                    {[6, 7, 8].map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
                <button onClick={saveTopic} disabled={Boolean(action)} className="rounded-xl bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 text-white px-3 py-2 text-xs font-black">
                  {action === "save" ? "Saving…" : "🔖 Save for Future"}
                </button>
              </>
            )}
            {saved && <Link href={`/genius-corner/${id}`} className="rounded-xl bg-violet-600 text-white px-3 py-2 text-xs font-black hover:bg-violet-700">Continue exploring 🚀</Link>}
          </div>
        </div>
      </header>

      {savedContent && <SavedLearningSummary nodes={savedContent.nodes} />}

      <nav aria-label="Exploration trail" className="rounded-2xl bg-white border border-slate-100 p-3 mb-8 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-max">
          <span className="text-xs font-black text-slate-400 mr-1">TRAIL</span>
          {nodes.map((node, index) => (
            <div key={node.id} className="flex items-center gap-2">
              {index > 0 && <span className="text-violet-300">→</span>}
              <a href={`#node-${node.id}`} className="rounded-full bg-violet-50 text-violet-800 px-3 py-1.5 text-xs font-bold hover:bg-violet-100 max-w-52 truncate">
                {index === 0 ? `${subjectEmoji} Start` : <MathText text={node.promptLabel || node.title} />}
              </a>
            </div>
          ))}
        </div>
      </nav>

      {saved && (
        <div className="mb-7 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900">
          <strong>Saved snapshot 🔖</strong> — this exact lesson is loaded from storage with no AI call.
        </div>
      )}
      {savedNotice && <div className="mb-7 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900">{savedNotice}</div>}
      {error && <div className="mb-7 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-900">{error}</div>}
      {exploration.content.curriculumResearch && (
        <details className="mb-7 rounded-2xl bg-white border border-slate-200 p-4 text-sm text-slate-700">
          <summary className="cursor-pointer font-black text-slate-900">📚 Curriculum basis and research sources</summary>
          <p className="mt-3"><MathText text={exploration.content.curriculumResearch.summary} /></p>
          <p className="mt-2 text-xs text-slate-500"><MathText text={exploration.content.curriculumResearch.scopeNote} /></p>
          <ul className="mt-3 list-disc pl-5 space-y-1">
            {exploration.content.curriculumResearch.sources.map((source) => (
              <li key={`${source.url}-${source.title}`}><a className="font-bold text-violet-700 underline" href={source.url} target="_blank" rel="noreferrer"><MathText text={source.title} /></a> <span className="text-slate-500">— <MathText text={source.relevance} /></span></li>
            ))}
          </ul>
        </details>
      )}

      <div className="space-y-12">
        {nodes.map((node, nodeIndex) => (
          <div key={node.id} id={`node-${node.id}`} ref={nodeIndex === nodes.length - 1 ? newestNodeRef : undefined} className="scroll-mt-40">
            {nodeIndex > 0 && <div className="h-px bg-gradient-to-r from-transparent via-violet-200 to-transparent mb-10" />}
            <LessonRenderer
              node={node}
              exploringLabel={!saved && action.startsWith("Explore: ") ? action : ""}
              onExploreLabel={saved ? undefined : (label, detail) => {
                const question = `Explain ${label} in ${node.title} in more depth. Use this lesson detail as context: ${detail}. Build from the Grade 6-7 foundation, add a clear Grade 8 extension, explain why it matters, give one concrete example, and correct one common misconception.`;
                void expand(node, `Explore: ${label}`, question, question);
              }}
            />
            <LessonRating
              explorationId={id}
              nodeId={node.id}
              initial={ratings[node.id]}
              onSaved={(ratedNodeId, value) => setRatings((current) => ({ ...current, [ratedNodeId]: value }))}
            />

            {!saved && nodeIndex === nodes.length - 1 && (
              <section className="mt-6 rounded-3xl bg-violet-950 text-white p-5 sm:p-6">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-cyan-300">Choose your next path</p>
                <h3 className="text-xl font-black mt-1">What should we uncover next? 🧠</h3>
                <div className="grid sm:grid-cols-2 gap-3 mt-4">
                  {node.exploreChoices.map((item) => (
                    <button key={item.id} onClick={() => expand(node, item.label, item.intent, undefined, item.level)} disabled={Boolean(action)} className="rounded-2xl bg-white/10 border border-white/10 hover:bg-white/20 disabled:opacity-50 p-4 text-left transition">
                      <span className="text-2xl">{item.emoji}</span>
                      <span className="block text-sm font-black mt-2"><MathText text={item.label} /></span>
                      {action === item.label && <span className="block text-xs text-cyan-200 mt-1">Growing this idea… ⚛️</span>}
                    </button>
                  ))}
                </div>
                <form onSubmit={ask} className="mt-4 flex flex-col sm:flex-row sm:items-end gap-2">
                  <label htmlFor="genius-question" className="sr-only">Ask about this topic</label>
                  <div className="min-w-0 flex-1">
                    <textarea id="genius-question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="❓ Ask your own question about this…" maxLength={GENIUS_QUESTION_MAX_LENGTH} rows={3} className="block w-full resize-y rounded-xl bg-white text-slate-950 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-cyan-400" />
                    <p className="mt-1 px-1 text-right text-[11px] text-slate-400">{question.length.toLocaleString()} / {GENIUS_QUESTION_MAX_LENGTH.toLocaleString()}</p>
                  </div>
                  <button disabled={Boolean(action) || question.trim().length < 3} className="rounded-xl bg-cyan-400 text-slate-950 px-5 py-3 text-sm font-black disabled:bg-slate-500 disabled:text-slate-300">Ask it ✨</button>
                </form>
              </section>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
