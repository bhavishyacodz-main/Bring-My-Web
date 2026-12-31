"use client";
import { useState } from "react";
import Image from "next/image";
import type { JsonValue, SiteDocument } from "../template-types";
import {
  birthdayLimit,
  birthdayThemes,
  birthdayThemeLabels,
  readBirthday,
  type Memory,
  type Note,
} from "./birthday-model";

type Props = {
  tab: string;
  doc: SiteDocument;
  edit: (key: string, value: JsonValue) => void;
  assets: Record<string, string>;
  busy: boolean;
  upload: (file: File, done: (id: string) => void) => Promise<void>;
};
export function BirthdayFields({
  doc,
  edit,
  assets,
  busy,
  upload,
  tab,
}: Props) {
  const b = readBirthday(doc);
  const [uploading, setUploading] = useState(false);
  const disabled = busy || uploading;
  const input = (
    label: string,
    key: string,
    value: string,
    maxLength: number,
    rows = 0,
  ) => (
    <label>
      {label}
      {rows ? (
        <textarea
          rows={rows}
          maxLength={maxLength}
          value={value}
          onChange={(e) => edit(key, e.target.value)}
        />
      ) : (
        <input
          maxLength={maxLength}
          value={value}
          onChange={(e) => edit(key, e.target.value)}
        />
      )}
    </label>
  );
  const memories = (next: Memory[]) => edit("birthdayMemories", next);
  const notes = (next: Note[]) => edit("birthdayNotes", next);
  const updateMemory = (id: string, patch: Partial<Memory>) =>
    memories(b.memories.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const updateNote = (id: string, patch: Partial<Note>) =>
    notes(b.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  function move<T>(
    list: T[],
    index: number,
    direction: number,
    change: (list: T[]) => void,
  ) {
    const next = [...list],
      target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    change(next);
  }
  async function photo(file: File | undefined, done: (id: string) => void) {
    if (!file) return;
    setUploading(true);
    try {
      await upload(file, done);
    } finally {
      setUploading(false);
    }
  }
  return (
    <div className="bday-editor">
      {tab === "Details" && (
        <>
          {input("Recipient name", "birthdayRecipient", b.recipient, 100)}
          {input("Birthday headline", "heading", b.heading, 120)}
          {input("From / signature", "subtitle", b.sender, 180)}
          {input(
            "Age or milestone (optional)",
            "birthdayMilestone",
            b.milestone,
            100,
          )}
          {input(
            "Short greeting (optional)",
            "birthdaySubtitle",
            b.subtitle,
            180,
            2,
          )}
          {input("Personal letter", "body", b.letter, 1600, 6)}
          {input("Wish revealed after the candles", "extra", b.wish, 1600, 2)}
          {input(
            "Favorite memory (optional)",
            "details",
            b.legacyMemory,
            1600,
            2,
          )}
        </>
      )}
      {tab === "Design" && (
        <>
          <p>Choose a theme</p>
          <div className="bday-palette">
            {birthdayThemes.map((t, i) => (
              <button
                type="button"
                key={t}
                aria-pressed={b.theme === t}
                onClick={() => edit("birthdayTheme", t)}
              >
                {birthdayThemeLabels[i]}
              </button>
            ))}
          </div>
          <label className="bday-toggle">
            <input
              type="checkbox"
              checked={b.intro}
              onChange={(e) => edit("birthdayIntro", e.target.checked)}
            />{" "}
            Animated gift introduction
          </label>
          <label className="bday-toggle">
            <input
              type="checkbox"
              checked={b.cake}
              onChange={(e) => edit("birthdayCake", e.target.checked)}
            />{" "}
            Interactive cake
          </label>
          <label className="bday-toggle">
            <input
              type="checkbox"
              checked={b.music}
              onChange={(e) => edit("birthdayMusic", e.target.checked)}
            />{" "}
            Optional music button
          </label>
          <p>Visitors choose whether to play music. No autoplay.</p>
        </>
      )}
      {tab === "Photos" && (
        <>
          <p>
            Upload real photos from your device. Images are saved privately with
            this site until you publish.
          </p>
          <label>
            Cover photo (optional)
            <input
              disabled={disabled}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                void photo(f, (id) => edit("heroImageAssetId", id));
              }}
            />
          </label>
          {b.cover && (
            <button
              type="button"
              className="bday-mini"
              disabled={disabled}
              onClick={() => edit("heroImageAssetId", "")}
            >
              Remove cover
            </button>
          )}
          {b.memories.map((m, i) => (
            <fieldset key={m.id} disabled={uploading}>
              <legend>Memory {i + 1}</legend>
              {assets[m.assetId] && (
                <Image
                  src={assets[m.assetId]}
                  width={280}
                  height={160}
                  unoptimized
                  alt={m.caption || "Memory"}
                />
              )}
              <label>
                Caption
                <input
                  value={m.caption}
                  maxLength={180}
                  onChange={(e) =>
                    updateMemory(m.id, { caption: e.target.value })
                  }
                />
              </label>
              <label>
                Upload photo
                <input
                  disabled={disabled}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    void photo(f, (id) => updateMemory(m.id, { assetId: id }));
                  }}
                />
              </label>
              <div className="bday-actions">
                <button
                  className="bday-mini"
                  type="button"
                  disabled={i === 0}
                  onClick={() => move(b.memories, i, -1, memories)}
                >
                  ↑ Move
                </button>
                <button
                  className="bday-mini"
                  type="button"
                  disabled={i === b.memories.length - 1}
                  onClick={() => move(b.memories, i, 1, memories)}
                >
                  ↓ Move
                </button>
                <button
                  className="bday-mini"
                  type="button"
                  onClick={() =>
                    memories(b.memories.filter((x) => x.id !== m.id))
                  }
                >
                  Remove
                </button>
              </div>
            </fieldset>
          ))}
          <button
            className="bday-mini"
            type="button"
            disabled={disabled || b.memories.length >= birthdayLimit}
            onClick={() =>
              memories([
                ...b.memories,
                { id: crypto.randomUUID(), caption: "", assetId: "" },
              ])
            }
          >
            + Add memory ({b.memories.length}/{birthdayLimit})
          </button>
          {uploading && <p role="status">Uploading photo…</p>}
        </>
      )}
      {tab === "Notes" && (
        <>
          <p>
            Add messages visitors reveal by tapping. Anyone with the published
            link can read them.
          </p>
          {b.notes.map((n, i) => (
            <fieldset key={n.id}>
              <legend>Note {i + 1}</legend>
              <label>
                Front of card
                <input
                  maxLength={100}
                  value={n.front}
                  onChange={(e) => updateNote(n.id, { front: e.target.value })}
                />
              </label>
              <label>
                Hidden message
                <textarea
                  rows={3}
                  maxLength={500}
                  value={n.back}
                  onChange={(e) => updateNote(n.id, { back: e.target.value })}
                />
              </label>
              <div className="bday-actions">
                <button
                  type="button"
                  className="bday-mini"
                  disabled={i === 0}
                  onClick={() => move(b.notes, i, -1, notes)}
                >
                  ↑ Move
                </button>
                <button
                  type="button"
                  className="bday-mini"
                  disabled={i === b.notes.length - 1}
                  onClick={() => move(b.notes, i, 1, notes)}
                >
                  ↓ Move
                </button>
                <button
                  type="button"
                  className="bday-mini"
                  onClick={() => notes(b.notes.filter((x) => x.id !== n.id))}
                >
                  Remove
                </button>
              </div>
            </fieldset>
          ))}
          <button
            type="button"
            className="bday-mini"
            disabled={b.notes.length >= birthdayLimit}
            onClick={() =>
              notes([
                ...b.notes,
                { id: crypto.randomUUID(), front: "", back: "" },
              ])
            }
          >
            + Add note ({b.notes.length}/{birthdayLimit})
          </button>
        </>
      )}
    </div>
  );
}
