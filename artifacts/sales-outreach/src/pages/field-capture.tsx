import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  api,
  fetchAPI,
  type Neighborhood,
  type ManagerZone,
  type HomeRecord,
  type HomeVisit,
} from "@/lib/api";
import { NeighborhoodDetailMap, VisitSheet } from "./neighborhood-detail";
import { VisitLogForm } from "@/components/visit-form";
import { FieldHomeNotes } from "@/components/field-home-notes";
import { FieldAddressSearch } from "@/components/field-address-search";
import type { FieldAddressInput, FieldAddressLocation } from "../../../../lib/field-address";
import {
  FieldNavigator,
  readFieldPosition,
  saveFieldPosition,
  validGeorgiaPoint,
  mappedHomeOrientation,
  type FieldNavigation,
} from "@/lib/field-navigation";
import {
  provisionalDraftKey,
  readProvisionalDraft,
  visitDraftKey,
  type ProvisionalDraft,
} from "@/lib/field-draft";
import { addressFieldPin, fieldPins, homeFieldKey, type FieldPin } from "@/lib/field-pins";
import {
  fieldPropertyKey,
  PRESENCE_IDLE_MS,
  type FieldPresence,
} from "../../../../lib/field-presence";
import {
  FIELD_BUILD,
  FIELD_BUILD_DISPLAY_TIMESTAMP,
  logFieldLocate,
} from "@/lib/field-build";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/use-session";
import { useGeorgiaReadiness } from "./georgia-setup";
import {
  useAppointmentAttention,
  appointmentAttentionBadge,
} from "@/hooks/use-calendar";
import {
  hasCompleteAddress,
  type ParcelPrefill,
  type ParcelResult,
} from "../../../../lib/parcel-prefill";
const NO_HOMES: never[] = [];
type PresenceSnapshot = { presence: FieldPresence[]; observedAt: number };
type Candidate = { p: ParcelPrefill; lat: number; lng: number };
type SavedDoor = {
  key: string;
  lat: number;
  lng: number;
  address: string;
  homeId: number;
  visitId?: number;
  outcome: string;
};
type SwitchTarget =
  | Candidate
  | { home: HomeRecord; notes: boolean; newVisit: boolean }
  | "discard";
function zoneCenter(zones: ManagerZone[], campaignId: number, userId?: number) {
  const zone = zones.find(
    (z) =>
      z.blitzCampaignId === campaignId &&
      (!z.ownerRep || z.ownerRep.userId === userId),
  );
  if (!zone) return null;
  const points = (
    zone.boundary ??
    zone.hullPolygon ??
    zone.neighborhoods.flatMap((n) =>
      validGeorgiaPoint(n.latitude, n.longitude)
        ? [[n.longitude!, n.latitude!]]
        : [],
    )
  ).filter((p) => validGeorgiaPoint(p[1], p[0]));
  if (!points.length) return null;
  return {
    lat: points.reduce((s, p) => s + p[1], 0) / points.length,
    lng: points.reduce((s, p) => s + p[0], 0) / points.length,
  };
}
export function FieldCaptureMap({
  campaignId,
  neighborhood,
}: {
  campaignId: number;
  neighborhood: Neighborhood;
}) {
  const { session } = useSession(),
    queryClient = useQueryClient();
  const readiness = useGeorgiaReadiness(!!session?.pilotMode);
  const attention = useAppointmentAttention(
    campaignId,
    session?.role === "manager" ? "team" : "mine",
    !!session,
  );
  const calendarBadge = attention.isError
    ? "Alerts unavailable"
    : appointmentAttentionBadge(attention.data, session?.role === "manager");
  const homes = useQuery({
    queryKey: ["homes", "capture", campaignId],
    queryFn: () => api.getHomes({ campaignId }),
    refetchInterval: 15000,
  });
  const zones = useQuery({
    queryKey: ["field-orientation-zones", campaignId, session?.userId],
    queryFn: () =>
      session?.role === "manager"
        ? api.getCampaignZones(campaignId)
        : api.getMyZones(),
    enabled: !!session,
    retry: false,
  });
  const teamPresence = useQuery({
    queryKey: ["field-presence", campaignId, session?.userId],
    queryFn: () =>
      fetchAPI<PresenceSnapshot>(
        `/field-capture/presence?campaignId=${campaignId}`,
        { cache: "no-store" },
      ),
    enabled: !!session,
    refetchInterval: 5000,
    retry: false,
  });
  const positionKey = `${session?.userId}:${campaignId}`,
    storageKey = provisionalDraftKey(session?.userId ?? 0, campaignId);
  const restored = useRef(readProvisionalDraft(storageKey));
  const [draft, setDraft] = useState<ProvisionalDraft | null>(restored.current),
    draftRef = useRef(draft);
  draftRef.current = draft;
  const initialFallback = useRef(readFieldPosition(positionKey)),
    navigatorRef = useRef<FieldNavigator | null>(null);
  const [navigation, setNavigation] = useState<FieldNavigation>({
    camera: initialFallback.current
      ? { ...initialFallback.current, zoom: 16, key: 0 }
      : null,
    location: null,
    following: true,
    notice: "Finding your location…",
  });
  const [parcelResult, setParcelResult] = useState<ParcelResult | null>(null),
    verifiedResult = useRef<ParcelResult | null>(null);
  const [choices, setChoices] = useState<{
      result: ParcelResult;
      lat: number;
      lng: number;
    } | null>(null),
    [parcelOutlines, setParcelOutlines] = useState<ParcelPrefill[]>([]);
  const [savedDoor, setSavedDoor] = useState<SavedDoor | null>(null),
    savedRef = useRef(savedDoor);
  const [addressPin, setAddressPin] = useState<FieldAddressLocation | null>(null);
  savedRef.current = savedDoor;
  const [flagKey, setFlagKey] = useState<string | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    operationBusy = useRef(false);
  const [open, setOpen] = useState(false),
    [formStarted, setFormStarted] = useState(false),
    [formKey, setFormKey] = useState(0),
    [pauseBlocked, setPauseBlocked] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false),
    [notesStarted, setNotesStarted] = useState(false),
    [notesBlocked, setNotesBlocked] = useState(false),
    [notesDirty, setNotesDirty] = useState(false);
  const noteDiscard = useRef<(() => void) | null>(null),
    registerNoteDiscard = useCallback((f: (() => void) | null) => {
      noteDiscard.current = f;
    }, []);
  const [conflict, setConflict] = useState(false),
    conflictRef = useRef(false),
    [switchTarget, setSwitchTarget] = useState<SwitchTarget | null>(null);
  const [lease, setLease] = useState<FieldPresence | null>(null),
    leaseRef = useRef(lease);
  leaseRef.current = lease;
  const [clock, setClock] = useState(Date.now()),
    generation = useRef(0),
    lookupAbort = useRef<AbortController | null>(null),
    lastActivity = useRef(Date.now()),
    lastProofAt = useRef(0);
  const active =
    !!lease && lease.expiresAt > clock && !draft?.left && !draft?.visitSaved;
  const formBlockedNow = useRef(false),
    noteBlockedNow = useRef(false);
  const formBlocked = useCallback((value: boolean) => {
      formBlockedNow.current = value;
      setPauseBlocked(value);
    }, []),
    noteBlocked = useCallback((value: boolean) => {
      noteBlockedNow.current = value;
      setNotesBlocked(value);
    }, []);
  const blocked = pauseBlocked || notesBlocked;
  const campaignArea =
    zoneCenter(zones.data?.zones ?? [], campaignId, session?.userId) ??
    mappedHomeOrientation(homes.data ?? []);
  useEffect(() => {
    const nav = new FieldNavigator(
      initialFallback.current,
      setNavigation,
      (event) => logFieldLocate(campaignId, event),
      (fix) => saveFieldPosition(positionKey, fix),
    );
    navigatorRef.current = nav;
    nav.start();
    if (restored.current) nav.holdSelection(true);
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      nav.stop();
      navigatorRef.current = null;
      generation.current++;
      lookupAbort.current?.abort();
      document.body.style.overflow = prior;
    };
  }, [campaignId, positionKey]);
  useEffect(() => {
    const saved = readFieldPosition(positionKey),
      center = zoneCenter(zones.data?.zones ?? [], campaignId, session?.userId),
      mapped = mappedHomeOrientation(homes.data ?? []);
    navigatorRef.current?.setFallback(
      saved ?? center ?? mapped,
      saved || center
        ? "your saved position or campaign zone"
        : "the last mapped campaign area",
    );
  }, [zones.data, homes.data, campaignId, positionKey, session?.userId]);
  useEffect(() => {
    try {
      if (draft) localStorage.setItem(storageKey, JSON.stringify(draft));
      else localStorage.removeItem(storageKey);
    } catch {
      setMessage(
        "Draft recovery is unavailable on this device. Keep this page open.",
      );
    }
  }, [draft, storageKey]);
  useEffect(() => {
    const tick = setInterval(() => setClock(Date.now()), 1000),
      activity = () => {
        lastActivity.current = Date.now();
      };
    document.addEventListener("pointerdown", activity);
    document.addEventListener("keydown", activity);
    return () => {
      clearInterval(tick);
      document.removeEventListener("pointerdown", activity);
      document.removeEventListener("keydown", activity);
    };
  }, []);
  function adoptSnapshot(read: PresenceSnapshot) {
    lastProofAt.current = Math.max(lastProofAt.current, read.observedAt);
    queryClient.setQueryData(
      ["field-presence", campaignId, session?.userId],
      read,
    );
  }
  useEffect(() => {
    const read = teamPresence.data;
    if (!read || read.observedAt < lastProofAt.current) return;
    const p = read.presence.find(
      (p) =>
        p.userId === session?.userId &&
        p.id === draft?.leaseId &&
        p.parcelKey === draft?.parcelKey,
    );
    if (p && !draft?.left && !draft?.visitSaved) {
      lastProofAt.current = Math.max(lastProofAt.current, read.observedAt);
      setLease((old) => (old?.expiresAt === p.expiresAt ? old : p));
    } else if (read.observedAt > lastProofAt.current) {
      lastProofAt.current = read.observedAt;
      setLease((old) => (old?.id === draft?.leaseId ? null : old));
    }
  }, [
    teamPresence.data,
    session?.userId,
    draft?.leaseId,
    draft?.parcelKey,
    draft?.left,
    draft?.visitSaved,
  ]);
  useEffect(() => {
    if (!lease?.id || draft?.left || draft?.visitSaved) return;
    let alive = true,
      renewing = false;
    const renew = async () => {
      if (
        renewing ||
        document.visibilityState !== "visible" ||
        Date.now() - lastActivity.current > PRESENCE_IDLE_MS
      )
        return;
      if (lease.expiresAt <= Date.now()) {
        if (alive) setLease(null);
        return;
      }
      renewing = true;
      try {
        const r = await fetchAPI<{ presence: FieldPresence }>(
            "/field-capture/presence",
            {
              method: "PATCH",
              body: JSON.stringify({ campaignId, id: lease.id }),
              signal: AbortSignal.timeout(8000),
            },
          ),
          read = await fetchAPI<PresenceSnapshot>(
            `/field-capture/presence?campaignId=${campaignId}`,
            { signal: AbortSignal.timeout(8000), cache: "no-store" },
          );
        if (
          !read.presence.some(
            (p) =>
              p.id === r.presence.id && p.expiresAt >= r.presence.expiresAt,
          )
        )
          throw new Error("Team activity could not be verified.");
        if (alive) {
          adoptSnapshot(read);
          setLease(r.presence);
        }
      } catch (error) {
        if (alive) {
          if (String(error).includes("410:") || String(error).includes("404:"))
            setLease(null);
          setMessage(
            "Team activity renewal could not be verified. The indicator expires automatically; your draft is safe.",
          );
        }
      } finally {
        renewing = false;
      }
    };
    const timer = setInterval(() => void renew(), 25000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [lease?.id, lease?.expiresAt, campaignId, draft?.left, draft?.visitSaved]);
  const onDirty = useCallback(
    (dirty: boolean) =>
      setDraft((old) =>
        old && old.dirty !== dirty
          ? { ...old, dirty, updatedAt: Date.now() }
          : old,
      ),
    [],
  );
  async function withBusy(task: () => Promise<void>) {
    if (operationBusy.current || blocked) return;
    operationBusy.current = true;
    setBusy(true);
    try {
      await task();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      operationBusy.current = false;
      setBusy(false);
    }
  }
  function closeCard() {
    if (
      blocked ||
      formBlockedNow.current ||
      noteBlockedNow.current ||
      operationBusy.current
    ) {
      setMessage("Stop recording or wait for saving before closing.");
      return;
    }
    setOpen(false);
    setNotesOpen(false);
    setFlagKey(null);
    navigatorRef.current?.holdSelection(!!draftRef.current);
  }
  function clearLocal() {
    noteDiscard.current?.();
    const old = draftRef.current;
    if (old && session)
      try {
        localStorage.removeItem(
          visitDraftKey(
            session.userId,
            campaignId,
            neighborhood.id,
            undefined,
            true,
            old.lat,
            old.lng,
          ),
        );
      } catch {}
    setDraft(null);
    draftRef.current = null;
    verifiedResult.current = null;
    setParcelResult(null);
    setChoices(null);
    setParcelOutlines([]);
    setFormStarted(false);
    setOpen(false);
    setLease(null);
    setConflict(false);
    conflictRef.current = false;
    setSavedDoor(null);
    savedRef.current = null;
    setNotesOpen(false);
    setNotesStarted(false);
    setNotesDirty(false);
    setFlagKey(null);
    navigatorRef.current?.holdSelection(false);
  }
  async function release() {
    const id = leaseRef.current?.id ?? draftRef.current?.leaseId;
    if (id) {
      await fetchAPI("/field-capture/presence", {
        method: "DELETE",
        body: JSON.stringify({ campaignId, id }),
        signal: AbortSignal.timeout(8000),
      });
      const read = await fetchAPI<PresenceSnapshot>(
        `/field-capture/presence?campaignId=${campaignId}`,
        { signal: AbortSignal.timeout(8000), cache: "no-store" },
      );
      if (read.presence.some((p) => p.id === id))
        throw new Error(
          "Activity cleanup could not be verified; your draft is kept.",
        );
      adoptSnapshot(read);
    }
    setLease(null);
  }
  async function lookup(lat: number, lng: number, epoch: number) {
    const controller = new AbortController();
    lookupAbort.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const q = new URLSearchParams({
          lat: String(lat),
          lon: String(lng),
          mode: "tap",
          campaignId: String(campaignId),
        }),
        r = await fetch("/api/parcel-prefill/lookup?" + q, {
          credentials: "include",
          signal: controller.signal,
          cache: "no-store",
        });
      if (!r.ok)
        throw new Error(
          "Parcel lookup failed. Reconnect and tap the roof again.",
        );
      const result = (await r.json()) as ParcelResult;
      if (epoch !== generation.current) return null;
      const candidates =
        result.candidates?.filter(
          (p) => p.confirmationToken && p.lookupMode === "tap",
        ) ?? [];
      if (result.status !== "ok" || !candidates.length)
        throw new Error(
          "No verified parcel/address was found here. Your existing selection is unchanged.",
        );
      return { ...result, candidates };
    } finally {
      clearTimeout(timer);
    }
  }
  async function share(p: ParcelPrefill, lat: number, lng: number) {
    if (!hasCompleteAddress(p.completeAddress)) return null;
    const epoch = generation.current;
    try {
      const old = draftRef.current,
        r = await fetchAPI<{ presence: FieldPresence }>(
          "/field-capture/presence",
          {
            method: "POST",
            body: JSON.stringify({
              campaignId,
              lat,
              lng,
              confirmationToken: p.confirmationToken,
              ...(old?.operationId ? { operationId: old.operationId } : {}),
            }),
            signal: AbortSignal.timeout(8000),
          },
        ),
        read = await fetchAPI<PresenceSnapshot>(
          `/field-capture/presence?campaignId=${campaignId}`,
          { signal: AbortSignal.timeout(8000), cache: "no-store" },
        );
      if (epoch !== generation.current) return null;
      if (
        !read.presence.some(
          (q) =>
            q.id === r.presence.id &&
            q.userId === session?.userId &&
            q.parcelKey === fieldPropertyKey(p),
        )
      )
        throw new Error("Team activity could not be verified.");
      adoptSnapshot(read);
      setLease(r.presence);
      leaseRef.current = r.presence;
      const next = draftRef.current
        ? {
            ...draftRef.current,
            left: false,
            leaseId: r.presence.id,
            operationId: draftRef.current.operationId ?? r.presence.id,
            updatedAt: Date.now(),
          }
        : null;
      draftRef.current = next;
      setDraft(next);
      conflictRef.current = false;
      setConflict(false);
      lastActivity.current = Date.now();
      setMessage("");
      return r.presence;
    } catch (error) {
      if (epoch !== generation.current) return null;
      conflictRef.current = String(error).includes("409:");
      setConflict(conflictRef.current);
      setMessage(
        conflictRef.current
          ? String(error).replace(/^Error: 409: /, "")
          : "Team activity was not shared. Your draft is kept; reconnect and retry.",
      );
      return null;
    }
  }
  async function commit(
    candidate: Candidate,
    restore = false,
    forceNew = false,
  ) {
    let { p, lat, lng } = candidate;
    const property = fieldPropertyKey(p),
      old = draftRef.current;
    if (restore && old?.parcelKey !== property)
      throw new Error(
        "This parcel changed. Your draft was not moved to another home.",
      );
    if (
      !restore &&
      !forceNew &&
      (old?.parcelKey === property || savedRef.current?.key === property)
    ) {
      setAddressPin(null);
      setFlagKey(property);
      setChoices(null);
      return;
    }
    if (!restore) {
      await release();
      clearLocal();
    }
    const existing = (homes.data ?? []).find(
      (h) => homeFieldKey(h) === property,
    );
    if (existing?.lastVisitedAt && !restore && !forceNew) {
      selectSaved(existing);
      setParcelOutlines([p]);
      return;
    }
    let operationId = restore ? old?.operationId : undefined;
    if (!hasCompleteAddress(p.completeAddress) && !operationId)
      operationId = crypto.randomUUID();
    if (restore && !operationId && session)
      try {
        const local = JSON.parse(
          localStorage.getItem(
            visitDraftKey(
              session.userId,
              campaignId,
              neighborhood.id,
              undefined,
              true,
              lat,
              lng,
            ),
          ) || "null",
        );
        if (typeof local?.clientRequestId === "string")
          operationId = local.clientRequestId;
      } catch {}
    const selected: ParcelResult = {
      status: "ok",
      ambiguous: false,
      candidates: [p],
    };
    verifiedResult.current = selected;
    setParcelResult(selected);
    setParcelOutlines([p]);
    setChoices(null);
    setSavedDoor(null);
    const next: ProvisionalDraft = {
      lat,
      lng,
      address: p.completeAddress || "Confirm house number",
      parcelKey: property,
      dirty: restore ? (old?.dirty ?? false) : false,
      left: false,
      leaseId: restore ? old?.leaseId : undefined,
      operationId,
      visitSaved: restore ? old?.visitSaved : false,
      updatedAt: Date.now(),
    };
    draftRef.current = next;
    setDraft(next);
    setFlagKey(property);
    setAddressPin(null);
    if (!restore) setFormKey((v) => v + 1);
    setMessage("");
    navigatorRef.current?.holdSelection(true);
    if (!next.visitSaved) {
      const shared = await share(p, lat, lng);
      if (shared && (shared.lat !== lat || shared.lng !== lng)) {
        const canonical = await lookup(
            shared.lat,
            shared.lng,
            generation.current,
          ),
          match = canonical?.candidates.find(
            (q) => fieldPropertyKey(q) === property,
          );
        if (!match) {
          verifiedResult.current = null;
          throw new Error(
            "Reopen this home to verify the existing active pin before logging.",
          );
        }
        p = match;
        lat = shared.lat;
        lng = shared.lng;
        const current = {
          ...draftRef.current!,
          lat,
          lng,
          address: p.completeAddress,
        };
        draftRef.current = current;
        setDraft(current);
        const anchored: ParcelResult = {
          status: "ok",
          ambiguous: false,
          candidates: [p],
        };
        verifiedResult.current = anchored;
        setParcelResult(anchored);
        setParcelOutlines([p]);
      }
    }
  }
  function selectSaved(h: HomeRecord, showNotes = false, visitId?: number) {
    if (!validGeorgiaPoint(h.latitude, h.longitude)) return;
    const selected: SavedDoor = {
      key: homeFieldKey(h),
      lat: h.latitude!,
      lng: h.longitude!,
      address: h.fullAddress,
      homeId: h.id,
      visitId,
      outcome: h.currentStatus,
    };
    setSavedDoor(selected);
    savedRef.current = selected;
    setAddressPin(null);
    setFlagKey(selected.key);
    if (showNotes) {
      setNotesStarted(true);
      setNotesOpen(true);
    }
    navigatorRef.current?.holdSelection(false);
  }
  async function probe(
    lat: number,
    lng: number,
    restore = false,
    forceNew = false,
  ) {
    if (!validGeorgiaPoint(lat, lng)) {
      setMessage("Choose an actual roof in Georgia. No door selected.");
      return;
    }
    const epoch = ++generation.current;
    if (!restore) setFlagKey(null);
    setMessage("");
    navigatorRef.current?.holdSelection(true);
    const result = await lookup(lat, lng, epoch);
    if (!result) return;
    if (restore) {
      const p = result.candidates.find(
        (p) => fieldPropertyKey(p) === draftRef.current?.parcelKey,
      );
      if (!p)
        throw new Error(
          "This parcel changed. Your draft was not moved to another home.",
        );
      await commit({ p, lat, lng }, true);
      return;
    }
    if (result.ambiguous || result.candidates.length > 1) {
      setChoices({ result, lat, lng });
      setParcelOutlines(result.candidates);
      return;
    }
    const p = result.candidates[0],
      key = fieldPropertyKey(p);
    if (draftRef.current?.parcelKey === key || savedRef.current?.key === key) {
      if (!forceNew) {
        setAddressPin(null);
        setFlagKey(key);
        setChoices(null);
        return;
      }
    }
    if ((draftRef.current?.dirty || notesDirty) && !forceNew) {
      setSwitchTarget({ p, lat, lng });
      return;
    }
    await commit({ p, lat, lng }, false, forceNew);
  }
  function selectRoof(lat: number, lng: number) {
    if (operationBusy.current || blocked) return;
    void withBusy(() => probe(lat, lng));
  }
  async function searchAddress(input: FieldAddressInput) {
    if (operationBusy.current || blocked || formBlockedNow.current || noteBlockedNow.current) return;
    operationBusy.current = true;
    setBusy(true);
    const epoch = ++generation.current;
    lookupAbort.current?.abort();
    const controller = new AbortController();
    lookupAbort.current = controller;
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await fetchAPI<FieldAddressLocation>("/field-capture/address-location", {
        method: "POST", body: JSON.stringify({ campaignId, ...input }), signal: controller.signal,
      });
      if (epoch !== generation.current) return;
      if (!validGeorgiaPoint(result.latitude, result.longitude)) throw new Error("No valid Georgia map location was returned. Your draft is unchanged.");
      // One local preview, never a roof proof, lease or visit. Replace this
      // slot on each successful lookup; failures preserve the previous pin.
      setAddressPin(result);
      setFlagKey(null);
      navigatorRef.current?.showAddress({ lat: result.latitude, lng: result.longitude });
      return result.matchedAddress;
    } finally {
      clearTimeout(timer);
      operationBusy.current = false;
      setBusy(false);
    }
  }
  async function openLogger() {
    if (
      operationBusy.current ||
      blocked ||
      conflict ||
      homes.isError ||
      !draftRef.current
    )
      return;
    await withBusy(async () => {
      const old = draftRef.current!;
      if (!verifiedResult.current) await probe(old.lat, old.lng, true);
      if (!draftRef.current || !verifiedResult.current || conflictRef.current)
        return;
      if (
        !draftRef.current.visitSaved &&
        (!leaseRef.current || leaseRef.current.expiresAt <= Date.now())
      )
        await share(
          verifiedResult.current.candidates[0],
          draftRef.current.lat,
          draftRef.current.lng,
        );
      if (
        conflictRef.current ||
        (!draftRef.current.visitSaved &&
          hasCompleteAddress(
            verifiedResult.current.candidates[0].completeAddress,
          ) &&
          !draftRef.current.operationId)
      )
        return;
      setFormStarted(true);
      setOpen(true);
      setFlagKey(null);
      navigatorRef.current?.holdSelection(true);
      lastActivity.current = Date.now();
    });
  }
  async function selectExisting(
    home: HomeRecord,
    showNotes: boolean,
    newVisit: boolean,
  ) {
    if (operationBusy.current || blocked) return;
    const key = homeFieldKey(home);
    if (
      (notesDirty && newVisit) ||
      ((draftRef.current?.dirty || notesDirty) &&
        key !== (draftRef.current?.parcelKey ?? savedRef.current?.key))
    ) {
      setSwitchTarget({ home, notes: showNotes, newVisit });
      return;
    }
    await withBusy(async () => {
      if (newVisit) {
        await probe(home.latitude!, home.longitude!, false, true);
        if (draftRef.current) {
          setFormStarted(true);
          setOpen(true);
          setFlagKey(null);
        }
        return;
      }
      if (draftRef.current?.parcelKey === key && !draftRef.current.visitSaved) {
        setFlagKey(key);
        return;
      }
      if (savedRef.current?.key === key) {
        if (showNotes) {
          setNotesStarted(true);
          setNotesOpen(true);
          setFlagKey(null);
        } else setFlagKey(key);
        return;
      }
      await release();
      clearLocal();
      selectSaved(home, showNotes);
    });
  }
  async function discardAndSwitch() {
    const target = switchTarget;
    if (!target || operationBusy.current || blocked) return;
    setSwitchTarget(null);
    await withBusy(async () => {
      await release();
      clearLocal();
      if (target === "discard") return;
      if ("home" in target) {
        if (target.newVisit) {
          await probe(
            target.home.latitude!,
            target.home.longitude!,
            false,
            true,
          );
          setFormStarted(true);
          setOpen(true);
          setFlagKey(null);
        } else selectSaved(target.home, target.notes);
        return;
      }
      await commit(target);
    });
  }
  const onSaved = useCallback(
    (id: number, visit?: HomeVisit) => {
      const current = draftRef.current;
      if (!current || !visit?.homeId) return;
      const p = verifiedResult.current?.candidates[0];
      const selected: SavedDoor = {
        key: p
          ? fieldPropertyKey(p, visit.streetAddress ?? current.address)
          : current.parcelKey,
        lat: current.lat,
        lng: current.lng,
        address: visit.streetAddress ?? current.address,
        homeId: visit.homeId,
        visitId: id,
        outcome: visit.outcome,
      };
      setSavedDoor(selected);
      savedRef.current = selected;
      setLease(null);
      leaseRef.current = null;
      const next = {
        ...current,
        visitSaved: true,
        left: true,
        leaseId: undefined,
        updatedAt: Date.now(),
      };
      setDraft(next);
      draftRef.current = next;
      void teamPresence.refetch();
    },
    [teamPresence.refetch],
  );
  const onCompleted = useCallback(() => {
    setOpen(false);
    setFormStarted(false);
    setDraft(null);
    draftRef.current = null;
    setFlagKey(savedRef.current?.key ?? null);
    setChoices(null);
    setParcelOutlines([]);
    navigatorRef.current?.holdSelection(false);
  }, []);
  const beforeSave = useCallback(async () => {
    const current = draftRef.current;
    if (!current || current.visitSaved) return;
    const p = verifiedResult.current?.candidates[0];
    if (!p) throw new Error("Confirm this address again before saving.");
    if (!hasCompleteAddress(p.completeAddress)) return;
    if (!leaseRef.current || leaseRef.current.expiresAt <= Date.now()) {
      const shared = await share(p, current.lat, current.lng);
      if (!shared)
        throw new Error(
          "Reconnect to team activity before saving. Your draft is kept.",
        );
    }
  }, [campaignId, session?.userId]);
  const savedFocus = savedDoor
    ? {
        key: savedDoor.key,
        lat: savedDoor.lat,
        lng: savedDoor.lng,
        address: savedDoor.address,
        homeId: savedDoor.homeId,
        status: savedDoor.outcome,
        active: false,
        kind: "saved" as const,
        action: draft?.visitSaved ? "Open visit" : "Add note",
        secondary:
          !draft &&
          savedDoor.outcome !== "book" &&
          savedDoor.outcome !== "booked"
            ? "Log another visit"
            : undefined,
      }
    : null;
  const draftFocus =
    draft && !draft.visitSaved
      ? {
          key: draft.parcelKey,
          lat: draft.lat,
          lng: draft.lng,
          address: draft.address,
          active,
          status: "unvisited",
          kind: "provisional" as const,
          action: conflict ? undefined : "Open visit",
          cleanup: true,
        }
      : null;
  const visiblePresence = (teamPresence.data?.presence ?? []).filter(
    (p) =>
      p.expiresAt > clock &&
      !(p.userId === session?.userId && p.parcelKey === draft?.parcelKey),
  );
  if (active && lease) visiblePresence.push(lease);
  const pins = fieldPins(
    homes.data ?? [],
    visiblePresence,
    draftFocus ?? savedFocus,
    flagKey,
    clock,
  );
  const addressPreview = addressFieldPin(addressPin, pins);
  if (addressPreview) pins.push({ ...addressPreview, flagOpen: flagKey === addressPreview.key });
  function pinAction(
    pin: FieldPin,
    intent: "primary" | "secondary" | "cleanup",
  ) {
    if (operationBusy.current || blocked) return;
    if (pin.kind === "address") {
      // Clear only this preview so its 44px marker cannot intercept the next
      // real roof tap. Never discard/release an existing dirty door or audio.
      setAddressPin(null);
      setFlagKey(null);
      setMessage(intent === "primary" ? "Tap the actual roof to confirm this door. Your existing draft is kept; no visit has been saved." : "");
      return;
    }
    if (intent === "cleanup") {
      setSwitchTarget("discard");
      return;
    }
    if (
      pin.key === draftRef.current?.parcelKey &&
      (!draftRef.current.visitSaved ||
        (intent === "primary" && draftRef.current.visitSaved))
    ) {
      void openLogger();
      return;
    }
    const home = (homes.data ?? []).find((h) => h.id === pin.homeId);
    if (home) {
      void selectExisting(home, intent === "primary", intent === "secondary");
      return;
    }
    if (savedRef.current?.key === pin.key) {
      if (intent === "primary") {
        setNotesStarted(true);
        setNotesOpen(true);
        setFlagKey(null);
      } else
        void withBusy(async () => {
          await probe(pin.lat, pin.lng, false, true);
          setFormStarted(true);
          setOpen(true);
          setFlagKey(null);
        });
    }
  }
  const origin = initialFallback.current ?? { lat: 0, lng: 0 };
  return (
    <div
      className="fixed inset-0 z-40 flex flex-col gap-2 bg-white p-2"
      aria-label="Georgia field capture map"
    >
      <header className="flex items-center justify-between gap-2">
        <strong>Georgia Field</strong>
        <Link
          href={`/my-zone?campaignId=${campaignId}&view=zones`}
          className="min-h-11 p-2 text-sm"
        >
          My zones
        </Link>
        <Link
          href={`/calendar?campaignId=${campaignId}`}
          className={`min-h-11 p-2 text-sm ${attention.data?.overdue || attention.data?.late || attention.isError ? "font-semibold text-rose-700" : ""}`}
        >
          Calendar{calendarBadge ? ` · ${calendarBadge}` : " / Back"}
        </Link>
      </header>
      {readiness.data?.writePaused && (
        <p role="status" className="text-xs text-amber-900">
          {readiness.data.preflightAllowed
            ? "Supervised phone preflight is temporarily enabled for your account only. Normal capture remains paused."
            : "Setup only — field capture remains paused pending phone acceptance."}
        </p>
      )}
      {session?.role === "manager" && (
        <Link
          href="/pilot-setup"
          className="text-xs text-emerald-800 underline"
        >
          Pilot accounts / campaign selection
        </Link>
      )}
      {busy && (
        <p role="status" className="text-xs">
          Finding address...
        </p>
      )}
      {message && (
        <p role="status" className="text-xs">
          {message}
        </p>
      )}
      {teamPresence.isError && (
        <p role="status" className="text-xs text-amber-800">
          Team activity unavailable. Saved visits and your draft are unchanged.
        </p>
      )}
      {campaignArea && (
        <Button
          variant="outline"
          onClick={() => {
            setFlagKey(null);
            navigatorRef.current?.showCampaignArea(campaignArea);
          }}
        >
          Show Georgia campaign area
        </Button>
      )}
      <FieldAddressSearch disabled={busy || blocked || open || notesOpen} onSearch={searchAddress} />
      {homes.isError ? (
        <p role="alert">
          Could not verify saved pins. Reconnect and reload before logging.
        </p>
      ) : navigation.camera ? (
        <NeighborhoodDetailMap
          nb={neighborhood}
          homes={homes.data ?? NO_HOMES}
          campaignId={campaignId}
          centerLat={origin.lat}
          centerLng={origin.lng}
          hull={null}
          zoneColor={null}
          expanded
          parcelOutlines={parcelOutlines}
          fieldNavigation={navigation}
          selectionBusy={busy || blocked}
          unifiedFieldPins={pins}
          onFieldPinToggle={(p) => {
            if (blocked) return;
            setFlagKey((old) => (old === p.key ? null : p.key));
          }}
          onFieldPinAction={pinAction}
          onFieldInteraction={(holding) => {
            setFlagKey(null);
            navigatorRef.current?.pause(holding);
          }}
          onFieldInteractionEnd={() => navigatorRef.current?.endInteraction()}
          onFieldRecenter={() => {
            setFlagKey(null);
            navigatorRef.current?.recenter();
          }}
          onMapClick={selectRoof}
        />
      ) : (
        <div className="flex-1 rounded bg-slate-50 p-4">
          <p role="status">{navigation.notice}</p>
          <Button
            variant="outline"
            onClick={() => navigatorRef.current?.recenter()}
          >
            Recenter and retry GPS
          </Button>
          <p className="mt-2 text-xs">
            No default statewide view or invented campaign center is used.
          </p>
        </div>
      )}
      {choices && (
        <section
          aria-label="Choose provisional property"
          className="rounded border bg-white p-2"
        >
          <p>Choose the property</p>
          {choices.result.candidates.map((p) => (
            <Button
              key={fieldPropertyKey(p)}
              variant="outline"
              className="my-1 h-auto min-h-11 w-full whitespace-normal"
              disabled={busy}
              onClick={() =>
                void withBusy(async () => {
                  const next = { p, lat: choices.lat, lng: choices.lng },
                    key = fieldPropertyKey(p);
                  if (
                    (draftRef.current?.dirty || notesDirty) &&
                    key !==
                      (draftRef.current?.parcelKey ?? savedRef.current?.key)
                  ) {
                    setChoices(null);
                    setSwitchTarget(next);
                    return;
                  }
                  await commit(next);
                })
              }
            >
              {p.completeAddress || "Confirm house number"}
            </Button>
          ))}
        </section>
      )}
      <p className="text-xs">
        {(homes.data ?? []).filter((h) => h.lastVisitedAt).length} saved homes ·
        Team-shared status pins.
      </p>
      <small
        data-field-build={FIELD_BUILD.id}
        data-field-build-time={FIELD_BUILD.timestamp}
        title={FIELD_BUILD.id}
        className="self-end text-[10px] text-slate-500"
      >
        {FIELD_BUILD.version} · {FIELD_BUILD_DISPLAY_TIMESTAMP}
      </small>
      <VisitSheet
        open={open && !!draft && !!parcelResult}
        keepMounted={formStarted && !!draft}
        closeDisabled={blocked || busy}
        onClose={closeCard}
        title="Log Visit"
      >
        {formStarted && draft && parcelResult && (
          <VisitLogForm
            key={formKey}
            neighborhoodId={neighborhood.id}
            campaignId={campaignId}
            initialAddress={draft.address}
            initialLat={draft.lat}
            initialLng={draft.lng}
            fieldCapture
            parcelMode="tap"
            initialParcelResult={parcelResult}
            requireRoofParcel
            autoSaveQuick
            operationId={draft.operationId}
            beforeSave={beforeSave}
            readOnly={conflict}
            onParcelOutlines={setParcelOutlines}
            onDraftDirtyChange={onDirty}
            onPauseBlockedChange={formBlocked}
            onVisitSaved={onSaved}
            onVisitCompleted={onCompleted}
            onCancel={closeCard}
            onNotThisHouse={() => {
              if (blocked) return;
              closeCard();
              setSwitchTarget("discard");
            }}
            onDone={closeCard}
          />
        )}
      </VisitSheet>
      <VisitSheet
        open={notesOpen && !!savedDoor}
        keepMounted={notesStarted && !!savedDoor}
        closeDisabled={blocked || busy}
        onClose={closeCard}
        title="Add note"
      >
        {notesStarted && savedDoor && (
          <FieldHomeNotes
            key={`${savedDoor.homeId}:${savedDoor.visitId ?? "latest"}`}
            campaignId={campaignId}
            homeId={savedDoor.homeId}
            visitId={savedDoor.visitId}
            onBlocked={noteBlocked}
            onDirty={setNotesDirty}
            registerDiscard={registerNoteDiscard}
          />
        )}
      </VisitSheet>
      <VisitSheet
        open={!!switchTarget}
        closeDisabled={busy || blocked}
        onClose={() => setSwitchTarget(null)}
        title="Keep this draft?"
      >
        <p className="mb-3 text-sm">
          {draft?.visitSaved
            ? "The visit is already saved. Discard clears only unfinished local information."
            : "Your unfinished information belongs to this home."}{" "}
          Unsaved recordings are deleted only if you explicitly discard.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setSwitchTarget(null)}>
            Keep draft
          </Button>
          <Button
            disabled={busy || blocked}
            onClick={() => void discardAndSwitch()}
          >
            {switchTarget === "discard"
              ? "Discard draft"
              : "Discard and switch"}
          </Button>
        </div>
      </VisitSheet>
    </div>
  );
}
