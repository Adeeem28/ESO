import { db, sessionUser, notify, notifyRoles, targetPlant } from "./server";
import {
  assignedTask,
  canReadReport,
  canEditReport,
  canEditCompletion,
  canResolve,
  isAdmin,
  canonicalCategory,
  canonicalUrgency,
  MAX_PHOTOS,
  MAX_UPLOAD_BYTES,
} from "./eso-policy";
import { UUID, photoMatchesMime } from "./security";
import { NextResponse } from "next/server";
export async function scopedReport(me: any, id: string) {
  if (!UUID.test(id)) return null;
  let q = db
    .from("eso_reports")
    .select("*,maintenance_tasks(*)")
    .eq("company_id", me.company_id)
    .eq("id", id);
  if (me.role !== "super_admin") q = q.eq("plant_id", me.plant_id);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error("Could not load ESO.");
  return data && canReadReport(me, data) ? data : null;
}
function array(value: any) {
  const a = typeof value === "string" ? JSON.parse(value) : value || [];
  if (!Array.isArray(a)) throw new Error("Expected a list.");
  return a;
}
const failure = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });
export async function mutateReport(req: Request, fallback: string) {
  const uploaded: string[] = [];
  let rpcStarted = false;
  let retryable = false;
  try {
    const me: any = await sessionUser();
    if (!me) return failure("Unauthorized", 401);
    const multipart = (req.headers.get("content-type") || "").includes(
        "multipart/form-data",
      ),
      form = multipart ? await req.formData() : null;
    const body: any = form
        ? Object.fromEntries(form.entries())
        : await req.json(),
      requestedAction = String(body.action || fallback),
      action =
        fallback === "create"
          ? ["create_resolved", "observation"].includes(requestedAction)
            ? requestedAction
            : "create"
          : requestedAction;
    if (
      ![
        "observation",
        "comment",
        "reject",
        "create",
        "create_resolved",
        "edit",
        "edit_completion",
        "take",
        "start",
        "assign",
        "complete",
      ].includes(action)
    )
      return failure("Unknown action.");
    const creating = ["create", "create_resolved", "observation"].includes(
      action,
    );
    // The report primary key is also the retry key. Never accept a queued
    // submission under a different signed-in account, company or plant.
    const key =
      creating && typeof body.submissionId === "string"
        ? body.submissionId
        : "";
    if (key && !UUID.test(key)) return failure("Invalid submission ID.");
    if (key && body.owner !== [me.company_id, me.plant_id, me.id].join(":"))
      return failure("Sign in with the original account.", 403);
    const id = creating
        ? key || crypto.randomUUID()
        : String(body.reportId || ""),
      r = creating ? null : await scopedReport(me, id);
    if (!creating && !r) return failure("ESO not found in your scope.", 404);
    const alreadySaved = async () => {
      const { data, error } = await db
        .from("eso_reports")
        .select("id")
        .eq("company_id", me.company_id)
        .eq("reporter_id", me.id)
        .eq("id", id)
        .maybeSingle();
      return error ? null : data?.id === id;
    };
    if (key) {
      const exists = await alreadySaved();
      if (exists === null) return failure("Could not verify submission.", 503);
      if (exists) return NextResponse.json({ ok: true, report: { id } });
    }
    const expectedVersion = creating ? null : Number(body.version);
    if (action === "create_resolved" && !canResolve(me.role))
      return failure("This action is not allowed for your role.", 403);
    if (r) {
      if (!Number.isInteger(expectedVersion) || expectedVersion! < 1)
        return failure(
          "A valid report version is required. Refresh the detail.",
        );
      if (r.revision !== expectedVersion)
        return failure(
          "ESO changed. Refresh the detail and review your changes before saving again.",
          409,
        );
      const t = Array.isArray(r.maintenance_tasks)
          ? r.maintenance_tasks[0]
          : r.maintenance_tasks,
        completed = ["completed", "closed"].includes(r.status);
      const ownActive =
        assignedTask(me, r) &&
        ["assigned", "in_progress", "waiting"].includes(t.status) &&
        ["assigned", "in_progress", "waiting"].includes(r.status);
      const allowed =
        action === "reject"
          ? isAdmin(me.role) || me.role === "management"
          : action === "comment"
            ? ownActive
            : canResolve(me.role) ||
              (["start", "complete"].includes(action) && ownActive);
      if (
        r.status === "rejected" ||
        r.reclassified_to_voe ||
        (action === "edit" && !canEditReport(me, r)) ||
        (action === "edit_completion" && !canEditCompletion(me, r, t)) ||
        (!["edit", "edit_completion"].includes(action) && !allowed)
      )
        return failure("This action is not allowed for your role.", 403);
      if (action === "assign" && !isAdmin(me.role))
        return failure("Only an admin can assign tasks.", 403);
      if (!["edit", "edit_completion", "reject"].includes(action) && completed)
        return failure("ESO is already completed.", 409);
      if (action === "edit_completion" && !completed)
        return failure("Complete this ESO before editing completion.");
      if (
        ["take", "start", "complete"].includes(action) &&
        t?.assigned_to &&
        t.assigned_to !== me.id &&
        (action === "take" || !isAdmin(me.role))
      )
        return failure("Task already assigned to another user.", 403);
    }
    let plantId = r?.plant_id || me.plant_id;
    if (creating) {
      if (body.locationId) {
        const { data: loc, error } = await db
          .from("locations")
          .select("plant_id")
          .eq("company_id", me.company_id)
          .eq("id", body.locationId)
          .eq("active", true)
          .maybeSingle();
        if (
          error ||
          !loc ||
          (me.role !== "super_admin" && loc.plant_id !== me.plant_id)
        )
          return failure("Invalid location for your plant.");
        plantId = loc.plant_id;
      }
      if (!(await targetPlant(me, plantId)))
        return failure("Invalid or inactive plant.");
    }
    const payload: any = { plant_id: plantId };
    if (action === "comment" || action === "reject") {
      payload.note = typeof body.note === "string" ? body.note.trim() : "";
      if (!payload.note || payload.note.length > 2000)
        return failure("Enter a note of up to 2000 characters.");
    }
    if (creating || action === "edit") {
      payload.category = canonicalCategory(body.category);
      payload.urgency = canonicalUrgency(body.urgency);
      payload.description = String(body.description || "").trim();
      payload.location_id = body.locationId || null;
      if (payload.description.length < 5 || payload.description.length > 10000)
        return failure("Description must contain 5 to 10000 characters.");
      // Omitted fields preserve saved locations; the form sends an explicit list.
      if (creating || body.additionalLocations !== undefined) {
        payload.additional_locations = array(body.additionalLocations);
        if (
          payload.additional_locations.length > 20 ||
          payload.additional_locations.some(
            (id: any) => typeof id !== "string" || !UUID.test(id),
          )
        )
          return failure("Choose up to 20 valid additional locations.");
      }
    }
    if (action === "assign") {
      payload.assignedTo = String(body.assignedTo || "");
      payload.dueAt = String(body.dueAt || "");
      if (!UUID.test(payload.assignedTo))
        return failure("Choose a valid assignee.");
    }
    if (["create_resolved", "complete", "edit_completion"].includes(action)) {
      payload.correctiveAction = String(body.correctiveAction || "").trim();
      if (!payload.correctiveAction || payload.correctiveAction.length > 10000)
        return failure("Corrective action must contain 1 to 10000 characters.");
    }
    payload.remove_photos = array(body.removePhotos);
    if (
      payload.remove_photos.length > 8 ||
      payload.remove_photos.some(
        (id: any) => typeof id !== "string" || !UUID.test(id),
      )
    )
      return failure("Invalid photo removal.");
    const regularFiles = form
      ? [...form.getAll("files"), ...form.getAll("file")].filter(
          (f): f is File => f instanceof File && f.size > 0,
        )
      : [];
    const beforeFiles = form
      ? form
          .getAll("beforeFiles")
          .filter((f): f is File => f instanceof File && f.size > 0)
      : [];
    const afterFiles = form
      ? form
          .getAll("afterFiles")
          .filter((f): f is File => f instanceof File && f.size > 0)
      : [];
    const groups =
      action === "create_resolved" ? [beforeFiles, afterFiles] : [regularFiles];
    const files = groups.flat();
    if (
      action === "create_resolved" &&
      (!beforeFiles.length || !afterFiles.length)
    )
      return failure(
        "Add at least one before photo and one after photo for a quick resolution.",
      );
    if (
      groups.some(
        (group) =>
          group.length > MAX_PHOTOS ||
          group.reduce((s, f) => s + f.size, 0) > MAX_UPLOAD_BYTES,
      )
    )
      return failure(
        "Choose up to 8 photos per group, with each group below 3.5 MB.",
        413,
      );
    if (
      ![
        "create",
        "create_resolved",
        "edit",
        "complete",
        "edit_completion",
      ].includes(action) &&
      (files.length || payload.remove_photos.length)
    )
      return failure("Photos are not supported for this action.");
    const buffers = await Promise.all(
      files.map((f) => f.arrayBuffer().then((b) => Buffer.from(b))),
    );
    if (files.some((f, i) => !photoMatchesMime(buffers[i], f.type)))
      return failure("Use valid JPG, PNG or WebP photos.");
    const photos = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i],
        ext =
          file.type === "image/png"
            ? "png"
            : file.type === "image/webp"
              ? "webp"
              : "jpg",
        path = `${me.company_id}/${plantId}/${id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await db.storage
        .from("eso-attachments")
        .upload(path, buffers[i], { contentType: file.type, upsert: false });
      if (error) throw new Error("Photo upload failed. Please try again.");
      uploaded.push(path);
      photos.push({
        storage_path: path,
        file_name:
          file.name.replace(/[\x00-\x1f]/g, "").slice(0, 255) || `photo.${ext}`,
        mime_type: file.type,
      });
    }
    if (action === "create_resolved") {
      payload.beforePhotos = photos.slice(0, beforeFiles.length);
      payload.afterPhotos = photos.slice(beforeFiles.length);
    } else payload.photos = photos;
    retryable = !!key;
    rpcStarted = true;
    const rpc = ["comment", "reject", "observation"].includes(action)
      ? db.rpc("eso_update_v629", {
          p_actor: me.id,
          p_report: id,
          p_action: action,
          p_expected_version: expectedVersion,
          p_data: payload,
        })
      : action === "create_resolved"
        ? db.rpc("eso_create_resolved_v625", {
            p_actor: me.id,
            p_report: id,
            p_data: payload,
          })
        : db.rpc("eso_mutate_v621", {
            p_actor: me.id,
            p_report: id,
            p_action: action,
            p_expected_version: expectedVersion,
            p_data: payload,
          });
    const { data, error } = await rpc;
    if (error) {
      // A database exception rolls back; a network timeout has an unknown outcome.
      if (error.code && uploaded.length)
        await db.storage.from("eso-attachments").remove(uploaded);
      if (key && error.code === "23505" && (await alreadySaved()))
        return NextResponse.json({ ok: true, report: { id } });
      if (error.code === "PGRST202")
        return failure(
          "Database upgrade required. Apply the latest migrations before saving.",
          503,
        );
      if (error.code === "40001")
        return failure(
          "ESO changed. Refresh the detail and review your changes before saving again.",
          409,
        );
      if (error.code === "42501")
        return failure("This action is not allowed in your scope.", 403);
      return failure(
        error.code === "P0001"
          ? error.message
          : "Could not save ESO. Check the data and try again.",
        error.code ? 400 : 503,
      );
    }
    try {
      if (
        ["create", "create_resolved", "complete", "take", "start"].includes(
          action,
        )
      )
        await notifyRoles(
          me.company_id,
          plantId,
          ["admin", "super_admin", "management"],
          ["complete", "create_resolved"].includes(action)
            ? "task_completed"
            : action === "create"
              ? payload.urgency === "critical"
                ? "critical_eso"
                : "new_eso"
              : "task_started",
          ["complete", "create_resolved"].includes(action)
            ? "ESO task completed"
            : action === "create"
              ? payload.urgency === "critical"
                ? "CRITICAL ESO reported"
                : "New ESO reported"
              : "ESO task started",
          data.report_no,
          id,
        );
      if (action === "assign")
        await notify(
          String(body.assignedTo),
          "task_assigned",
          "New ESO task assigned",
          data.report_no,
          id,
        );
      if (action === "complete" && r?.reporter_id !== me.id)
        await notify(
          r.reporter_id,
          "eso_completed",
          "Your ESO has been completed",
          data.report_no,
          id,
        );
    } catch {
      /* A committed write must not be retried because notifications failed. */
    }
    return NextResponse.json({ ok: true, report: data });
  } catch (e: any) {
    if (!rpcStarted && uploaded.length)
      await db.storage.from("eso-attachments").remove(uploaded);
    // A dropped RPC response can mean the write already committed.
    // Retry using the original key so the lookup above can confirm it.
    if (rpcStarted && retryable)
      return failure("Could not verify submission.", 503);
    return failure(
      e instanceof SyntaxError
        ? "Invalid request."
        : e.message || "Could not save ESO.",
    );
  }
}
