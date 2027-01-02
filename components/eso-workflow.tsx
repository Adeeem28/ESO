"use client";
import {
  type Draft,
  ownerKey,
  getDraft,
  saveDraft,
  submissionId,
  submitReport,
} from "@/lib/report-storage";
import { Save as DraftSave, Trash2 } from "lucide-react";
import { createPortal } from "react-dom";
import { confirmSave } from "./workspace-tools";
import {
  Leaf,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
  Columns2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import LocationPicker from "./location-picker";
import { LocalizedText } from "./i18n";
import LocalizedDate from "./localized-date";
import {
  Trash2 as ActionTrash2,
  X as ActionX,
  Save as ActionSave,
  CheckCheck as ActionCheckCheck,
  RefreshCw as ActionRefreshCw,
  ChevronDown as ActionChevronDown,
  UserPlus as ActionUserPlus,
} from "lucide-react";
import LoadingStatus from "@/components/loading-status";
import { useEffect, useRef, useState, FormEvent } from "react";
import {
  Ban,
  MessageSquarePlus,
  ThumbsUp,
  Camera,
  Upload,
  X,
  Pencil,
  ClipboardCheck,
  Hand,
  Play,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import type { ESOReport, Location, User } from "@/types";

function FittedDetailActions({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const fit = () => {
      const buttons = Array.from(
        root.querySelectorAll<HTMLButtonElement>(":scope>button"),
      );
      const base = window.innerWidth <= 800 ? 12 : 14;
      buttons.forEach((b) => (b.style.fontSize = `${base}px`));
      let size = base;
      buttons.forEach((b) => {
        const label = b.querySelector("span");
        if (!label || !b.clientWidth) return;
        const style = getComputedStyle(b),
          icon = b.querySelector("svg");
        const available =
          b.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight) -
          2;
        const needed =
          label.scrollWidth +
          (icon?.getBoundingClientRect().width || 0) +
          parseFloat(style.columnGap || "0");
        if (needed > available)
          size = Math.min(size, (base * available) / needed);
      });
      buttons.forEach((b) => (b.style.fontSize = `${size}px`));
    };
    const resize = new ResizeObserver(fit);
    resize.observe(root);
    const text = new MutationObserver(fit);
    text.observe(root, { childList: true, subtree: true, characterData: true });
    fit();
    window.addEventListener("resize", fit);
    return () => {
      resize.disconnect();
      text.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  return (
    <div ref={ref} className="workflow-actions fitted-detail-actions">
      {children}
    </div>
  );
}
async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, init);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Request failed");
  return d;
}
async function compressPhoto(file: File) {
  if (!file.type.startsWith("image/"))
    throw new Error("Please select a photo.");
  if (
    file.size <= 400_000 &&
    ["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Use JPG, PNG or WebP photos."));
      i.src = url;
    });
    for (const max of [1600, 1200, 900]) {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        c.toBlob(resolve, "image/jpeg", 0.72),
      );
      if (blob && blob.size <= 400_000)
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
          type: "image/jpeg",
        });
    }
    throw new Error(
      "Photo is too complex to compress. Choose a smaller image.",
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
function EvidenceViewer({
  photos,
  id,
  close,
}: {
  photos: Photo[];
  id: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(
    Math.max(
      0,
      photos.findIndex((p) => p.id === id),
    ),
  );
  const [zoom, setZoom] = useState(false);
  const [compare, setCompare] = useState(false);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const current = photos[index] ?? photos[0];
  const before = photos.find((p) => p.type === "report"),
    after = photos.find((p) => p.type === "completion");
  const visible =
    compare && before && after
      ? [
          current.type === "report" ? current : before,
          current.type === "completion" ? current : after,
        ]
      : [current];
  function move(delta: number) {
    setIndex((index + delta + photos.length) % photos.length);
    setZoom(false);
    setCompare(false);
  }
  return (
    <dialog
      className="evidence-viewer"
      aria-label="Photos"
      ref={dialog}
      onCancel={close}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") move(1);
        if (e.key === "ArrowLeft") move(-1);
      }}
    >
      <header>
        <button
          aria-label="Previous"
          onClick={() => move(-1)}
          disabled={photos.length < 2}
        >
          <ChevronLeft />
        </button>
        <strong>
          {index + 1} / {photos.length}
        </strong>
        <button
          aria-label="Next"
          onClick={() => move(1)}
          disabled={photos.length < 2}
        >
          <ChevronRight />
        </button>
        {before && after && (
          <button
            aria-label="Compare photos"
            aria-pressed={compare}
            onClick={() => setCompare(!compare)}
          >
            <Columns2 />
          </button>
        )}
        <button
          aria-label="Zoom"
          aria-pressed={zoom}
          onClick={() => setZoom(!zoom)}
        >
          {zoom ? <ZoomOut /> : <ZoomIn />}
        </button>
        <button aria-label="Close" onClick={close}>
          <ActionX />
        </button>
      </header>
      <div className="evidence-stage" data-zoom={zoom}>
        {visible.map((p) => (
          <figure key={p.id}>
            <figcaption>
              {p.type === "report"
                ? "Before photos"
                : p.type === "completion"
                  ? "After photos"
                  : "Corrective action photos"}
            </figcaption>
            <div>
              <img onClick={() => setZoom(!zoom)} src={p.url} alt={p.name} />
            </div>
          </figure>
        ))}
      </div>
    </dialog>
  );
}

type Photo = { id: string; name: string; type: string; url?: string };
function PhotoPicker({
  files,
  onChange,
  existing = [],
  removed = [],
  onRemove,
  busy = false,
  onProcessing,
}: {
  files: File[];
  onChange: (f: File[]) => void;
  existing?: Photo[];
  removed?: string[];
  onRemove?: (ids: string[]) => void;
  busy?: boolean;
  onProcessing?: (value: boolean) => void;
}) {
  const camera = useRef<HTMLInputElement>(null),
    gallery = useRef<HTMLInputElement>(null),
    [processing, setProcessing] = useState(false),
    [error, setError] = useState(""),
    [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach(URL.revokeObjectURL);
  }, [files]);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = "";
    setError("");
    if (files.length + existing.length - removed.length + selected.length > 8) {
      setError(
        "Maximum 8 photos in this group. Remove a photo before adding another.",
      );
      return;
    }
    setProcessing(true);
    onProcessing?.(true);
    try {
      const next: File[] = [];
      for (const f of selected) next.push(await compressPhoto(f));
      onChange([...files, ...next]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setProcessing(false);
      onProcessing?.(false);
    }
  };
  return (
    <div className="photo-picker">
      <div className="photo-actions">
        <button
          type="button"
          className="photo-choice"
          disabled={busy || processing}
          onClick={() => camera.current?.click()}
        >
          <Camera size={18} /> Take photo
        </button>
        <button
          type="button"
          className="photo-choice"
          disabled={busy || processing}
          onClick={() => gallery.current?.click()}
        >
          <Upload size={18} /> Add photos
        </button>
        <input
          ref={camera}
          type="file"
          className="hidden-file"
          accept="image/*"
          capture="environment"
          onChange={pick}
        />
        <input
          ref={gallery}
          type="file"
          className="hidden-file"
          multiple
          accept="image/*"
          onChange={pick}
        />
      </div>
      <small>
        Up to 8 photos per group. Images are compressed before upload.
      </small>
      {processing && (
        <p role="status">Preparing photos… Please wait before saving.</p>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="eso-photo-grid">
        {existing.map((p) => (
          <div
            key={p.id}
            className={removed.includes(p.id) ? "photo-removed" : ""}
          >
            {p.url && <img src={p.url} alt={p.name} />}
            <small data-no-translate>{p.name}</small>
            <button
              type="button"
              disabled={busy}
              className="outline-small"
              onClick={() =>
                onRemove?.(
                  removed.includes(p.id)
                    ? removed.filter((id) => id !== p.id)
                    : [...removed, p.id],
                )
              }
            >
              <ActionTrash2
                size={16}
                aria-hidden="true"
                className="action-icon"
              />
              {removed.includes(p.id) ? "UNDO REMOVE" : "REMOVE"}
            </button>
          </div>
        ))}
        {files.map((f, i) => (
          <div key={`${i}-${f.name}`}>
            <img src={previews[i]} alt={f.name} />
            <small data-no-translate>{f.name}</small>
            <button
              type="button"
              className="outline-small"
              disabled={busy || processing}
              onClick={() => onChange(files.filter((_, j) => j !== i))}
            >
              <ActionTrash2
                size={16}
                aria-hidden="true"
                className="action-icon"
              />
              REMOVE
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
function LocationFields({
  recent,
  optional = false,
  locations,
  primary,
  setPrimary,
  plantId,
  additional,
  setAdditional,
}: {
  recent?: string | null;
  optional?: boolean;
  locations: Location[];
  primary: string;
  setPrimary: (s: string) => void;
  plantId?: string;
  additional: string[];
  setAdditional: (s: string[]) => void;
}) {
  const selectedPlant =
    plantId || locations.find((l) => l.id === primary)?.plantId;
  const available = locations.filter(
    (l) =>
      (!plantId || l.plantId === plantId) &&
      (l.active !== false || l.id === primary),
  );
  const extras = locations.filter(
    (l) =>
      l.id !== primary &&
      l.plantId === selectedPlant &&
      (l.active !== false || additional.includes(l.id)),
  );
  const choose = (id: string) => {
    const plant = locations.find((l) => l.id === id)?.plantId;
    setPrimary(id);
    setAdditional(
      additional.filter(
        (x) => x !== id && locations.find((l) => l.id === x)?.plantId === plant,
      ),
    );
  };
  return (
    <>
      <LocationPicker
        options={available}
        value={primary}
        optional={optional}
        recent={recent}
        onChange={choose}
      />
      {primary && extras.length > 0 && (
        <LocationPicker
          secondary
          optional
          options={extras}
          value={additional[0] || ""}
          onChange={(id) => setAdditional(id ? [id] : [])}
        />
      )}
    </>
  );
}

export function ReportEntry({
  onQueued,
  user,
  locations,
  onDone,
  detail,
  onCancel,
}: {
  onQueued?: () => void;
  user: User;
  locations: Location[];
  onDone: () => Promise<void>;
  detail?: any;
  onCancel?: () => void;
}) {
  const recent = detail
    ? undefined
    : locations.find(
        (l) =>
          l.id === user.lastLocationId &&
          l.active !== false &&
          (user.role === "Super Admin" || l.plantId === user.plantId),
      )?.id;
  const r = detail?.report,
    [primary, setPrimary] = useState<string>(
      r ? r.location_id || "" : recent || "",
    ),
    [additional, setAdditional] = useState<string[]>(
      (detail?.additionalLocations || []).map((l: any) => l.location_id),
    ),
    [category, setCategory] = useState(r?.category || "safety"),
    [urgency, setUrgency] = useState(r?.urgency || "medium"),
    [description, setDescription] = useState(r?.description || ""),
    [files, setFiles] = useState<File[]>([]),
    [afterFiles, setAfterFiles] = useState<File[]>([]),
    [correctiveAction, setCorrectiveAction] = useState(""),
    [choice, setChoice] = useState<"report" | "resolve" | "observation">(
      r?.good_observation ? "observation" : "report",
    ),
    [removed, setRemoved] = useState<string[]>([]),
    [beforeProcessing, setBeforeProcessing] = useState(false),
    [afterProcessing, setAfterProcessing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const quickResolve = choice === "resolve",
    observation = choice === "observation";
  const chooseMode = (next: typeof choice) => {
    setError("");
    setChoice(next);
  };
  const canQuickResolve =
      !r &&
      [
        "Maintenance",
        "Supervisor",
        "Management",
        "Admin",
        "Super Admin",
      ].includes(user.role),
    processing = beforeProcessing || afterProcessing;
  const owner = ownerKey(user);
  const [ready, setReady] = useState(!!r),
    [draftStatus, setDraftStatus] = useState("");
  const skip = useRef(true),
    retryId = useRef("");
  const snapshot: Draft = {
    primary,
    additional,
    category,
    urgency,
    description,
    files,
    afterFiles,
    correctiveAction,
    choice,
  };
  function restore(d?: Draft) {
    setDescription(d?.description || "");
    setCategory(d?.category || "safety");
    setUrgency(d?.urgency || "medium");
    setPrimary(
      d
        ? locations.some((l) => l.id === d.primary)
          ? d.primary
          : ""
        : recent || "",
    );
    setAdditional(
      d?.additional.filter((id) => locations.some((l) => l.id === id)) || [],
    );
    setFiles(d?.files || []);
    setAfterFiles(d?.afterFiles || []);
    setCorrectiveAction(d?.correctiveAction || "");
    setChoice(
      d?.choice === "resolve" && !canQuickResolve
        ? "report"
        : d?.choice || "report",
    );
  }
  useEffect(() => {
    if (r) return;
    let active = true;
    getDraft(owner)
      .then((d) => {
        if (active && d) {
          restore(d);
          setDraftStatus("Draft restored");
        }
      })
      .catch(() => {
        if (active) setDraftStatus("Device storage unavailable");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [owner]);
  useEffect(() => {
    if (!ready || r) return;
    retryId.current = "";
    if (skip.current) {
      skip.current = false;
      return;
    }
    let active = true;
    saveDraft(owner, snapshot)
      .then(() => {
        if (active) setDraftStatus("Draft saved on this device");
      })
      .catch(() => {
        if (active) setDraftStatus("Device storage unavailable");
      });
    return () => {
      active = false;
    };
  }, [
    ready,
    owner,
    primary,
    additional,
    category,
    urgency,
    description,
    files,
    afterFiles,
    correctiveAction,
    choice,
  ]);
  async function discard() {
    try {
      await saveDraft(owner, null);
      skip.current = true;
      restore();
      setDraftStatus("");
      setError("");
    } catch {
      setDraftStatus("Device storage unavailable");
    }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || processing || !ready) return;
    if (description.trim().length < 5) {
      setError("Description must contain 5 to 10000 characters.");
      return;
    }
    if (!observation && !primary) {
      setError("Select location");
      return;
    }
    if (quickResolve && (!files.length || !afterFiles.length)) {
      setError(
        "Add at least one before photo and one after photo for a quick resolution.",
      );
      return;
    }
    if (quickResolve && !correctiveAction.trim()) {
      setError(
        "Describe the corrective action before reporting and resolving.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const f = new FormData();
      f.set(
        "action",
        r
          ? "edit"
          : observation
            ? "observation"
            : quickResolve
              ? "create_resolved"
              : "create",
      );
      if (r) {
        f.set("reportId", r.id);
        f.set("version", String(r.revision));
      }
      f.set("locationId", primary);
      f.set("category", category);
      f.set("urgency", observation ? "low" : urgency);
      f.set("description", description);
      f.set("additionalLocations", JSON.stringify(additional));
      f.set("removePhotos", JSON.stringify(removed));
      if (quickResolve) {
        f.set("correctiveAction", correctiveAction);
        files.forEach((file) => f.append("beforeFiles", file));
        afterFiles.forEach((file) => f.append("afterFiles", file));
      } else if (!observation) files.forEach((file) => f.append("files", file));
      if (r) await api("/api/reports", { method: "PATCH", body: f });
      else {
        const id = (retryId.current ||= submissionId());
        f.set("submissionId", id);
        f.set("owner", owner);
        const item = {
          id,
          owner,
          created: Date.now(),
          draft: snapshot,
          entries: Array.from(f.entries()),
        };
        const result = await submitReport(item);
        if (result !== "sent") {
          onQueued?.();
          if (result === "expired")
            window.dispatchEvent(new Event("eso-session-expired"));
          return;
        }
      }
      await onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (!ready) return <LoadingStatus label="Loading…" />;
  return (
    <form
      className="form-panel eso-edit-form eso-report-form"
      onSubmit={submit}
    >
      <h3>{r ? "Edit ESO" : "Report ESO"}</h3>
      <p>
        {user.name} •{" "}
        {r
          ? "Changes are recorded in the audit history."
          : "Environmental & Safety Opportunity"}
      </p>
      {!r && (
        <div
          className="quick-resolve-choice"
          role="group"
          aria-label="Submission type"
        >
          <button
            type="button"
            disabled={busy || processing}
            className={choice === "report" ? "active" : ""}
            aria-pressed={choice === "report"}
            onClick={() => chooseMode("report")}
          >
            <ActionSave size={18} />
            Report only
          </button>
          {canQuickResolve && (
            <button
              disabled={busy || processing}
              type="button"
              className={quickResolve ? "active" : ""}
              aria-pressed={quickResolve}
              onClick={() => chooseMode("resolve")}
            >
              <ActionCheckCheck size={18} />
              Report &amp; resolve
            </button>
          )}
          <button
            type="button"
            disabled={busy || processing}
            className={observation ? "active" : ""}
            aria-pressed={observation}
            onClick={() => chooseMode("observation")}
          >
            <ThumbsUp size={18} />
            Good observation
          </button>
        </div>
      )}
      {!r && draftStatus && (
        <div className="draft-note">
          <DraftSave size={16} />
          <span role="status">{draftStatus}</span>
          {draftStatus !== "Device storage unavailable" && (
            <button
              type="button"
              aria-label="Discard draft"
              disabled={busy || processing}
              onClick={discard}
            >
              <Trash2 size={15} />
              Discard draft
            </button>
          )}
        </div>
      )}
      {observation && !r && (
        <p className="quick-resolve-note">
          Describe a positive example. This ESO will close immediately without
          photos or a corrective task.
        </p>
      )}
      {quickResolve && (
        <p className="quick-resolve-note">
          Quick fix: add before and after evidence and record what was
          corrected. The ESO will be completed immediately.
        </p>
      )}
      <fieldset disabled={busy}>
        <LocationFields
          recent={recent}
          optional={observation}
          locations={locations}
          primary={primary}
          setPrimary={setPrimary}
          plantId={
            r?.plant_id ||
            (user.role !== "Super Admin" ? user.plantId : undefined)
          }
          additional={additional}
          setAdditional={setAdditional}
        />
        <div className="form-grid">
          <label className="category-field">
            Category
            <span className="category-select">
              {category === "safety" ? (
                <ShieldCheck size={20} />
              ) : (
                <Leaf size={20} />
              )}
              <select
                aria-label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="safety">Safety</option>
                <option value="environmental">Environmental</option>
              </select>
            </span>
          </label>
          {!observation && (
            <div
              className="priority-field"
              role="group"
              aria-label="Importance / Urgency"
            >
              <span>Importance / Urgency</span>
              <div className="priority-options">
                {["low", "medium", "high", "critical"].map((v) => (
                  <button
                    key={v}
                    type="button"
                    data-level={v}
                    aria-pressed={urgency === v}
                    onClick={() => setUrgency(v)}
                  >
                    <i aria-hidden />
                    {v[0].toUpperCase() + v.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <label className="eso-description-field">
          {observation ? "Good observation" : "Description"}
          <textarea
            aria-label="Description"
            rows={5}
            required
            minLength={5}
            maxLength={10000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        {!observation && (
          <>
            <h4 className="eso-photo-heading">
              Before photos {quickResolve && <small>(required)</small>}
            </h4>
            <PhotoPicker
              files={files}
              onChange={setFiles}
              existing={(detail?.photos || []).filter(
                (p: Photo) => p.type === "report",
              )}
              removed={removed}
              onRemove={setRemoved}
              busy={busy}
              onProcessing={setBeforeProcessing}
            />
          </>
        )}
        {quickResolve && (
          <div className="quick-resolve-fields">
            <label>
              Corrective action
              <textarea
                aria-label="Corrective action"
                rows={4}
                required
                maxLength={10000}
                value={correctiveAction}
                onChange={(e) => setCorrectiveAction(e.target.value)}
                placeholder="Describe what was fixed and how the area was made safe."
              />
            </label>
            <h4 className="eso-photo-heading">
              After photos <small>(required)</small>
            </h4>
            <PhotoPicker
              files={afterFiles}
              onChange={setAfterFiles}
              busy={busy}
              onProcessing={setAfterProcessing}
            />
          </div>
        )}
      </fieldset>
      {error && (
        <div role="alert" className="form-error">
          {error}
        </div>
      )}
      <div className="form-actions eso-submit-actions">
        {onCancel && (
          <button
            type="button"
            className="outline-btn"
            disabled={busy}
            onClick={onCancel}
          >
            <ActionX size={16} aria-hidden="true" className="action-icon" />
            Cancel
          </button>
        )}
        <button
          className={`primary-btn ${quickResolve ? "resolve-btn" : ""}`}
          disabled={busy || processing}
        >
          <ActionCheckCheck
            size={16}
            aria-hidden="true"
            className="action-icon"
          />
          {busy
            ? "SAVING…"
            : r
              ? "SAVE CHANGES"
              : quickResolve
                ? "REPORT & RESOLVE"
                : observation
                  ? "Submit observation"
                  : "SUBMIT ESO"}
        </button>
      </div>
    </form>
  );
}
export function CompletionForm({
  detail,
  onDone,
  onCancel,
}: {
  detail: any;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const editing = ["completed", "closed"].includes(detail.report.status),
    [text, setText] = useState(
      editing ? detail.task?.completion_note || "" : "",
    ),
    [files, setFiles] = useState<File[]>([]),
    [removed, setRemoved] = useState<string[]>([]),
    [processing, setProcessing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || processing) return;
    setBusy(true);
    setError("");
    try {
      const f = new FormData();
      f.set("action", editing ? "edit_completion" : "complete");
      f.set("reportId", detail.report.id);
      f.set("version", String(detail.report.revision));
      f.set("correctiveAction", text);
      f.set("removePhotos", JSON.stringify(removed));
      files.forEach((file) => f.append("files", file));
      await api("/api/maintenance", { method: "POST", body: f });
      await onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="form-panel eso-edit-form" onSubmit={submit}>
      <h3>
        {editing
          ? "Edit completion"
          : detail.task?.assigned_to
            ? "Complete ESO"
            : "Take & resolve"}
      </h3>
      <p>
        {editing
          ? "The original resolver and completion date are preserved."
          : "Your completion and any self-assignment will be recorded together."}
      </p>
      <fieldset disabled={busy}>
        <label>
          Corrective action
          <textarea
            aria-label="Corrective action"
            rows={5}
            required
            maxLength={10000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <h4>After photos</h4>
        <PhotoPicker
          files={files}
          onChange={setFiles}
          existing={detail.photos.filter((p: Photo) => p.type === "completion")}
          removed={removed}
          onRemove={setRemoved}
          busy={busy}
          onProcessing={setProcessing}
        />
      </fieldset>
      {error && (
        <div role="alert" className="form-error">
          {error}
        </div>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="outline-btn"
          disabled={busy}
          onClick={onCancel}
        >
          <ActionX size={16} aria-hidden="true" className="action-icon" />
          Cancel
        </button>
        <button
          className="primary-btn"
          disabled={busy || processing || !text.trim()}
        >
          <ActionCheckCheck
            size={16}
            aria-hidden="true"
            className="action-icon"
          />
          {busy ? "SAVING…" : editing ? "SAVE COMPLETION" : "COMPLETE ESO"}
        </button>
      </div>
    </form>
  );
}
function AuditChanges({
  event,
  locations,
  users,
}: {
  event: any;
  locations: Location[];
  users: User[];
}) {
  const before = event.old_values || {},
    after = event.new_values || {};
  const labels: Record<string, string> = {
    description: "Description",
    location_id: "Primary location",
    urgency: "Importance",
    category: "Category",
    status: "Status",
    assigned_to: "Assigned to",
    assigned_by: "Assigned by",
    completion_note: "Corrective action",
    completed_by: "Completed by",
    completed_at: "Completion date",
    additional_locations: "Additional locations",
    photos: "Photos",
  };
  const fields = [
      "description",
      "location_id",
      "urgency",
      "category",
      "status",
    ],
    tasks = [
      "assigned_to",
      "assigned_by",
      "completion_note",
      "completed_by",
      "completed_at",
    ];
  const changes = [
    ...fields.map((k) => ({
      key: k,
      a: before.report?.[k],
      b: after.report?.[k],
    })),
    ...tasks.map((k) => ({ key: k, a: before.task?.[k], b: after.task?.[k] })),
    ...["additional_locations", "photos"].map((k) => ({
      key: k,
      a: before[k],
      b: after[k],
    })),
  ].filter((c) => JSON.stringify(c.a) !== JSON.stringify(c.b));
  const display = (key: string, value: any): React.ReactNode => {
    if (value == null) return "—";
    if (key === "photos")
      return value.map((p: any) => p.file_name || "Photo").join(", ") || "None";
    if (key === "location_id")
      return locations.find((l) => l.id === value)?.name || "Previous location";
    if (key === "additional_locations")
      return (
        value
          .map(
            (id: string) =>
              locations.find((l) => l.id === id)?.name || "Previous location",
          )
          .join(", ") || "None"
      );
    if (["assigned_to", "assigned_by", "completed_by"].includes(key))
      return users.find((u) => u.id === value)?.name || "Previous employee";
    if (key === "completed_at") return <LocalizedDate value={value} />;
    if (["status", "urgency", "category"].includes(key))
      return (
        <LocalizedText>
          {String(value)
            .replaceAll("_", " ")
            .replace(/\b\w/g, (c) => c.toUpperCase())}
        </LocalizedText>
      );
    return String(value).replaceAll("_", " ");
  };
  return (
    <details>
      <summary>View changes</summary>
      {changes.map((c) => (
        <div className="audit-change" key={c.key}>
          <b>{labels[c.key]}</b>
          <div data-no-translate>
            <del>{display(c.key, c.a)}</del>
            <span> → </span>
            <span>{display(c.key, c.b)}</span>
          </div>
        </div>
      ))}
    </details>
  );
}
function TaskNotes({
  detail,
  busy,
  onSave,
  mode,
  setMode,
  board,
}: {
  mode: "comment" | "reject" | null;
  setMode: (mode: "comment" | "reject" | null) => void;
  board: boolean;
  detail: any;
  busy: boolean;
  onSave: (action: string, note: string) => Promise<boolean>;
}) {
  const [note, setNote] = useState("");
  const composer = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (board && mode) composer.current?.scrollIntoView({ block: "nearest" });
  }, [board, mode]);
  const switchMode = (value: typeof mode) => {
    setMode(value);
    setNote("");
  };
  const comments = detail.audit.filter((item: any) =>
    ["comment", "reject"].includes(item.action),
  );
  if (
    !comments.length &&
    !detail.permissions.comment &&
    !detail.permissions.reject
  )
    return null;
  return (
    <div className="task-notes">
      {comments.length > 0 && (
        <div className="note-history">
          {comments.map((item: any) => (
            <article key={item.id}>
              <strong>
                {item.action === "reject"
                  ? "Reason for rejection"
                  : "Progress update"}
              </strong>
              <p data-no-translate>{item.new_values.note}</p>
              <small>
                <span data-no-translate>
                  {[item.employees?.first_name, item.employees?.last_name].join(
                    " ",
                  )}
                </span>{" "}
                · <LocalizedDate value={item.created_at} format="dateTime" />
              </small>
            </article>
          ))}
        </div>
      )}
      {!mode ? (
        <div className="note-actions">
          {!board && detail.permissions.comment && (
            <button
              type="button"
              className="outline-btn"
              disabled={busy}
              onClick={() => switchMode("comment")}
            >
              <MessageSquarePlus size={16} />
              Add comment
            </button>
          )}
          {detail.permissions.reject && (
            <button
              type="button"
              className="outline-btn reject-action"
              disabled={busy}
              onClick={() => switchMode("reject")}
            >
              <Ban size={16} />
              Reject ESO
            </button>
          )}
        </div>
      ) : (
        <form
          ref={composer}
          onSubmit={async (e) => {
            e.preventDefault();
            if (note.trim() && (await onSave(mode, note.trim())))
              switchMode(null);
          }}
        >
          {mode === "reject" && (
            <p>
              This is neither ESO nor VOE. Rejection removes it from tasks and
              statistics but keeps its history.
            </p>
          )}
          <label>
            {mode === "reject" ? "Reason for rejection" : "Progress update"}
            <textarea
              autoFocus
              required
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="note-actions">
            <button
              type="button"
              className="outline-btn"
              disabled={busy}
              onClick={() => switchMode(null)}
            >
              Cancel
            </button>
            <button
              className={
                mode === "reject" ? "primary-btn reject-confirm" : "primary-btn"
              }
              disabled={busy || !note.trim()}
            >
              {mode === "reject" ? "Confirm rejection" : "Save comment"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
function AssigneePicker({
  users,
  plantId,
  value,
  onChange,
}: {
  users: User[];
  plantId?: string;
  value: string;
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const normalize = (text: string) =>
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  const terms = normalize(query.trim()).split(/\s+/);
  const eligible = users.filter((u) => u.active && u.plantId === plantId);
  const people = eligible.filter((u) =>
    terms.every((term) =>
      normalize(
        [u.name, u.employeeId, u.department, u.role].join(" "),
      ).includes(term),
    ),
  );
  return (
    <div className="assignee-picker">
      <label>
        Assignee
        <input
          type="search"
          placeholder="Search by name, ID or department"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            onChange("");
          }}
        />
      </label>
      <div className="assignee-options" role="radiogroup" aria-label="Assignee">
        {people.map((person) => (
          <label
            key={person.id}
            className={person.id === value ? "selected" : ""}
          >
            <input
              type="radio"
              name="assignee"
              required
              checked={value === person.id}
              onChange={() => onChange(person.id)}
            />
            <span>
              <b data-no-translate>{person.name}</b>
              <small data-no-translate>
                {person.department} · ID {person.employeeId}
              </small>
            </span>
          </label>
        ))}
        {!people.length && <p>No matching employees</p>}
      </div>
    </div>
  );
}
export function ReportWorkspace({
  report,
  currentUser,
  locations,
  users,
  onChanged,
  board,
}: {
  board?: {
    footer: HTMLDivElement | null;
    top: React.ReactNode;
    scrollTop: () => void;
    afterSave: (status: string, assigned?: string) => Promise<void>;
  };
  report: ESOReport;
  currentUser: User;
  locations: Location[];
  users: User[];
  onChanged: () => Promise<void>;
}) {
  const [noteMode, setNoteMode] = useState<"comment" | "reject" | null>(null);
  const [viewPhoto, setViewPhoto] = useState<string>();
  const [detail, setDetail] = useState<any>(null),
    [error, setError] = useState(""),
    [mode, setMode] = useState<"view" | "edit" | "complete">("view"),
    [busy, setBusy] = useState(false);
  const load = async () => {
    const d = await api(
      `/api/reports/detail?reportId=${encodeURIComponent(report.id)}`,
    );
    setDetail(d);
    return d;
  };
  useEffect(() => {
    let active = true;
    setDetail(null);
    setError("");
    api(`/api/reports/detail?reportId=${encodeURIComponent(report.id)}`)
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [report.id, report.revision]);
  useEffect(() => {
    if (mode !== "view") board?.scrollTop();
  }, [mode]);
  const saved = async () => {
    confirmSave();
    setMode("view");
    setNoteMode(null);
    if (board) {
      try {
        const updated = await load();
        await board.afterSave(updated.report.status, updated.task?.assigned_to);
      } catch (e: any) {
        setError(e.message);
        await onChanged();
      }
      return;
    }
    await load();
    await onChanged();
  };
  const take = async (action = "take", note = "") => {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await api("/api/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          note,
          reportId: report.id,
          version: detail.report.revision,
        }),
      });
      await saved();
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (!detail)
    return (
      <div className="detail-block">
        {error ? (
          <>
            <p className="form-error">{error}</p>
            <button
              className="outline-btn"
              onClick={() => load().catch((e) => setError(e.message))}
            >
              <ActionRefreshCw
                size={16}
                aria-hidden="true"
                className="action-icon"
              />
              Retry
            </button>
          </>
        ) : (
          <LoadingStatus label="Loading photos and activity…" />
        )}
      </div>
    );
  const hasAudit = detail.audit.length > 0 || detail.legacyHistory.length > 0;
  const moreAudit = async () => {
    setBusy(true);
    try {
      const next = await api(
        `/api/reports/detail?reportId=${encodeURIComponent(report.id)}&before=${encodeURIComponent(detail.nextBefore)}`,
      );
      setDetail((previous: any) => ({
        ...previous,
        audit: [...previous.audit, ...next.audit],
        nextBefore: next.nextBefore,
      }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (mode === "edit")
    return (
      <section className="eso-workspace">
        {error && <p className="form-error">{error}</p>}
        <ReportEntry
          key={detail.report.revision}
          user={currentUser}
          locations={locations}
          detail={detail}
          onDone={saved}
          onCancel={() => {
            setMode("view");
            load().catch((e) => setError(e.message));
          }}
        />
      </section>
    );
  if (mode === "complete")
    return (
      <section className="eso-workspace">
        {error && <p className="form-error">{error}</p>}
        <CompletionForm
          key={detail.report.revision}
          detail={detail}
          onDone={saved}
          onCancel={() => {
            setMode("view");
            load().catch((e) => setError(e.message));
          }}
        />
      </section>
    );
  const taskActions = (
    <>
      {" "}
      {detail.permissions.take && (
        <button className="outline-btn" disabled={busy} onClick={() => take()}>
          <Hand size={17} aria-hidden="true" />
          <span>TAKE TASK</span>
        </button>
      )}
      {detail.permissions.start && (
        <button
          className="outline-btn"
          disabled={busy}
          onClick={() => take("start")}
        >
          <Play size={17} aria-hidden="true" />
          <span>START TASK</span>
        </button>
      )}
      {detail.permissions.complete && (
        <button
          className="primary-btn"
          disabled={busy}
          onClick={() => setMode("complete")}
        >
          <CheckCircle2 size={17} aria-hidden="true" />
          <span>
            {detail.task?.assigned_to ? "COMPLETE ESO" : "TAKE & RESOLVE"}
          </span>
        </button>
      )}
      {detail.permissions.editCompletion && (
        <button
          className="outline-btn"
          disabled={busy}
          onClick={() => setMode("complete")}
        >
          <ClipboardCheck size={17} aria-hidden="true" />
          <span>EDIT COMPLETION</span>
        </button>
      )}
    </>
  );
  return (
    <section className="eso-workspace">
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {board ? (
        <>
          {board.top}
          {board.footer &&
            !noteMode &&
            createPortal(
              <>
                {detail.permissions.comment && (
                  <button
                    className="outline-btn"
                    disabled={busy}
                    onClick={() => setNoteMode("comment")}
                  >
                    <MessageSquarePlus size={17} />
                    Add comment
                  </button>
                )}
                {taskActions}
              </>,
              board.footer,
            )}
        </>
      ) : (
        <FittedDetailActions>
          {detail.permissions.edit && (
            <button className="outline-btn" onClick={() => setMode("edit")}>
              <Pencil size={17} aria-hidden="true" />
              <span>EDIT ESO</span>
            </button>
          )}
          {taskActions}
          <button
            className="outline-small"
            onClick={() => load().catch((e) => setError(e.message))}
          >
            <RefreshCw size={17} aria-hidden="true" />
            <span>REFRESH DETAIL</span>
          </button>
        </FittedDetailActions>
      )}
      <TaskNotes
        board={!!board}
        mode={noteMode}
        setMode={setNoteMode}
        detail={detail}
        busy={busy}
        onSave={take}
      />
      {board && !noteMode && detail.permissions.edit && (
        <button
          className="outline-small queue-edit"
          disabled={busy}
          onClick={() => setMode("edit")}
        >
          <Pencil size={15} />
          EDIT ESO
        </button>
      )}
      {detail.additionalLocations.length > 0 && (
        <div className="detail-block">
          <span>Additional locations</span>
          <p>
            {detail.additionalLocations
              .map((l: any) => l.locations?.name || l.location_id)
              .join(" • ")}
          </p>
        </div>
      )}
      {!detail.report.good_observation &&
        (!board || detail.photos.length > 0) && (
          <div className="attachment-grid">
            {viewPhoto &&
              detail.photos.some((p: Photo) => p.id === viewPhoto && p.url) && (
                <EvidenceViewer
                  photos={detail.photos.filter((p: Photo) => p.url)}
                  id={viewPhoto}
                  close={() => setViewPhoto(undefined)}
                />
              )}
            {["report", "completion", "corrective_action"]
              .filter(
                (type) =>
                  (!board && type !== "corrective_action") ||
                  detail.photos.some((p: Photo) => p.type === type),
              )
              .map((type) => (
                <div key={type}>
                  <h4>
                    {type === "report"
                      ? "Before photos"
                      : type === "completion"
                        ? "After photos"
                        : "Corrective action photos"}
                  </h4>
                  <div className="eso-photo-grid">
                    {detail.photos
                      .filter((p: Photo) => p.type === type)
                      .map((p: Photo) => (
                        <a
                          key={p.id}
                          href={p.url}
                          onClick={(e) => {
                            if (p.url && !e.ctrlKey && !e.metaKey) {
                              e.preventDefault();
                              setViewPhoto(p.id);
                            }
                          }}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {p.url ? (
                            <img loading="lazy" src={p.url} alt={p.name} />
                          ) : (
                            <span>Photo unavailable</span>
                          )}
                          <small data-no-translate>{p.name}</small>
                        </a>
                      ))}
                  </div>
                  {!detail.photos.some((p: Photo) => p.type === type) && (
                    <small>No photos submitted.</small>
                  )}
                </div>
              ))}
          </div>
        )}
      {hasAudit &&
        (!board ||
          detail.nextBefore ||
          detail.legacyHistory.length ||
          detail.audit.some((e: any) => e.action !== "comment")) && (
          <div className="eso-audit">
            <h3>Activity / Audit trail</h3>
            {detail.audit
              .filter((e: any) => e.action !== "comment")
              .map((e: any) => (
                <article key={e.id}>
                  <b>
                    <LocalizedText>
                      {e.action
                        .replaceAll("_", " ")
                        .replace(/\b\w/g, (c: string) => c.toUpperCase())}
                    </LocalizedText>{" "}
                    •{" "}
                    {e.employees
                      ? `${e.employees.first_name} ${e.employees.last_name}`
                      : e.actor_id}
                  </b>
                  <small>
                    {<LocalizedDate value={e.created_at} format="dateTime" />}
                  </small>
                  <AuditChanges event={e} locations={locations} users={users} />
                </article>
              ))}
            <>
              {detail.nextBefore && (
                <button
                  className="outline-small"
                  disabled={busy}
                  onClick={moreAudit}
                >
                  <ActionChevronDown
                    size={16}
                    aria-hidden="true"
                    className="action-icon"
                  />
                  LOAD MORE ACTIVITY
                </button>
              )}
            </>
            {detail.legacyHistory.length > 0 && (
              <details>
                <summary>Existing status history</summary>
                {detail.legacyHistory.map((h: any) => (
                  <article key={h.id}>
                    <b>
                      {h.old_status || "Reported"} → {h.new_status}
                    </b>
                    <small>
                      {<LocalizedDate value={h.changed_at} format="dateTime" />}
                    </small>
                    <p data-no-translate>{h.note}</p>
                  </article>
                ))}
              </details>
            )}
          </div>
        )}
    </section>
  );
}

export function AssignTask({
  assign,
  users,
  reload,
  close,
}: {
  assign: ESOReport;
  users: User[];
  reload: () => Promise<void>;
  close: () => void;
}) {
  const [assignee, setAssignee] = useState(""),
    [due, setDue] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const assignTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!assign || busy || !assignee) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign",
          reportId: assign.id,
          version: assign.revision,
          assignedTo: assignee,
          dueAt: new Date(due).toISOString(),
        }),
      });
      close();
      confirmSave();
      await reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <form
        className="small-modal assign-dialog"
        role="dialog"
        aria-modal="true"
        onSubmit={assignTask}
      >
        <h3>Assign {assign.esoNo}</h3>
        <AssigneePicker
          users={users}
          plantId={assign.plantId}
          value={assignee}
          onChange={setAssignee}
        />
        <label>
          Due date
          <input
            required
            type="datetime-local"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <button
            type="button"
            className="outline-btn"
            disabled={busy}
            onClick={() => close()}
          >
            <ActionX size={16} aria-hidden="true" className="action-icon" />
            Cancel
          </button>
          <button className="primary-btn" disabled={busy || !assignee}>
            <ActionUserPlus
              size={16}
              aria-hidden="true"
              className="action-icon"
            />
            ASSIGN
          </button>
        </div>
      </form>
    </div>
  );
}
