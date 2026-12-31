"use client";

import { useId, useRef, useState } from "react";
import { Check, History, MapPin, Search, X } from "lucide-react";
import type { Location } from "@/types";

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "dj");
}

function label(location: Location) {
  return [location.plantName, location.name].filter(Boolean).join(" • ");
}

export default function LocationPicker({
  options,
  value,
  onChange,
  optional = false,
  secondary = false,
  recent,
}: {
  options: Location[];
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  secondary?: boolean;
  recent?: string | null;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const selected = options.find((l) => l.id === value);
  const terms = normalize(query.trim()).split(/\s+/);
  const matches = options
    .filter((l) => {
      const text = normalize(label(l));
      return terms.every((term) => text.includes(term));
    })
    .sort((a, b) => Number(b.id === recent) - Number(a.id === recent));
  const active = matches[index];
  function close() {
    setOpen(false);
    setIndex(0);
    setQuery("");
  }
  function select(location: Location) {
    onChange(location.id);
    close();
    input.current?.blur();
  }
  return (
    <div
      className="location-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <label id={id + "-label"} htmlFor={id}>
        {secondary ? "Secondary location" : "Primary location"}
        {optional && <small>(optional)</small>}
      </label>
      <div className="location-input">
        {open ? <Search size={17} /> : <MapPin size={17} />}
        <input
          ref={input}
          id={id}
          role="combobox"
          type="text"
          autoComplete="off"
          required={!optional && !selected}
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={open ? id + "-list" : undefined}
          aria-activedescendant={open && active ? id + "-" + index : undefined}
          value={open ? query : selected ? label(selected) : ""}
          placeholder={
            open
              ? "Search locations"
              : secondary
                ? "No secondary location"
                : "Select location"
          }
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
            setOpen(true);
            document.getElementById(id + "-list")?.scrollTo(0, 0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape" && open) {
              e.stopPropagation();
              e.preventDefault();
              close();
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const next = open
                ? Math.max(
                    0,
                    Math.min(
                      matches.length - 1,
                      index + (e.key === "ArrowDown" ? 1 : -1),
                    ),
                  )
                : 0;
              setOpen(true);
              setIndex(next);
              document
                .getElementById(id + "-" + next)
                ?.scrollIntoView({ block: "nearest" });
            } else if (e.key === "Enter" && open) {
              e.preventDefault();
              if (active) select(active);
            }
          }}
        />
        {(selected || query) && (
          <button
            type="button"
            aria-label="Clear location"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange("");
              setIndex(0);
              setQuery("");
              input.current?.focus();
              setOpen(true);
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {open && (
        <div
          className="location-list"
          id={id + "-list"}
          role="listbox"
          aria-labelledby={id + "-label"}
        >
          {matches.map((l, i) => (
            <button
              key={l.id}
              type="button"
              tabIndex={-1}
              role="option"
              aria-selected={l.id === value}
              id={id + "-" + i}
              className={i === index ? "highlight" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(l)}
            >
              <span data-no-translate>{label(l)}</span>
              {l.id === recent && (
                <small>
                  <History size={13} />
                  Last used
                </small>
              )}
              {l.id === value && <Check size={16} />}
            </button>
          ))}
          {!matches.length && <p role="status">No matching locations</p>}
        </div>
      )}
    </div>
  );
}
