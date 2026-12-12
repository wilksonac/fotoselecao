import React, { useState, useMemo, useRef, useEffect } from 'react';

function normalizeSearch(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export default function SearchableClientSelect({
  clients = [],
  value = '',
  onChange,
  placeholder = 'Digite para procurar ou selecione o cliente...',
  required = false,
  compact = false,
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const sortedClients = useMemo(() => {
    return [...clients].sort((a, b) =>
      String(a?.nome || '').localeCompare(String(b?.nome || ''), 'pt-BR', { sensitivity: 'base' })
    );
  }, [clients]);

  const selectedClient = useMemo(
    () => sortedClients.find((c) => c.id === value) || null,
    [sortedClients, value]
  );

  const filteredClients = useMemo(() => {
    const q = normalizeSearch(query);
    if (!q) return sortedClients;
    return sortedClients.filter((c) => {
      const hay = normalizeSearch(`${c.nome || ''} ${c.email || ''} ${c.telefone || ''}`);
      return hay.includes(q);
    });
  }, [sortedClients, query]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelect = (client) => {
    onChange(client.id);
    setQuery('');
    setOpen(false);
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange('');
    setQuery('');
    setOpen(true);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const inputPadding = compact ? 'pl-8 pr-14 py-1.5 text-[11px]' : 'pl-9 pr-14 py-2 text-sm';

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {required && (
        <input
          type="text"
          tabIndex={-1}
          required
          value={value}
          onChange={() => {}}
          aria-hidden="true"
          className="sr-only"
          style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', height: 0, width: 0 }}
        />
      )}

      <div className="relative flex items-center">
        <span
          className={`pointer-events-none absolute left-2.5 text-stone-400 ${compact ? 'text-[11px]' : 'text-xs'}`}
        >
          🔍
        </span>
        <input
          ref={inputRef}
          type="text"
          value={open ? query : selectedClient ? `${selectedClient.nome}${selectedClient.email ? ` (${selectedClient.email})` : ''}` : query}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            } else if (e.key === 'Enter' && open && filteredClients.length > 0) {
              e.preventDefault();
              handleSelect(filteredClients[0]);
            }
          }}
          placeholder={selectedClient ? `${selectedClient.nome}${selectedClient.email ? ` (${selectedClient.email})` : ''}` : placeholder}
          className={`w-full ${inputPadding} border border-stone-200 rounded-lg focus:outline-none focus:border-stone-900 bg-white text-stone-900 placeholder:text-stone-400 transition-colors`}
          autoComplete="off"
        />

        <div className="absolute right-2 flex items-center gap-1">
          {(value || query) && (
            <button
              type="button"
              onClick={handleClear}
              title="Limpar seleção"
              className="w-5 h-5 flex items-center justify-center rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 text-[10px] cursor-pointer"
            >
              ✕
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen((prev) => {
                const next = !prev;
                if (next) {
                  setQuery('');
                  setTimeout(() => inputRef.current?.focus(), 0);
                }
                return next;
              });
            }}
            title="Abrir lista"
            className="w-5 h-5 flex items-center justify-center text-stone-400 hover:text-stone-700 text-[10px] cursor-pointer"
          >
            {open ? '▲' : '▼'}
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1 z-50 bg-white border border-stone-200 rounded-lg shadow-xl overflow-hidden">
          <div className="px-2.5 py-1 bg-stone-50 border-b border-stone-100 flex items-center justify-between text-[10px] text-stone-500">
            <span>Ordem alfabética (A–Z)</span>
            <span className="font-semibold text-stone-700">
              {filteredClients.length} {filteredClients.length === 1 ? 'cliente' : 'clientes'}
            </span>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-stone-100">
            {filteredClients.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-stone-400">
                Nenhum cliente encontrado para &ldquo;{query}&rdquo;
              </div>
            ) : (
              filteredClients.map((c) => {
                const isSelected = c.id === value;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(c);
                    }}
                    className={`w-full text-left px-3 py-2 transition-colors flex flex-col gap-0.5 cursor-pointer ${
                      isSelected ? 'bg-stone-900 text-white' : 'hover:bg-stone-100 text-stone-900'
                    }`}
                  >
                    <span className={`font-semibold truncate ${compact ? 'text-[11px]' : 'text-xs'}`}>
                      {c.nome}
                    </span>
                    {(c.email || c.telefone) && (
                      <span className={`text-[10px] truncate ${isSelected ? 'text-stone-300' : 'text-stone-500'}`}>
                        {[c.email, c.telefone].filter(Boolean).join(' • ')}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
