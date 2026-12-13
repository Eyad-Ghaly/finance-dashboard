import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const CrossFilterContext = createContext({
  scopes: {},
  toggleFilter: () => {},
  setFilter: () => {},
  clearFilter: () => {},
  clearScope: () => {},
  clearAllScopes: () => {},
});

function valuesMatch(a, b) {
  if (a === b) return true;
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

export function CrossFilterProvider({ children }) {
  const [scopes, setScopes] = useState({});

  const toggleFilter = useCallback((scope, key, value, meta = {}) => {
    setScopes((prev) => {
      const currentScope = prev[scope] || {};
      const existing = currentScope[key];

      if (
        value === null ||
        value === undefined ||
        value === '' ||
        (existing && valuesMatch(existing.value, value))
      ) {
        if (!existing) return prev;
        const nextScope = { ...currentScope };
        delete nextScope[key];
        return { ...prev, [scope]: nextScope };
      }

      return {
        ...prev,
        [scope]: {
          ...currentScope,
          [key]: {
            key,
            value,
            label: meta.label ?? String(value),
            dimensionLabel: meta.dimensionLabel ?? key,
            source: meta.source ?? null,
          },
        },
      };
    });
  }, []);

  const setFilter = useCallback((scope, key, value, meta = {}) => {
    setScopes((prev) => {
      const currentScope = prev[scope] || {};
      if (value === null || value === undefined || value === '') {
        if (!currentScope[key]) return prev;
        const nextScope = { ...currentScope };
        delete nextScope[key];
        return { ...prev, [scope]: nextScope };
      }
      return {
        ...prev,
        [scope]: {
          ...currentScope,
          [key]: {
            key,
            value,
            label: meta.label ?? String(value),
            dimensionLabel: meta.dimensionLabel ?? key,
            source: meta.source ?? null,
          },
        },
      };
    });
  }, []);

  const clearFilter = useCallback((scope, key) => {
    setScopes((prev) => {
      const currentScope = prev[scope];
      if (!currentScope || !currentScope[key]) return prev;
      const nextScope = { ...currentScope };
      delete nextScope[key];
      return { ...prev, [scope]: nextScope };
    });
  }, []);

  const clearScope = useCallback((scope) => {
    setScopes((prev) => {
      if (!prev[scope] || Object.keys(prev[scope]).length === 0) return prev;
      const next = { ...prev };
      delete next[scope];
      return next;
    });
  }, []);

  const clearAllScopes = useCallback(() => {
    setScopes({});
  }, []);

  const contextValue = useMemo(
    () => ({
      scopes,
      toggleFilter,
      setFilter,
      clearFilter,
      clearScope,
      clearAllScopes,
    }),
    [scopes, toggleFilter, setFilter, clearFilter, clearScope, clearAllScopes]
  );

  return (
    <CrossFilterContext.Provider value={contextValue}>
      {children}
    </CrossFilterContext.Provider>
  );
}

export function useCrossFilter(scope = 'global') {
  const ctx = useContext(CrossFilterContext);
  const scopeFilters = ctx.scopes[scope] || {};

  const activeEntries = useMemo(
    () => Object.values(scopeFilters),
    [scopeFilters]
  );

  const getEntry = useCallback(
    (key) => scopeFilters[key] || null,
    [scopeFilters]
  );

  const getValue = useCallback(
    (key) => scopeFilters[key]?.value ?? null,
    [scopeFilters]
  );

  const isSelected = useCallback(
    (key, value) => {
      const active = scopeFilters[key];
      if (!active) return false;
      return valuesMatch(active.value, value);
    },
    [scopeFilters]
  );

  const toggle = useCallback(
    (key, value, meta) => ctx.toggleFilter(scope, key, value, meta),
    [ctx, scope]
  );

  const set = useCallback(
    (key, value, meta) => ctx.setFilter(scope, key, value, meta),
    [ctx, scope]
  );

  const clear = useCallback(
    (key) => ctx.clearFilter(scope, key),
    [ctx, scope]
  );

  const clearAll = useCallback(
    () => ctx.clearScope(scope),
    [ctx, scope]
  );

  return {
    filters: scopeFilters,
    activeEntries,
    hasActiveFilters: activeEntries.length > 0,
    getEntry,
    getValue,
    isSelected,
    toggle,
    set,
    clear,
    clearAll,
  };
}
