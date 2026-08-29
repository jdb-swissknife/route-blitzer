import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { api, type ManagerSummary, type TeamData, type TeamUser, type PendingInvite } from "@/lib/api";
import { useSession } from "@/lib/use-session";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  BarChart3,
  TrendingUp,
  PhoneCall,
  CalendarClock,
  AlertTriangle,
  MapPin,
  CheckCircle2,
  Clock,
  Users,
  Copy,
  Check,
  UserPlus,
  RefreshCw,
  Trash2,
  PowerOff,
  Power,
  DollarSign,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Never";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatRelativeDate(value: string | null | undefined): string {
  if (!value) return "Expired";
  const date = new Date(value);
  const now = new Date();
  const diff = date.getTime() - now.getTime();
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
  if (days < 0) return "Expired";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

// ---------------------------------------------------------------------------
// CopyButton
// ---------------------------------------------------------------------------

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <button
      onClick={handleCopy}
      title={`Copy ${label ?? "text"}`}
      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-mono text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 transition-colors"
    >
      {copied ? (
        <Check className="h-3 w-3 text-emerald-600" />
      ) : (
        <Copy className="h-3 w-3" />
      )}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

// ---------------------------------------------------------------------------
// InviteModal
// ---------------------------------------------------------------------------

interface InviteModalProps {
  open: boolean;
  onClose: () => void;
  onInviteCreated: () => void;
  activeManagerCount: number;
}

interface InviteResult {
  inviteId: number;
  username: string;
  email: string;
  shortCode: string;
  token: string;
  expiresAt: string;
}

function InviteModal({ open, onClose, onInviteCreated, activeManagerCount }: InviteModalProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"rep" | "manager">("rep");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InviteResult | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const atManagerCap = activeManagerCount >= 2;

  // Reset form when modal opens/closes
  useEffect(() => {
    if (!open) {
      setFirstName("");
      setLastName("");
      setEmail("");
      setRole("rep");
      setError(null);
      setResult(null);
      setIsSubmitting(false);
    } else {
      // When modal opens, reset role to rep if manager cap is hit
      if (atManagerCap && role === "manager") {
        setRole("rep");
      }
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await api.createInvite({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        role,
      });
      setResult(res);
      onInviteCreated();
    } catch (err) {
      if (err instanceof Error) {
        // Surface 409 from backend (manager cap)
        if (err.message.includes("409") || err.message.toLowerCase().includes("maximum 2 managers")) {
          setError("Maximum 2 managers. Deactivate an existing manager first.");
        } else {
          setError(err.message);
        }
      } else {
        setError("Failed to create invite");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDone = () => {
    onClose();
    // Force a full refresh of team data
    onInviteCreated();
  };

  const BASE_URL = window.location.origin;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Invite a team member</DialogTitle>
          <DialogDescription>
            Create a one-time invite link for a rep or manager.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          // Invite created panel
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Invite created for{" "}
                <span className="font-semibold">
                  {result.username}
                </span>
              </p>
            </div>
            <p className="text-xs text-emerald-700">Invite contact: {result.email}</p>

            <div className="space-y-3">
              <div>
                <Label className="text-xs text-slate-500 uppercase tracking-wide">
                  Username
                </Label>
                <div className="mt-1 flex items-center gap-2">
                  <code className="flex-1 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono text-slate-800">
                    {result.username}
                  </code>
                  <CopyButton text={result.username} label="username" />
                </div>
              </div>

              <div>
                <Label className="text-xs text-slate-500 uppercase tracking-wide">
                  Short Code
                </Label>
                <div className="mt-1 flex items-center gap-2">
                  <code className="flex-1 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-2xl font-mono font-bold tracking-widest text-slate-900 text-center">
                    {result.shortCode}
                  </code>
                  <CopyButton text={result.shortCode} label="short code" />
                </div>
              </div>

              <div>
                <Label className="text-xs text-slate-500 uppercase tracking-wide">
                  Redeem URL
                </Label>
                <div className="mt-1 flex items-center gap-2">
                  <code className="flex-1 break-all rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-700">
                    {BASE_URL}/invite/{result.token}
                  </code>
                  <CopyButton
                    text={`${BASE_URL}/invite/${result.token}`}
                    label="redeem URL"
                  />
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              This code expires in 7 days. Share it securely with{" "}
              {result.username}.
            </p>

            <DialogFooter>
              <Button onClick={handleDone} className="w-full">
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          // Invite form
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="invite-firstname">First name</Label>
                <Input
                  id="invite-firstname"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Bob"
                  maxLength={64}
                  required
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-lastname">Last name</Label>
                <Input
                  id="invite-lastname"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Smith"
                  maxLength={64}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rep@example.com"
                maxLength={254}
                required
                autoComplete="email"
              />
              <p className="text-xs text-slate-500">Saved with the invite so the manager knows who it is for. The secure URL is still copied or sent manually.</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-role">Role</Label>
              <Select
                value={role}
                onValueChange={(v) => setRole(v as "rep" | "manager")}
              >
                <SelectTrigger id="invite-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="rep">Rep</SelectItem>
                  <SelectItem
                    value="manager"
                    disabled={atManagerCap}
                    className={atManagerCap ? "text-slate-400" : ""}
                  >
                    Manager{atManagerCap ? " (cap reached)" : ""}
                  </SelectItem>
                </SelectContent>
              </Select>
              {atManagerCap && role === "rep" && (
                <p className="text-xs text-amber-600 mt-1">
                  2 managers active. Deactivate one to invite another manager.
                </p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="submit"
                disabled={isSubmitting || !firstName.trim() || !lastName.trim() || !email.trim()}
                className="w-full"
              >
                {isSubmitting ? "Creating..." : "Create invite"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// TeamSection
// ---------------------------------------------------------------------------

function TeamSection({ currentUserId }: { currentUserId: number }) {
  const qc = useQueryClient();
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<TeamUser | null>(null);
  const [deactivateLoading, setDeactivateLoading] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["team-data"],
    queryFn: () => api.getTeamData(),
  });

  const users: TeamUser[] = data?.users ?? [];
  const invites: PendingInvite[] = data?.pendingInvites ?? [];
  const activeManagerCount = users.filter((u) => !u.deactivatedAt && u.role === "manager").length;

  // Revalidate manager summary when team changes (rep filter dropdown reflects active reps)
  useEffect(() => {
    if (data) {
      void qc.invalidateQueries({ queryKey: ["manager-summary"] });
    }
  }, [data, qc]);

  // Resend mutation
  const resendMutation = useMutation({
    mutationFn: (inviteId: number) => api.resendInvite(inviteId),
    onSuccess: () => {
      toast.success("Invite resent with new code");
      void refetch();
    },
    onError: (err: Error) => {
      toast.error(err.message ?? "Failed to resend invite");
    },
  });

  // Revoke mutation
  const revokeMutation = useMutation({
    mutationFn: (inviteId: number) => api.revokeInvite(inviteId),
    onSuccess: () => {
      toast.success("Invite revoked");
      void refetch();
    },
    onError: (err: Error) => {
      toast.error(err.message ?? "Failed to revoke invite");
    },
  });

  // Deactivate / reactivate mutation
  const deactivateMutation = useMutation({
    mutationFn: async ({ userId, deactivated }: { userId: number; deactivated: boolean }) => {
      await api.updateTeamUser(userId, { deactivated });
      return { userId, deactivated };
    },
    onSuccess: ({ userId, deactivated }) => {
      toast.success(
        deactivated ? "User deactivated" : "User reactivated"
      );
      setDeactivateTarget(null);
      void qc.invalidateQueries({ queryKey: ["team-data"] });
      void qc.invalidateQueries({ queryKey: ["manager-summary"] });
    },
    onError: (err: Error) => {
      toast.error(err.message ?? "Operation failed");
      setDeactivateLoading(false);
    },
  });

  const handleDeactivateConfirm = () => {
    if (!deactivateTarget) return;
    setDeactivateLoading(true);
    void deactivateMutation.mutate({
      userId: deactivateTarget.id,
      deactivated: !deactivateTarget.deactivatedAt,
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-center text-rose-700">
        <p className="font-medium">Failed to load team data</p>
        <p className="mt-1 text-sm">{String(error)}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => void refetch()}
        >
          <RefreshCw className="h-4 w-4 mr-1" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Team</h2>
          <p className="text-sm text-slate-500">
            {users.filter((u) => !u.deactivatedAt).length} active users &middot;{" "}
            {invites.length} pending invite{invites.length !== 1 ? "s" : ""}
          </p>
        </div>
        <Button onClick={() => setInviteModalOpen(true)}>
          <UserPlus className="h-4 w-4 mr-1.5" />
          Invite member
        </Button>
      </div>

      {/* Active users table */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">Active users</h3>
        </div>
        {users.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No users found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Username</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  <th className="px-4 py-2.5 font-medium">Last login</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const isDeactivated = !!user.deactivatedAt;
                  const isSelf = user.id === currentUserId;

                  return (
                    <tr
                      key={user.id}
                      className={`border-b border-slate-50 last:border-0 ${
                        isDeactivated ? "bg-slate-50 text-slate-400" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <span className="font-medium text-slate-900">
                          {[user.firstName, user.lastName].filter(Boolean).join(" ") || "—"}
                        </span>
                        {isSelf && (
                          <span className="ml-2 text-xs text-slate-400">(you)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{user.username}</td>
                      <td className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={
                            user.role === "manager"
                              ? "border-amber-300 bg-amber-50 text-amber-700"
                              : "border-slate-300 bg-slate-50 text-slate-600"
                          }
                        >
                          {user.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatDateTime(user.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3">
                        {isDeactivated ? (
                          <Badge variant="outline" className="border-slate-300 text-slate-400">
                            Deactivated
                          </Badge>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-600">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block" />
                            Active
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {!isSelf && (
                          <Button
                            variant="outline"
                            size="sm"
                            className={`h-7 px-2 text-xs ${
                              isDeactivated
                                ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                : "border-rose-300 text-rose-600 hover:bg-rose-50"
                            }`}
                            onClick={() => setDeactivateTarget(user)}
                          >
                            {isDeactivated ? (
                              <>
                                <Power className="h-3 w-3 mr-1" />
                                Reactivate
                              </>
                            ) : (
                              <>
                                <PowerOff className="h-3 w-3 mr-1" />
                                Deactivate
                              </>
                            )}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Pending invites table */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">Pending invites</h3>
        </div>
        {invites.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No pending invites.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  <th className="px-4 py-2.5 font-medium">Short code</th>
                  <th className="px-4 py-2.5 font-medium">Expires</th>
                  <th className="px-4 py-2.5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invites.map((invite) => {
                  const isExpired = new Date(invite.expiresAt) < new Date();
                  return (
                    <tr
                      key={invite.id}
                      className={`border-b border-slate-50 last:border-0 ${
                        isExpired ? "text-slate-400" : ""
                      }`}
                    >
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {invite.firstName} {invite.lastName}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={
                            invite.role === "manager"
                              ? "border-amber-300 bg-amber-50 text-amber-700"
                              : "border-slate-300 bg-slate-50 text-slate-600"
                          }
                        >
                          {invite.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                        {invite.shortCode}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatRelativeDate(invite.expiresAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => void resendMutation.mutate(invite.id)}
                            disabled={resendMutation.isPending}
                          >
                            <RefreshCw
                              className={`h-3 w-3 mr-1 ${
                                resendMutation.isPending ? "animate-spin" : ""
                              }`}
                            />
                            Resend
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs border-rose-300 text-rose-600 hover:bg-rose-50"
                            onClick={() => void revokeMutation.mutate(invite.id)}
                            disabled={revokeMutation.isPending}
                          >
                            <Trash2 className="h-3 w-3 mr-1" />
                            Revoke
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Deactivate confirm dialog */}
      <AlertDialog
        open={!!deactivateTarget}
        onOpenChange={(o) => !o && setDeactivateTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deactivateTarget?.deactivatedAt
                ? "Reactivate user?"
                : "Deactivate user?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deactivateTarget?.deactivatedAt ? (
                <>
                  Reactivating{" "}
                  <strong>{deactivateTarget.username}</strong> will allow them
                  to log in again. Their historical data will remain visible.
                </>
              ) : (
                <>
                  Deactivating <strong>{deactivateTarget?.username}</strong>{" "}
                  will prevent them from logging in. Their historical data
                  will remain visible in the dashboard.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeactivateTarget(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleDeactivateConfirm();
              }}
              className={
                deactivateTarget?.deactivatedAt
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-rose-600 hover:bg-rose-700"
              }
              disabled={deactivateLoading}
            >
              {deactivateLoading
                ? "Processing..."
                : deactivateTarget?.deactivatedAt
                  ? "Reactivate"
                  : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Invite modal */}
      <InviteModal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        onInviteCreated={() => void qc.invalidateQueries({ queryKey: ["team-data"] })}
        activeManagerCount={activeManagerCount}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// MetricCard / OverviewCards / OutcomeBar / etc.
// ---------------------------------------------------------------------------

function MetricCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  sub?: string;
  color: string;
}) {
  return (
    <Card className="p-4">
      <div className={`flex items-center gap-2 text-sm ${color}`}>
        <Icon className="h-4 w-4" /> {label}
      </div>
      <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-400">{sub}</p>}
    </Card>
  );
}

function OverviewCards({ overview }: { overview: ManagerSummary["overview"] }) {
  const revenueFmt = overview.revenueCents
    ? new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(overview.revenueCents / 100)
    : "$0";
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <MetricCard
        icon={CheckCircle2}
        label="Doors Knocked"
        value={overview.totalVisits}
        sub={`${overview.distinctHomes} unique homes in ${overview.distinctNeighborhoods} areas`}
        color="text-slate-500"
      />
      <MetricCard
        icon={TrendingUp}
        label="Booked"
        value={overview.bookedCount}
        sub={`${overview.conversionRate}% conversion rate`}
        color="text-emerald-600"
      />
      <MetricCard
        icon={PhoneCall}
        label="Callbacks"
        value={overview.callbackCount}
        sub={`${overview.contactRate}% contact rate`}
        color="text-amber-600"
      />
      <MetricCard
        icon={CalendarClock}
        label="Upcoming Appts"
        value={overview.upcomingAppointmentCount}
        sub={overview.overdueTaskCount > 0 ? `${overview.overdueTaskCount} overdue tasks` : `${overview.openTaskCount} open tasks`}
        color="text-sky-600"
      />
      <MetricCard
        icon={DollarSign}
        label="Revenue Closed"
        value={revenueFmt}
        sub={`${overview.closedWonCount} closed-won ${overview.closedWonCount === 1 ? "deal" : "deals"}`}
        color="text-emerald-700"
      />
    </div>
  );
}

function OutcomeBar({ overview }: { overview: ManagerSummary["overview"] }) {
  const total = overview.totalVisits || 1;
  const segments = [
    { label: "Booked", count: overview.bookedCount, color: "bg-emerald-500" },
    { label: "Callback", count: overview.callbackCount, color: "bg-amber-500" },
    { label: "Not Home", count: overview.notHomeCount, color: "bg-slate-400" },
    { label: "Not Interested", count: overview.notInterestedCount, color: "bg-rose-400" },
  ];

  return (
    <Card className="p-4">
      <h3 className="mb-3 text-sm font-semibold text-slate-900">Outcome Breakdown</h3>
      <div className="mb-3 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
        {segments.map((s) => (
          s.count > 0 && (
            <div
              key={s.label}
              className={s.color}
              style={{ width: `${(s.count / total) * 100}%` }}
              title={`${s.label}: ${s.count}`}
            />
          )
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {segments.map((s) => (
          <div key={s.label} className="flex items-center gap-1.5 text-xs text-slate-500">
            <div className={`h-2 w-2 rounded-full ${s.color}`} />
            {s.label}: {s.count}
          </div>
        ))}
      </div>
    </Card>
  );
}

function UpcomingAppointments({ appointments }: { appointments: ManagerSummary["upcomingAppointments"] }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <CalendarClock className="h-4 w-4 text-sky-600" />
        <h3 className="text-sm font-semibold text-slate-900">Upcoming Appointments</h3>
      </div>
      {appointments.length === 0 ? (
        <p className="text-sm text-slate-400">No scheduled appointments yet.</p>
      ) : (
        <div className="space-y-2">
          {appointments.map((apt) => (
            <div key={apt.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900 truncate">{apt.displayAddress}</p>
                <p className="text-xs text-slate-500">{apt.neighborhoodName}</p>
                {apt.contactName && <p className="text-xs text-slate-400">{apt.contactName} {apt.contactPhone && `· ${apt.contactPhone}`}</p>}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-medium text-emerald-700">{formatDateTime(apt.bookedForAt)}</p>
                {apt.lastRepName && <p className="text-xs text-slate-400">{apt.lastRepName}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function OverdueTasks({ tasks }: { tasks: ManagerSummary["overdueTasks"] }) {
  const qc = useQueryClient();
  const [selectedTask, setSelectedTask] = useState<ManagerSummary["overdueTasks"][number] | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<string>("");
  const [isUpdating, setIsUpdating] = useState(false);

  const updateTask = useMutation({
    mutationFn: (vars: { id: number; status?: string; dueAt?: string | null }) =>
      api.updateHomeTask(vars.id, {
        ...(vars.status ? { status: vars.status } : {}),
        ...(vars.dueAt !== undefined ? { dueAt: vars.dueAt } : {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["manager-summary"] });
      toast.success("Task updated");
      setSelectedTask(null);
      setRescheduleDate("");
      setIsUpdating(false);
    },
    onError: (err: Error) => {
      toast.error(err.message ?? "Failed to update task");
      setIsUpdating(false);
    },
  });

  if (tasks.length === 0) return null;

  const handleAction = (action: "complete" | "cancel" | "reschedule") => {
    if (!selectedTask) return;
    setIsUpdating(true);
    if (action === "complete") {
      updateTask.mutate({ id: selectedTask.id, status: "completed" });
    } else if (action === "cancel") {
      updateTask.mutate({ id: selectedTask.id, status: "cancelled" });
    } else if (action === "reschedule") {
      if (!rescheduleDate) {
        toast.error("Pick a date first");
        setIsUpdating(false);
        return;
      }
      // Send as ISO with end-of-day to keep it future-dated
      const iso = new Date(rescheduleDate + "T12:00:00").toISOString();
      updateTask.mutate({ id: selectedTask.id, dueAt: iso });
    }
  };

  const daysOverdue = (dueAt: string | null) => {
    if (!dueAt) return null;
    const diff = Math.floor((Date.now() - new Date(dueAt).getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : null;
  };

  return (
    <>
      <Card className="border-rose-200 p-4">
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-600" />
          <h3 className="text-sm font-semibold text-slate-900">Overdue Tasks</h3>
          <Badge variant="destructive">{tasks.length}</Badge>
          <span className="ml-auto text-xs text-slate-400">Click any task for details &amp; actions</span>
        </div>
        <div className="space-y-2">
          {tasks.map((t) => {
            const od = daysOverdue(t.dueAt);
            return (
              <button
                key={t.id}
                onClick={() => {
                  setSelectedTask(t);
                  setRescheduleDate("");
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg bg-rose-50 p-3 text-left transition-colors hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-400"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-slate-900 truncate">{t.title}</p>
                    {od !== null && (
                      <span className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        {od}d overdue
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 truncate">{t.displayAddress} · {t.neighborhoodName}</p>
                  <p className="text-[11px] text-slate-400">Type: {t.taskType.replace(/_/g, " ")}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-medium text-rose-700">Was due: {formatDateTime(t.dueAt)}</p>
                  <p className="text-[11px] text-slate-400 underline">View / update →</p>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <Dialog open={!!selectedTask} onOpenChange={(open) => { if (!open) { setSelectedTask(null); setRescheduleDate(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Task Details
            </DialogTitle>
            <DialogDescription>
              Review and update the status of this overdue task.
            </DialogDescription>
          </DialogHeader>

          {selectedTask && (
            <div className="space-y-3 py-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Title</p>
                <p className="text-sm font-medium text-slate-900">{selectedTask.title}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Address</p>
                  <p className="text-sm text-slate-700">{selectedTask.displayAddress}</p>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Neighborhood</p>
                  <p className="text-sm text-slate-700">{selectedTask.neighborhoodName}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Task Type</p>
                  <p className="text-sm text-slate-700 capitalize">{selectedTask.taskType.replace(/_/g, " ")}</p>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Home ID</p>
                  <p className="text-sm text-slate-700">#{selectedTask.homeId}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Was Due</p>
                  <p className="text-sm font-medium text-rose-700">{formatDateTime(selectedTask.dueAt)}</p>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Created</p>
                  <p className="text-sm text-slate-700">{formatDateTime(selectedTask.createdAt)}</p>
                </div>
              </div>

              {/* Reschedule */}
              <div className="rounded-lg border border-slate-200 p-3">
                <Label className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  Reschedule (pick a new due date)
                </Label>
                <Input
                  type="date"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleAction("reschedule")}
              disabled={isUpdating || !rescheduleDate}
              className="w-full sm:w-auto"
            >
              <CalendarClock className="mr-1.5 h-4 w-4" />
              Reschedule
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleAction("cancel")}
              disabled={isUpdating}
              className="w-full sm:w-auto"
            >
              Cancel Task
            </Button>
            <Button
              size="sm"
              onClick={() => handleAction("complete")}
              disabled={isUpdating}
              className="w-full bg-emerald-600 text-white hover:bg-emerald-700 sm:w-auto"
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              Mark Complete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RepPerformance({ byRep }: { byRep: ManagerSummary["byRep"] }) {
  if (byRep.length === 0) return null;

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <BarChart3 className="h-4 w-4 text-slate-500" />
        <h3 className="text-sm font-semibold text-slate-900">Rep Performance</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400">
              <th className="pb-2 pr-3 font-medium">Rep</th>
              <th className="pb-2 px-3 text-right font-medium">Doors</th>
              <th className="pb-2 px-3 text-right font-medium">Homes</th>
              <th className="pb-2 px-3 text-right font-medium">Booked</th>
              <th className="pb-2 px-3 text-right font-medium">Callbacks</th>
              <th className="pb-2 pl-3 text-right font-medium">Conv.</th>
            </tr>
          </thead>
          <tbody>
            {byRep.map((r) => (
              <tr key={r.repName} className="border-b border-slate-100 last:border-0">
                <td className="py-2 pr-3 font-medium text-slate-900">{r.repName}</td>
                <td className="py-2 px-3 text-right text-slate-600">{r.visits}</td>
                <td className="py-2 px-3 text-right text-slate-600">{r.distinctHomes}</td>
                <td className="py-2 px-3 text-right font-medium text-emerald-700">{r.booked}</td>
                <td className="py-2 px-3 text-right text-amber-600">{r.callbacks}</td>
                <td className="py-2 pl-3 text-right text-slate-600">
                  {r.conversion > 0 ? `${Math.round(r.conversion * 100)}%` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function NeighborhoodPerformance({ neighborhoods }: { neighborhoods: ManagerSummary["byNeighborhood"] }) {
  const [sortBy, setSortBy] = useState<"visits" | "booked" | "conversion" | "score">("visits");

  const sorted = useMemo(() => {
    return [...neighborhoods].sort((a, b) => {
      switch (sortBy) {
        case "booked": return b.booked - a.booked;
        case "conversion": return b.conversion - a.conversion;
        case "score": return b.knockScore - a.knockScore;
        default: return b.visits - a.visits;
      }
    });
  }, [neighborhoods, sortBy]);

  const tierColor = (tier: string) => {
    switch (tier) {
      case "priority": return "bg-rose-100 text-rose-800";
      case "strong": return "bg-amber-100 text-amber-800";
      case "backup": return "bg-sky-100 text-sky-800";
      default: return "bg-slate-100 text-slate-600";
    }
  };

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-900">Neighborhood Performance</h3>
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-700 outline-none"
        >
          <option value="visits">Sort by Doors</option>
          <option value="booked">Sort by Booked</option>
          <option value="conversion">Sort by Conversion</option>
          <option value="score">Sort by Score</option>
        </select>
      </div>
      {sorted.length === 0 ? (
        <p className="text-sm text-slate-400">No neighborhood activity yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400">
                <th className="pb-2 pr-3 font-medium">Area</th>
                <th className="pb-2 px-3 text-right font-medium">Tier</th>
                <th className="pb-2 px-3 text-right font-medium">Doors</th>
                <th className="pb-2 px-3 text-right font-medium">Booked</th>
                <th className="pb-2 pl-3 text-right font-medium">Conv.</th>
              </tr>
            </thead>
            <tbody>
              {sorted.slice(0, 20).map((n) => (
                <tr key={n.neighborhoodId} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-3">
                    <Link href={`/neighborhoods/${n.neighborhoodId}`}>
                      <span className="font-medium text-slate-900 hover:text-emerald-600">{n.name}</span>
                    </Link>
                    <span className="ml-1 text-xs text-slate-400">{n.zip}</span>
                  </td>
                  <td className="py-2 px-3 text-center">
                    <Badge variant="outline" className={tierColor(n.scoreTier)}>{n.scoreTier}</Badge>
                  </td>
                  <td className="py-2 px-3 text-right text-slate-600">{n.visits}</td>
                  <td className="py-2 px-3 text-right font-medium text-emerald-700">{n.booked}</td>
                  <td className="py-2 pl-3 text-right text-slate-600">
                    {n.conversion > 0 ? `${Math.round(n.conversion * 100)}%` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sorted.length > 20 && (
            <p className="mt-2 text-center text-xs text-slate-400">
              Showing top 20 of {sorted.length} areas
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// ManagerDashboard (updated)
// ---------------------------------------------------------------------------

type Tab = "overview" | "team";

export default function ManagerDashboard() {
  const [tab, setTab] = useState<Tab>("overview");
  const [sinceDays, setSinceDays] = useState(0);
  const [repFilter, setRepFilter] = useState("");
  const { session } = useSession();
  const [location] = useLocation();
  const activeCampaignQuery = useQuery({ queryKey: ["active-campaign"], queryFn: api.getActiveCampaign, enabled: session !== null });
  const queryCampaignId = new URLSearchParams(location.split("?")[1] ?? "").get("campaignId");
  const campaignId = queryCampaignId && /^\d+$/.test(queryCampaignId)
    ? Number(queryCampaignId)
    : activeCampaignQuery.data?.campaign?.id ?? undefined;
  const campaignContextReady = Boolean((queryCampaignId && /^\d+$/.test(queryCampaignId)) || activeCampaignQuery.isSuccess);

  const since = useMemo(() => {
    if (sinceDays === 0) return undefined;
    const d = new Date();
    d.setDate(d.getDate() - sinceDays);
    return d.toISOString();
  }, [sinceDays]);

  const { data: summary, isLoading } = useQuery({
    queryKey: ["manager-summary", since, repFilter, campaignId],
    queryFn: () => api.getManagerSummary({
      since: since || undefined,
      repName: repFilter || undefined,
      campaignId,
    }),
    enabled: session !== null && campaignContextReady,
  });

  // Always load team data so rep filter excludes deactivated users on the overview tab
  const { data: teamData } = useQuery({
    queryKey: ["team-data"],
    queryFn: () => api.getTeamData(),
  });
  const activeRepUsernames = new Set(
    (teamData?.users ?? [])
      .filter((u) => !u.deactivatedAt && u.role === "rep")
      .map((u) => u.username),
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manager Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">{activeCampaignQuery.data?.campaign?.name ?? "Campaign"} performance across areas and reps.</p>
        </div>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const overview = summary?.overview ?? {
    totalVisits: 0, bookedCount: 0, callbackCount: 0, notHomeCount: 0,
    notInterestedCount: 0, conversionRate: 0, contactRate: 0,
    distinctHomes: 0, distinctNeighborhoods: 0, openTaskCount: 0,
    overdueTaskCount: 0, upcomingAppointmentCount: 0,
    revenueCents: 0, closedWonCount: 0,
  };

  // Active reps for the filter dropdown -- exclude deactivated users
  const activeReps = (summary?.byRep ?? []).filter((r) => {
    // byRep comes from visit scoping; reps without visits won't appear here.
    // The team data query handles full user list; byRep is fine as-is.
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header + tabs */}
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manager Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">
            Field performance for {activeCampaignQuery.data?.campaign?.name ?? "this campaign"}.
          </p>
        </div>

        {/* Tab switcher */}
        <div className="flex gap-1 rounded-lg border border-slate-200 p-1">
          <button
            onClick={() => setTab("overview")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === "overview"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Overview
          </button>
          <button
            onClick={() => setTab("team")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              tab === "team"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Users className="h-4 w-4" />
            Team
          </button>
        </div>
      </div>

      {tab === "team" ? (
        <TeamSection currentUserId={session?.userId ?? 0} />
      ) : (
        <>
          {/* Filters */}
          <div className="flex gap-2">
            <select
              value={repFilter}
              onChange={(e) => setRepFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 outline-none"
            >
              <option value="">All Reps</option>
              {activeReps
                .filter((r) => activeRepUsernames.size === 0 || activeRepUsernames.has(r.repName))
                .map((r) => (
                  <option key={r.repName} value={r.repName}>{r.repName}</option>
                ))}
            </select>
            <select
              value={sinceDays}
              onChange={(e) => setSinceDays(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 outline-none"
            >
              <option value={0}>All time</option>
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </div>

          {overview.totalVisits === 0 ? (
            <Card className="border-dashed p-8 text-center text-slate-400">
              <BarChart3 className="mx-auto mb-3 h-10 w-10 text-slate-300" />
              <p className="font-medium text-slate-500">No field activity yet</p>
              <p className="mt-1 text-sm">
                Once reps start logging doors, conversion rates, rep performance,
                and neighborhood breakdowns will appear here.
              </p>
            </Card>
          ) : (
            <>
              <OverviewCards overview={overview} />
              <OutcomeBar overview={overview} />
              <OverdueTasks tasks={summary?.overdueTasks ?? []} />
              <div className="grid gap-4 lg:grid-cols-2">
                <UpcomingAppointments appointments={summary?.upcomingAppointments ?? []} />
                <RepPerformance byRep={summary?.byRep ?? []} />
              </div>
              <NeighborhoodPerformance neighborhoods={summary?.byNeighborhood ?? []} />
            </>
          )}
        </>
      )}
    </div>
  );
}
