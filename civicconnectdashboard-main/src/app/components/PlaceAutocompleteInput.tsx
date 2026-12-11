import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin } from 'lucide-react';
import { searchRealPlaces, type PlaceSuggestion } from '../../lib/travel';

interface PlaceAutocompleteInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onSelectPlace?: (place: PlaceSuggestion) => void;
  onEnter?: () => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  required?: boolean;
  minLength?: number;
}

/** Controlled text input that displays matching live location suggestions as the user types. */
export function PlaceAutocompleteInput({
  id,
  value,
  onChange,
  onSelectPlace,
  onEnter,
  placeholder,
  disabled,
  className = '',
  required,
  minLength,
}: PlaceAutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const seqRef = useRef(0);
  const skipNextFetchRef = useRef(false);

  useEffect(() => {
    if (disabled) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const q = value.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const reqId = ++seqRef.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const hits = await searchRealPlaces(q, 6);
        if (seqRef.current === reqId) {
          setSuggestions(hits);
        }
      } finally {
        if (seqRef.current === reqId) {
          setSearching(false);
        }
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [value, disabled]);

  const handleSelect = (item: PlaceSuggestion) => {
    skipNextFetchRef.current = true;
    setOpen(false);
    setSuggestions([]);
    onChange(item.fullLabel);
    onSelectPlace?.(item);
  };

  const showDropdown = open && !disabled && value.trim().length >= 2 && (searching || suggestions.length > 0);

  return (
    <div className="relative w-full">
      <input
        id={id}
        type="text"
        value={value}
        required={required}
        minLength={minLength}
        disabled={disabled}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setOpen(true);
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
          } else if (e.key === 'Enter' && onEnter) {
            setOpen(false);
            onEnter();
          }
        }}
      />

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1 z-[1000] bg-white border border-zinc-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-zinc-100">
          {searching && suggestions.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-zinc-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
              Searching locations...
            </div>
          ) : (
            suggestions.map((item, idx) => (
              <button
                key={`${item.name}-${item.lat}-${item.lng}-${idx}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(item);
                }}
                onClick={() => handleSelect(item)}
                className="w-full text-left px-3 py-2.5 hover:bg-blue-50 active:bg-blue-100 transition-colors flex items-start gap-2"
              >
                <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-black truncate">{item.name}</div>
                  {item.subtitle && (
                    <div className="text-[10px] text-zinc-500 truncate">{item.subtitle}</div>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
