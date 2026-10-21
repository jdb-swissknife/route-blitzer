import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, History, RefreshCw, Users } from "lucide-react";
import { api, type CanonicalTeamMember, type TeamMembershipStatus } from "@/lib/api";
import { useSession } from "@/lib/use-session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

const statusCopy: Record<TeamMembershipStatus, { label: string; className: string; description: string }> = {
  active: {
    label: "Active",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    description: "Eligible for new campaign work and routes.",
  },
  paused: {
    label: "Paused",
    className: "border-amber-200 bg-amber-50 text-amber-800",
    description: "Read-only sabbatical; historical work remains visible.",
  },
  deactivated: {
    label: "Deactivated",
    className: "border-slate-300 bg-slate-100 text-slate-600",
    description: "Historical only; cannot sign in or receive assignments.",
  },
};

function memberName(member: CanonicalTeamMember): string {
  return [member.firstName, member.lastName].filter(Boolean).join(" ") || member.username;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function legacyMemberToRosterMember(user: {
  id: number;
  username: string;
  firstName: string | null;
  lastName: string | null;
  role: "manager" | "rep";
  lastLoginAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
}): CanonicalTeamMember {
  return {
    id: user.id,
    teamId: 0,
    userId: user.id,
    role: user.role,
    status: user.deactivatedAt ? "deactivated" : "active",
    hiredAt: user.createdAt,
    statusChangedAt: user.deactivatedAt ?? user.createdAt,
    pausedAt: null,
    deactivatedAt: user.deactivatedAt,
    statusReason: user.deactivatedAt ? "Legacy account is deactivated" : "Legacy account status",
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    lastLoginAt: user.lastLoginAt,
  };
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>Roster unavailable</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>{message}</span>
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="mr-1.5 h-4 w-4" /> Retry
        </Button>
      </AlertDescription>
    </Alert>
  );
}

export default function TeamRosterPage() {
  const { session } = useSession();
  const queryClient = useQueryClient();
  const [changeTarget, setChangeTarget] = useState<{ member: CanonicalTeamMember; status: TeamMembershipStatus } | null>(null);
  const [reason, setReason] = useState("");

  const teamQuery = useQuery({
    queryKey: ["canonical-team"],
    queryFn: api.getCurrentTeam,
    enabled: session?.role === "manager",
  });
  const teamId = teamQuery.data?.team.id;
  const membersQuery = useQuery({
    queryKey: ["canonical-team-members", teamId],
    queryFn: () => api.getCanonicalTeamMembers(teamId!),
    enabled: session?.role === "manager" && teamId !== undefined,
  });
  const legacyQuery = useQuery({
    queryKey: ["legacy-team-roster"],
    queryFn: api.getTeamData,
    enabled: session?.role === "manager" && (teamQuery.isError || membersQuery.isError),
  });

  const canonicalAvailable = teamId !== undefined && membersQuery.data !== undefined;
  const members = canonicalAvailable
    ? membersQuery.data.members
    : (legacyQuery.data?.users ?? []).map(legacyMemberToRosterMember);
  const counts = useMemo(() => ({
    active: members.filter((member) => member.status === "active").length,
    paused: members.filter((member) => member.status === "paused").length,
    deactivated: members.filter((member) => member.status === "deactivated").length,
  }), [members]);

  const statusMutation = useMutation({
    mutationFn: () => {
      if (!teamId || !changeTarget) throw new Error("Team context is unavailable");
      return api.updateCanonicalTeamMember(teamId, changeTarget.member.id, {
        status: changeTarget.status,
        reason: reason.trim() || undefined,
      });
    },
    onSuccess: (result) => {
      queryClient.setQueryData(["canonical-team-members", teamId], (current: { members: CanonicalTeamMember[] } | undefined) =>
        current ? { members: current.members.map((member) => member.id === result.member.id ? result.member : member) } : current,
      );
      void queryClient.invalidateQueries({ queryKey: ["canonical-team-members", teamId] });
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      toast.success(`${memberName(result.member)} is now ${statusCopy[result.member.status].label.toLowerCase()}`);
      setChangeTarget(null);
      setReason("");
    },
    onError: (error: Error) => toast.error(error.message || "Roster update failed"),
  });

  if (session?.role !== "manager") {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Manager access required</AlertTitle>
        <AlertDescription>The canonical roster is only available to managers and leaders.</AlertDescription>
      </Alert>
    );
  }

  if (teamQuery.isLoading || membersQuery.isLoading || legacyQuery.isLoading) {
    return <div className="space-y-4"><Skeleton className="h-28 w-full" /><Skeleton className="h-72 w-full" /></div>;
  }

  if ((teamQuery.error && legacyQuery.error) || (membersQuery.error && legacyQuery.error)) {
    return <ErrorState message={String(teamQuery.error ?? membersQuery.error ?? legacyQuery.error)} onRetry={() => { void teamQuery.refetch(); void membersQuery.refetch(); void legacyQuery.refetch(); }} />;
  }

  const openStatusConfirmation = (member: CanonicalTeamMember, status: TeamMembershipStatus) => {
    if (status === member.status) return;
    setReason("");
    setChangeTarget({ member, status });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500"><Users className="h-4 w-4" /> {teamQuery.data?.team.name ?? "Legacy account roster"}</div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{canonicalAvailable ? "Canonical Team Roster" : "Team Roster"}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">{canonicalAvailable ? `Workspace #${teamQuery.data?.team.workspaceId} · employment status is separate from campaign participation.` : "Legacy-compatible view · account roles and deactivated state are shown without inventing canonical team membership."}</p>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Roster counts">
          {(Object.keys(statusCopy) as TeamMembershipStatus[]).map((status) => <Badge key={status} variant="outline" className={statusCopy[status].className}>{statusCopy[status].label}: {counts[status]}</Badge>)}
        </div>
      </div>

      {!canonicalAvailable && legacyQuery.data && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Canonical team management is not migrated</AlertTitle>
          <AlertDescription>Showing the legacy user roster. Invite, role, pause, and reactivation controls remain unavailable until the canonical team tables are applied; existing operational and historical records are preserved.</AlertDescription>
        </Alert>
      )}

      {members.length === 0 ? (
        <Card className="border-dashed p-10 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 font-semibold text-slate-700">No canonical members yet</h2>
          <p className="mt-1 text-sm text-slate-500">Invite or backfill team members before creating a campaign.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Everyone on {teamQuery.data?.team.name ?? "the legacy roster"}</h2>
            <p className="mt-0.5 text-xs text-slate-500">Paused and deactivated members remain visible for history but are not eligible for new campaign selection.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400"><th className="px-4 py-3 font-medium">Member</th><th className="px-4 py-3 font-medium">Role</th><th className="px-4 py-3 font-medium">Roster status</th><th className="px-4 py-3 font-medium">Status detail</th><th className="px-4 py-3 font-medium">Change</th></tr></thead>
              <tbody>
                {members.map((member) => {
                  const status = statusCopy[member.status];
                  const isSelf = member.userId === session.userId;
                  return <tr key={member.id} className={`border-b border-slate-50 last:border-0 ${member.status === "deactivated" ? "bg-slate-50" : ""}`}>
                    <td className="px-4 py-4"><div className="font-medium text-slate-900">{memberName(member)} {isSelf && <span className="text-xs font-normal text-slate-400">(you)</span>}</div><div className="text-xs text-slate-500">@{member.username}</div>{canonicalAvailable && member.role === "rep" && member.status !== "deactivated" && <a href={`/rep-preview/${member.userId}/my-zone`} target="_blank" rel="noopener noreferrer" aria-label={`View rep portal for ${memberName(member)}`} className="mt-2 inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">View rep portal ↗</a>}</td>
                    <td className="px-4 py-4"><Badge variant="outline" className={member.role === "leader" ? "border-violet-200 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600"}>{member.role}</Badge></td>
                    <td className="px-4 py-4"><Badge variant="outline" className={status.className}>{status.label}</Badge><div className="mt-1 text-xs text-slate-400">{status.description}</div></td>
                    <td className="px-4 py-4 text-xs text-slate-500"><div>{member.statusReason || "No reason recorded"}</div><div className="mt-1">Changed {formatDate(member.statusChangedAt)}</div>{member.lastLoginAt && <div>Last login {formatDate(member.lastLoginAt)}</div>}</td>
                    <td className="px-4 py-4">{!canonicalAvailable ? <span className="text-xs text-slate-400">Migration required</span> : isSelf && member.status !== "deactivated" ? <span className="text-xs text-slate-400">Your account</span> : <select aria-label={`Change status for ${memberName(member)}`} value={member.status} onChange={(event) => openStatusConfirmation(member, event.target.value as TeamMembershipStatus)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700" disabled={statusMutation.isPending}><option value="active">Active</option><option value="paused">Paused</option><option value="deactivated">Deactivated</option></select>}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-start gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500"><History className="mt-0.5 h-4 w-4 shrink-0" /> Status changes preserve campaign, route, visit, and coaching history. A paused member can be reactivated later.</div>
        </Card>
      )}

      <AlertDialog open={changeTarget !== null} onOpenChange={(open) => { if (!open) { setChangeTarget(null); setReason(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Change roster status?</AlertDialogTitle><AlertDialogDescription>{changeTarget && <>{memberName(changeTarget.member)} will become <strong>{statusCopy[changeTarget.status].label}</strong>. {statusCopy[changeTarget.status].description} This is a consequential roster change and the server will enforce its authorization.</>}</AlertDialogDescription></AlertDialogHeader>
          <div className="space-y-1.5"><label htmlFor="roster-status-reason" className="text-sm font-medium text-slate-700">Reason <span className="font-normal text-slate-400">(optional)</span></label><Input id="roster-status-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} placeholder="Approved leave, returned to team, ..." /></div>
          <AlertDialogFooter><AlertDialogCancel disabled={statusMutation.isPending}>Cancel</AlertDialogCancel><AlertDialogAction disabled={statusMutation.isPending} onClick={(event) => { event.preventDefault(); statusMutation.mutate(); }} className={changeTarget?.status === "active" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-slate-700 hover:bg-slate-800"}>{statusMutation.isPending ? "Saving…" : <><CheckCircle2 className="mr-1.5 h-4 w-4" /> Confirm status change</>}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
