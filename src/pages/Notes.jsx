import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import CrossFilterBar from '../components/ui/CrossFilterBar';
import { useAuth } from '../context/AuthContext';
import { useCrossFilter } from '../context/CrossFilterContext';
import { useLanguage } from '../context/LanguageContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const NOTES_STORAGE_KEY = 'atech_workspace_notes';
const NOTE_CATEGORIES = ['General', 'Financial', 'Budget', 'Inventory'];
const CATEGORY_BAR_COLORS = {
  General: '#2563A6',
  Financial: '#559C61',
  Budget: '#669BBC',
  Inventory: '#D97706',
};

function extractNoteDay(note) {
  const raw = note?.updated_at || note?.created_at;
  if (!raw) return '';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const EMPTY_FORM = {
  title: '',
  category: 'General',
  content: '',
  pinned: false,
};

function readLocalNotes() {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTES_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeLocalNotes(rows) {
  try {
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // Ignore storage errors
  }
}

function isMissingNotesTableError(err) {
  const msg = err?.message || '';
  return (
    err?.code === 'PGRST205' ||
    err?.code === '42P01' ||
    msg.includes("Could not find the table 'public.notes'")
  );
}

export default function Notes() {
  const { user, isDemoMode } = useAuth();
  const { t } = useLanguage();
  const {
    activeEntries: crossFilterEntries,
    hasActiveFilters: hasCrossFilters,
    getValue: getCrossValue,
    toggle: toggleCrossFilter,
    clear: clearCrossFilter,
    clearAll: clearAllCrossFilters,
  } = useCrossFilter('notes');

  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [usingSupabase, setUsingSupabase] = useState(false);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [pinnedOnly, setPinnedOnly] = useState(false);

  const selectedCrossCategory = getCrossValue('category');
  const selectedCrossDay = getCrossValue('day');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  const fetchNotes = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (!isSupabaseConfigured || !supabase || isDemoMode) {
      setNotes(readLocalNotes());
      setUsingSupabase(false);
      setLoading(false);
      return;
    }

    try {
      const { data, error: queryError } = await supabase
        .from('notes')
        .select('*')
        .order('pinned', { ascending: false })
        .order('updated_at', { ascending: false });

      if (queryError) throw queryError;

      setNotes(data || []);
      setUsingSupabase(true);
    } catch (err) {
      if (isMissingNotesTableError(err)) {
        setNotes(readLocalNotes());
        setUsingSupabase(false);
      } else {
        setError(err?.message || 'Unable to load notes.');
        setNotes(readLocalNotes());
        setUsingSupabase(false);
      }
    } finally {
      setLoading(false);
    }
  }, [isDemoMode]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  // Notes filtered by top-level slicers + selectedCrossDay (before category cross-filter)
  // so the Category Breakdown visual preserves all 4 categories with Power BI dimming.
  const baseNotesForCategoryBreakdown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((note) => {
      if (pinnedOnly && !note.pinned) return false;
      if (categoryFilter !== 'All' && (note.category || 'General') !== categoryFilter) {
        return false;
      }
      if (selectedCrossDay && extractNoteDay(note) !== selectedCrossDay) {
        return false;
      }
      if (!q) return true;
      return (
        (note.title || '').toLowerCase().includes(q) ||
        (note.content || '').toLowerCase().includes(q)
      );
    });
  }, [notes, search, categoryFilter, pinnedOnly, selectedCrossDay]);

  const categoryBreakdown = useMemo(() => {
    const counts = Object.fromEntries(NOTE_CATEGORIES.map((c) => [c, 0]));
    for (const note of baseNotesForCategoryBreakdown) {
      const cat = NOTE_CATEGORIES.includes(note.category) ? note.category : 'General';
      counts[cat] += 1;
    }
    const total = baseNotesForCategoryBreakdown.length;
    return NOTE_CATEGORIES.map((cat) => ({
      category: cat,
      count: counts[cat],
      pct: total > 0 ? (counts[cat] / total) * 100 : 0,
    }));
  }, [baseNotesForCategoryBreakdown]);

  const filteredNotes = useMemo(() => {
    return [...baseNotesForCategoryBreakdown]
      .filter((note) => {
        if (
          selectedCrossCategory &&
          (note.category || 'General') !== selectedCrossCategory
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return (
          new Date(b.updated_at || b.created_at || 0) -
          new Date(a.updated_at || a.created_at || 0)
        );
      });
  }, [baseNotesForCategoryBreakdown, selectedCrossCategory]);

  const handleSelectCategory = (cat, source = 'categoryBar') => {
    const value = cat || 'General';
    toggleCrossFilter('category', value, {
      label: t(`notes.cat${value}`, undefined, value),
      dimensionLabel: t('crossFilter.dimCategory'),
      source,
    });
  };

  const handleSelectDay = (dayIso, displayLabel) => {
    if (!dayIso) return;
    toggleCrossFilter('day', dayIso, {
      label: displayLabel || dayIso,
      dimensionLabel: t('crossFilter.dimDay'),
      source: 'notesList',
    });
  };

  const openCreateModal = () => {
    setEditingNote(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (note) => {
    setEditingNote(note);
    setForm({
      title: note.title || '',
      category: note.category || 'General',
      content: note.content || '',
      pinned: Boolean(note.pinned),
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const title = form.title.trim();
    const content = form.content.trim();
    if (!title && !content) {
      setFormError(t('notes.titleRequired'));
      return;
    }

    setSaving(true);
    setFormError('');
    const now = new Date().toISOString();
    const payload = {
      title: title || content.slice(0, 40),
      category: form.category || 'General',
      content,
      pinned: Boolean(form.pinned),
      updated_at: now,
    };

    try {
      if (usingSupabase && supabase) {
        if (editingNote) {
          const { data, error: updateError } = await supabase
            .from('notes')
            .update(payload)
            .eq('id', editingNote.id)
            .select()
            .single();
          if (updateError) throw updateError;
          setNotes((prev) => prev.map((n) => (n.id === editingNote.id ? data : n)));
        } else {
          const { data, error: insertError } = await supabase
            .from('notes')
            .insert({ ...payload, created_by: user?.id ?? null })
            .select()
            .single();
          if (insertError) throw insertError;
          setNotes((prev) => [data, ...prev]);
        }
      } else {
        const next = editingNote
          ? notes.map((n) => (n.id === editingNote.id ? { ...n, ...payload } : n))
          : [{ id: crypto.randomUUID(), created_at: now, ...payload }, ...notes];
        writeLocalNotes(next);
        setNotes(next);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err?.message || 'Unable to save note.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (note) => {
    const nextPinned = !note.pinned;
    const now = new Date().toISOString();

    if (usingSupabase && supabase) {
      const { data, error: updateError } = await supabase
        .from('notes')
        .update({ pinned: nextPinned, updated_at: now })
        .eq('id', note.id)
        .select()
        .single();
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setNotes((prev) => prev.map((n) => (n.id === note.id ? data : n)));
    } else {
      const next = notes.map((n) =>
        n.id === note.id ? { ...n, pinned: nextPinned, updated_at: now } : n
      );
      writeLocalNotes(next);
      setNotes(next);
    }
  };

  const handleDelete = async (note) => {
    if (!window.confirm(t('notes.deleteConfirm', { title: note.title }))) return;

    if (usingSupabase && supabase) {
      const { error: deleteError } = await supabase
        .from('notes')
        .delete()
        .eq('id', note.id);
      if (deleteError) {
        setError(deleteError.message);
        return;
      }
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
    } else {
      const next = notes.filter((n) => n.id !== note.id);
      writeLocalNotes(next);
      setNotes(next);
    }
  };

  const hasFilters =
    search.trim() !== '' ||
    categoryFilter !== 'All' ||
    pinnedOnly ||
    hasCrossFilters;

  const clearAllFilters = () => {
    setSearch('');
    setCategoryFilter('All');
    setPinnedOnly(false);
    clearAllCrossFilters();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {t('notes.title')}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{t('notes.subtitle')}</span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                usingSupabase
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300'
              }`}
            >
              {usingSupabase ? t('notes.liveBadge') : t('notes.localBadge')}
            </span>
            {hasCrossFilters && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                {t('crossFilter.filteredBadge')}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={fetchNotes}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('dashboard.refresh')}
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('notes.addNote')}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Filter Bar */}
      <section className="flex flex-wrap items-center gap-3 border-y border-slate-200 py-4 dark:border-slate-800">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <SlidersHorizontal className="h-4 w-4 text-indigo-500" />
          {t('builder.mainFilters')}
        </span>

        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('notes.searchPlaceholder')}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white ps-9 pe-3 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-800 dark:bg-slate-900"
        >
          <option value="All">{t('notes.allCategories')}</option>
          {NOTE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {t(`notes.cat${cat}`)}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setPinnedOnly((prev) => !prev)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
            pinnedOnly
              ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Pin className="h-3.5 w-3.5" />
          {t('notes.pinnedOnly')}
        </button>

        {hasFilters && (
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {t('builder.clearFilters')}
          </button>
        )}

        <span className="ms-auto text-xs text-slate-500 dark:text-slate-400">
          {t('notes.countLabel', { count: filteredNotes.length })}
        </span>
      </section>

      {/* Active Cross-Filter Chips */}
      <CrossFilterBar
        entries={crossFilterEntries}
        onRemove={clearCrossFilter}
        onClearAll={clearAllCrossFilters}
      />

      {/* Interactive Power BI-Style Category Breakdown Strip */}
      {!loading && notes.length > 0 && (
        <section
          aria-label={t('notes.fieldCategory')}
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          {categoryBreakdown.map((item) => {
            const isSelected = selectedCrossCategory === item.category;
            const isDimmed = Boolean(selectedCrossCategory && !isSelected);
            const barColor = CATEGORY_BAR_COLORS[item.category] || '#2563A6';
            return (
              <button
                key={item.category}
                type="button"
                onClick={() => handleSelectCategory(item.category, 'categoryBar')}
                aria-pressed={isSelected}
                className={`cursor-pointer rounded-xl border p-3.5 text-start transition-all ${
                  isSelected
                    ? 'border-indigo-400 bg-indigo-50/70 ring-1 ring-indigo-300/80 dark:border-indigo-500/60 dark:bg-indigo-950/40 dark:ring-indigo-500/40'
                    : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/30 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-950/20'
                } ${isDimmed ? 'opacity-35 hover:opacity-80' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: barColor }}
                    />
                    {t(`notes.cat${item.category}`, undefined, item.category)}
                  </span>
                  <span
                    className="tabular-nums font-bold text-slate-900 dark:text-slate-50"
                    dir="ltr"
                  >
                    {item.count}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(0, item.pct))}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Notes Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : filteredNotes.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white px-5 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto max-w-md space-y-2">
            <FileText className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {t('notes.emptyTitle')}
            </p>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t('notes.emptyDesc')}
            </p>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredNotes.map((note) => {
            const noteCat = note.category || 'General';
            const noteDay = extractNoteDay(note);
            const noteDateDisplay = new Date(
              note.updated_at || note.created_at || Date.now()
            ).toLocaleDateString();
            const isCatActive = selectedCrossCategory === noteCat;
            const isDayActive = Boolean(selectedCrossDay && selectedCrossDay === noteDay);
            return (
              <article
                key={note.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectCategory(noteCat, 'notesList')}
                      aria-pressed={isCatActive}
                      className={`inline-flex cursor-pointer items-center rounded-full px-2 py-0.5 text-[11px] font-medium transition-all ${
                        isCatActive
                          ? 'bg-indigo-600 text-white ring-2 ring-indigo-300 dark:bg-indigo-500 dark:ring-indigo-400/50'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20'
                      }`}
                    >
                      {t(`notes.cat${noteCat}`, undefined, noteCat)}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleTogglePin(note)}
                        title={note.pinned ? t('notes.unpin') : t('notes.pin')}
                        aria-label={note.pinned ? t('notes.unpin') : t('notes.pin')}
                        className={`rounded-md p-1.5 transition-colors ${
                          note.pinned
                            ? 'text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-slate-800'
                            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800'
                        }`}
                      >
                        {note.pinned ? (
                          <PinOff className="h-3.5 w-3.5" />
                        ) : (
                          <Pin className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(note)}
                        title={t('notes.edit')}
                        aria-label={t('notes.edit')}
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(note)}
                        title={t('notes.delete')}
                        aria-label={t('notes.delete')}
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-50">
                    {note.title}
                  </h3>
                  {note.content && (
                    <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {note.content}
                    </p>
                  )}
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
                  <button
                    type="button"
                    onClick={() => handleSelectDay(noteDay, noteDateDisplay)}
                    className={`cursor-pointer rounded px-1.5 py-0.5 transition-colors ${
                      isDayActive
                        ? 'bg-indigo-100 font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                        : 'hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {noteDateDisplay}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Add / Edit Note Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="presentation">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => !saving && setModalOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {t(editingNote ? 'notes.editNote' : 'notes.addNote')}
              </h3>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('notes.fieldTitle')}
                </label>
                <input
                  type="text"
                  autoFocus
                  maxLength={120}
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder={t('notes.fieldTitlePlaceholder')}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('notes.fieldCategory')}
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {NOTE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t(`notes.cat${cat}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('notes.fieldContent')}
                </label>
                <textarea
                  rows={4}
                  value={form.content}
                  onChange={(e) => setForm((prev) => ({ ...prev, content: e.target.value }))}
                  placeholder={t('notes.fieldContentPlaceholder')}
                  className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={form.pinned}
                  onChange={(e) => setForm((prev) => ({ ...prev, pinned: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                {t('notes.pinLabel')}
              </label>

              {formError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  {t('form.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving ? t('common.loading') : t(editingNote ? 'notes.updateNote' : 'notes.saveNote')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
