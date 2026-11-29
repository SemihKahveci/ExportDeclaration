import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { searchCodeOption, type SearchableOption } from '../../pages/BeyannameYazim/searchCodeOption';

interface SearchableCodeFieldProps {
  /** Seçili kod (ör. 052, BI) */
  value: string;
  /** Input'ta görünen metin (ör. 052 · TÜRKİYE) */
  displayValue: string;
  options: SearchableOption[];
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
  title?: string;
  /** Boş yazınca kodu temizle */
  allowEmpty?: boolean;
  /** Ayarlar: "Faturadaki kap cinsi" gibi ekstra satırlar */
  extraOptions?: SearchableOption[];
  onSelect: (code: string) => void;
  onInvalid?: (raw: string) => void;
  onBlurExtra?: () => void;
}

type MenuPos = { top: number; left: number; width: number; maxHeight: number };

function upperTr(value: string): string {
  return value.trim().toLocaleUpperCase('tr-TR');
}

function optionMatches(opt: SearchableOption, query: string): boolean {
  if (!query) return true;
  const q = upperTr(query);
  return [opt.label, opt.code, ...(opt.terms ?? [])]
    .some((term) => upperTr(String(term ?? '')).includes(q));
}

/**
 * Arama kutusu + açılır liste (portal).
 * Parent overflow (kart / tablo) listeyi kesmesin diye body'ye taşınır.
 */
export default function SearchableCodeField({
  value,
  displayValue,
  options,
  disabled = false,
  placeholder,
  className,
  style,
  title,
  allowEmpty = false,
  extraOptions = [],
  onSelect,
  onInvalid,
  onBlurExtra,
}: SearchableCodeFieldProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState(displayValue);
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPos | null>(null);
  const displayRef = useRef(displayValue);
  const optionsRef = useRef(options);
  const extraRef = useRef(extraOptions);
  const skipBlurCommit = useRef(false);

  useEffect(() => {
    displayRef.current = displayValue;
    if (!open) setQuery(displayValue);
  }, [value, displayValue, open]);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    extraRef.current = extraOptions;
  }, [extraOptions]);

  const filterQuery = open && (query === displayValue || query === displayRef.current) ? '' : query;

  const filtered = useMemo(() => {
    const all = [...extraOptions, ...options];
    const matched = all.filter((opt) => optionMatches(opt, filterQuery));
    return matched.slice(0, 80);
  }, [extraOptions, options, filterQuery]);

  function updateMenuPos() {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 4;
    const spaceBelow = window.innerHeight - rect.bottom - gap;
    const spaceAbove = rect.top - gap;
    const preferred = 280;
    // Altta yer yoksa (kart/sayfa kenarı) listeyi yukarı aç.
    const openUp = spaceBelow < Math.min(preferred, 180) && spaceAbove > spaceBelow;
    const available = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(160, Math.min(preferred, available));
    const top = openUp
      ? Math.max(gap, rect.top - maxHeight - gap)
      : rect.bottom + gap;
    setMenuPos({
      top,
      left: Math.min(rect.left, Math.max(gap, window.innerWidth - Math.max(rect.width, 240) - gap)),
      width: Math.max(rect.width, 240),
      maxHeight,
    });
  }

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    updateMenuPos();
    const onReposition = () => updateMenuPos();
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, filtered.length]);

  function tryCommit(raw: string): boolean {
    const text = raw.trim();
    const currentOptions = optionsRef.current;
    const currentExtra = extraRef.current;
    const fallback = displayRef.current;

    if (!text) {
      if (allowEmpty) {
        onSelect('');
        setQuery('');
        return true;
      }
      setQuery(fallback);
      return false;
    }

    const t = upperTr(text);
    const extraHit = currentExtra.find((opt) => {
      if (opt.code === 'fatura' && t.startsWith('FATURA')) return true;
      return [opt.label, opt.code, ...(opt.terms ?? [])]
        .map((item) => upperTr(String(item ?? '')))
        .includes(t);
    });
    if (extraHit) {
      onSelect(extraHit.code);
      setQuery(extraHit.label);
      return true;
    }

    const code = searchCodeOption(text, currentOptions);
    if (code) {
      const hit = currentOptions.find((opt) => opt.code === code);
      onSelect(code);
      setQuery(hit?.label ?? code);
      return true;
    }

    setQuery(fallback);
    onInvalid?.(text);
    return false;
  }

  function pick(opt: SearchableOption) {
    skipBlurCommit.current = true;
    onSelect(opt.code);
    setQuery(opt.label);
    setOpen(false);
    onBlurExtra?.();
  }

  const menu = open && !disabled && filtered.length > 0 && menuPos
    ? createPortal(
      <ul
        ref={menuRef}
        id={listId}
        role="listbox"
        className="fixed z-[9999] overflow-auto rounded-md border border-line-strong bg-surface py-1 text-[12px] shadow-lg"
        style={{
          top: menuPos.top,
          left: menuPos.left,
          width: menuPos.width,
          maxHeight: menuPos.maxHeight,
        }}
      >
        {filtered.map((opt) => (
          <li key={`${opt.code}-${opt.label}`} role="option">
            <button
              type="button"
              className="block w-full truncate px-2.5 py-1.5 text-left font-mono hover:bg-accent-tint hover:text-accent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(opt)}
            >
              {opt.label}
            </button>
          </li>
        ))}
        {[...extraOptions, ...options].filter((opt) => optionMatches(opt, filterQuery)).length > filtered.length && (
          <li className="px-2.5 py-1 text-[11px] text-muted">
            Daha fazla sonuç için yazmaya devam edin…
          </li>
        )}
      </ul>,
      document.body
    )
    : null;

  return (
    <div ref={rootRef} className="relative" style={{ display: 'inline-block', maxWidth: '100%' }}>
      <input
        ref={inputRef}
        disabled={disabled}
        className={className}
        style={style}
        value={query}
        placeholder={placeholder}
        title={title}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        autoComplete="off"
        onFocus={() => {
          setOpen(true);
          setQuery('');
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setQuery(displayRef.current);
            setOpen(false);
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            tryCommit(query);
            setOpen(false);
            onBlurExtra?.();
          }
        }}
        onBlur={() => {
          window.setTimeout(() => {
            if (skipBlurCommit.current) {
              skipBlurCommit.current = false;
              setOpen(false);
              return;
            }
            const active = document.activeElement;
            if (rootRef.current?.contains(active) || menuRef.current?.contains(active)) return;
            tryCommit(query);
            setOpen(false);
            onBlurExtra?.();
          }, 0);
        }}
      />
      {menu}
    </div>
  );
}
