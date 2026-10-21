import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { NeighborhoodDetailMap } from "@/pages/neighborhood-detail";
import { STATUS_META, formatDateTime } from "@/pages/rep-board";

/** The rep's existing map/assignment data without capture, GPS or draft effects. */
export default function RepPreviewField({
  campaignId,
}: {
  campaignId?: number;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const homes = useQuery({
    queryKey: ["preview-homes", campaignId],
    queryFn: () => api.getHomes({ campaignId }),
    enabled: !!campaignId,
  });
  const zones = useQuery({
    queryKey: ["preview-zones"],
    queryFn: api.getMyZones,
  });
  const tint = useQuery({
    queryKey: ["preview-tint", campaignId],
    queryFn: () => api.getMyZoneHomes(campaignId!),
    enabled: !!campaignId,
  });
  const firstHome = homes.data?.find(
    (home) => home.latitude !== null && home.longitude !== null,
  );
  const neighborhood = useQuery({
    queryKey: ["preview-neighborhood", firstHome?.neighborhoodId, campaignId],
    queryFn: () => api.getNeighborhood(firstHome!.neighborhoodId, campaignId),
    enabled: !!firstHome,
  });
  const detail = useQuery({
    queryKey: ["preview-home-detail", selectedId, campaignId],
    queryFn: () => api.getHome(selectedId!, campaignId),
    enabled: selectedId !== null,
  });
  if (!campaignId) return <p>No active campaign assigned to this rep.</p>;
  if (homes.isPending || zones.isPending || tint.isPending)
    return <p role="status">Loading the rep's assigned territory…</p>;
  if (homes.isError || zones.isError || tint.isError)
    return (
      <p role="alert">
        The rep's assignments could not be verified. No manager-wide territory
        is shown.
      </p>
    );
  const rows = homes.data ?? [];
  const assignedZones =
    zones.data?.zones.filter((zone) => zone.blitzCampaignId === campaignId) ??
    [];
  return (
    <section className="space-y-5" aria-label="Rep field preview">
      <div>
        <h1 className="text-xl font-bold">Field · Rep portal preview</h1>
        <p className="mt-1 text-sm text-slate-600">
          The same territory visibility as this rep. Review saved doors and
          assignments; capture, GPS tracking and private drafts are not opened
          in preview.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {assignedZones.map((zone) => (
          <span
            key={zone.id}
            className="rounded-full border bg-white px-3 py-1 text-sm"
          >
            <span style={{ color: zone.color ?? undefined }}>● </span>
            {zone.name}
          </span>
        ))}
        {!assignedZones.length && (
          <p className="text-sm text-slate-500">No named zones assigned.</p>
        )}
      </div>
      {firstHome && neighborhood.data && (
        <NeighborhoodDetailMap
          nb={neighborhood.data}
          homes={rows}
          campaignId={campaignId}
          centerLat={firstHome.latitude!}
          centerLng={firstHome.longitude!}
          hull={null}
          zoneColor={null}
          zoneTint={tint.data}
          onHomeClick={(target) => setSelectedId(target.homeId)}
        />
      )}
      {neighborhood.isError && (
        <p role="alert">
          Map details are unavailable. Saved doors remain listed below.
        </p>
      )}
      <label className="block text-sm font-medium">
        Find a visible door
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="mt-1 block w-full rounded-md border bg-white p-2"
        />
      </label>
      {rows.length === 0 && (
        <p>No visible doors saved or assigned for this rep in this campaign.</p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {rows
          .filter((home) =>
            home.displayAddress.toLowerCase().includes(search.toLowerCase()),
          )
          .map((home) => (
            <button
              key={home.id}
              type="button"
              onClick={() => setSelectedId(home.id)}
              className="rounded-lg border bg-white p-3 text-left hover:border-emerald-400"
            >
              <strong className="block">{home.displayAddress}</strong>
              <span className="text-xs text-slate-600">
                {STATUS_META[home.currentStatus]?.label ?? home.currentStatus} ·{" "}
                {home.neighborhoodName}
              </span>
              {home.lastVisitedAt && (
                <span className="mt-1 block text-xs text-slate-500">
                  Last visit: {formatDateTime(home.lastVisitedAt)}
                </span>
              )}
            </button>
          ))}
      </div>
      {selectedId !== null && (
        <section
          className="space-y-3 rounded-lg border border-emerald-200 bg-white p-4"
          aria-label="Read-only door details"
        >
          <div className="flex justify-between gap-2">
            <h2 className="font-semibold">
              {detail.data?.displayAddress ?? "Door details"}
            </h2>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="text-sm text-emerald-800 underline"
            >
              Close details
            </button>
          </div>
          {detail.isPending ? (
            <p role="status">Loading details…</p>
          ) : detail.isError ? (
            <p role="alert">This door is unavailable to the rep.</p>
          ) : (
            detail.data && (
              <>
                <p className="text-sm">
                  {detail.data.contactName || "No contact name recorded"}
                </p>
                {detail.data.visits.map((visit) => (
                  <article
                    key={visit.id}
                    className="rounded border p-3 text-sm"
                  >
                    <p className="font-medium">
                      {visit.outcome.replace(/_/g, " ")} ·{" "}
                      {formatDateTime(visit.visitedAt)}
                    </p>
                    {visit.notes && (
                      <p className="mt-1 whitespace-pre-wrap text-slate-600">
                        {visit.notes}
                      </p>
                    )}
                  </article>
                ))}
              </>
            )
          )}
        </section>
      )}
    </section>
  );
}
