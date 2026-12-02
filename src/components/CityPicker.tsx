"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cityLabel } from "@/lib/text";
import type { City } from "@/lib/types";

interface Props {
  value: City | null;
  onChange: (city: City | null) => void;
  /** Text to search for initially, e.g. what OCR read ("Brussels, Belgium"). */
  initialQuery?: string;
  /** Pick the confident match for initialQuery automatically. */
  autoResolve?: boolean;
  /** Called with the city autoResolve picked, if any. */
  onAutoResolve?: (city: City) => void;
  placeholder?: string;
  className?: string;
  invalid?: boolean;
}

async function fetchCities(query: string, signal?: AbortSignal, resolve = false): Promise<City[]> {
  const response = await fetch(`/api/cities?q=${encodeURIComponent(query)}${resolve ? "&resolve=1" : ""}`, { signal });
  if (!response.ok) return [];
  return ((await response.json()) as { cities: City[] }).cities;
}

export function CityPicker({
  value,
  onChange,
  initialQuery = "",
  autoResolve,
  onAutoResolve,
  placeholder,
  className = "",
  invalid,
}: Props) {
  const [query, setQuery] = useState(value ? cityLabel(value) : initialQuery);
  const [results, setResults] = useState<City[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const resolved = useRef(false);

  // Resolve the OCR'd place name once, on mount.
  useEffect(() => {
    if (!autoResolve || value || !initialQuery || resolved.current) return;
    resolved.current = true;
    fetchCities(initialQuery, undefined, true).then((cities) => {
      if (cities[0]) {
        onChange(cities[0]);
        onAutoResolve?.(cities[0]);
        setQuery(cityLabel(cities[0]));
      }
    });
  }, [autoResolve, initialQuery, onChange, onAutoResolve, value]);

  useEffect(() => {
    if (!open || query.trim().length < 2 || (value && query === cityLabel(value))) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchCities(query, controller.signal)
        .then((cities) => {
          setResults(cities);
          setActive(0);
        })
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, value]);

  function choose(city: City) {
    onChange(city);
    setQuery(cityLabel(city));
    setOpen(false);
  }

  return (
    <div className={`relative ${className}`}>
      <input
        className={`field ${invalid ? "field-invalid" : ""}`}
        value={query}
        placeholder={placeholder ?? "Start typing a city"}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          if (value) onChange(null);
        }}
        onKeyDown={(event) => {
          if (!open || results.length === 0) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((i) => Math.min(results.length - 1, i + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((i) => Math.max(0, i - 1));
          } else if (event.key === "Enter") {
            event.preventDefault();
            choose(results[active]);
          }
        }}
      />
      {value && (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-lime" aria-hidden>
          ✓
        </span>
      )}
      {open && results.length > 0 && !value && (
        <ul id={listId} role="listbox" className="card absolute z-30 mt-2 max-h-64 w-full overflow-auto p-1.5">
          {results.map((city, i) => (
            <li
              key={city.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(city);
              }}
              className={`cursor-pointer rounded-lg px-3 py-2 text-sm ${i === active ? "bg-surface-2 text-lime" : "text-white/85"}`}
            >
              {city.name}
              <span className="text-muted">
                , {city.region ? `${city.region}, ` : ""}
                {city.countryName}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
