import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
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

/**
 * HTML tasarımı gibi: input + datalist.
 * Yazarken kaydetmez; tam seçim / blur'da yalnız tekil eşleşmeyi kabul eder.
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
  const [query, setQuery] = useState(displayValue);
  const displayRef = useRef(displayValue);
  const optionsRef = useRef(options);
  const extraRef = useRef(extraOptions);
  const allOptions = [...extraOptions, ...options];

  useEffect(() => {
    displayRef.current = displayValue;
    setQuery(displayValue);
  }, [value, displayValue]);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    extraRef.current = extraOptions;
  }, [extraOptions]);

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

    const t = text.toLocaleUpperCase('tr-TR');
    const extraHit = currentExtra.find((opt) => {
      if (opt.code === 'fatura' && t.startsWith('FATURA')) return true;
      return [opt.label, opt.code, ...(opt.terms ?? [])]
        .map((item) => String(item ?? '').trim().toLocaleUpperCase('tr-TR'))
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

  return (
    <>
      <input
        disabled={disabled}
        list={listId}
        className={className}
        style={style}
        value={query}
        placeholder={placeholder}
        title={title}
        autoComplete="off"
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          // Datalist'ten tam satır seçildiyse hemen kaydet
          const exact = [...extraRef.current, ...optionsRef.current].some((opt) => opt.label === next);
          if (exact) tryCommit(next);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            tryCommit(query);
            onBlurExtra?.();
          }
        }}
        onBlur={() => {
          tryCommit(query);
          onBlurExtra?.();
        }}
      />
      <datalist id={listId}>
        {allOptions.map((opt) => (
          <option key={`${opt.code}-${opt.label}`} value={opt.label} />
        ))}
      </datalist>
    </>
  );
}
