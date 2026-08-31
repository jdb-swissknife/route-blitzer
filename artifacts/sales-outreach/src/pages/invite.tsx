import { useEffect, useState } from "react";
import { useLocation, useParams } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { MapPin, UserPlus, Loader2 } from "lucide-react";
import { getInvite, redeemInvite, useSession } from "@/lib/use-session";
import { marketConfig } from "@workspace/market-config";

export default function InvitePage() {
  const { tokenOrCode } = useParams<{ tokenOrCode: string }>();
  const [, setLocation] = useLocation();
  const { refresh } = useSession();

  const [loading, setLoading] = useState(true);
  const [inviteData, setInviteData] = useState<{
    firstName: string;
    lastName: string;
    role: "manager" | "rep";
  } | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!tokenOrCode) {
      setFetchError("No invite code provided.");
      setLoading(false);
      return;
    }
    void getInvite(tokenOrCode)
      .then((data) => {
        setInviteData(data);
        setLoading(false);
      })
      .catch((err) => {
        setFetchError(
          err instanceof Error ? err.message : "Invite invalid or expired.",
        );
        setLoading(false);
      });
  }, [tokenOrCode]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    if (password.length < 8) {
      setSubmitError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await redeemInvite(tokenOrCode, password);
      // Hard-navigate so App.tsx's useSession re-initializes from the cookie.
      // (refresh() only updates THIS component's instance; App owns another.)
      window.location.assign("/");
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Failed to redeem invite.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (fetchError || !inviteData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-red-600">
              Invite invalid or expired
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-slate-600">
              {fetchError ??
                "This invite link is not valid or has already been used."}
            </p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => setLocation("/login")}
            >
              Go to login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2">
            <MapPin className="h-6 w-6 text-emerald-600" />
            <CardTitle>{marketConfig.app.productName}</CardTitle>
          </div>
          <CardDescription>
            Welcome, {inviteData.firstName} {inviteData.lastName}. Set your
            password to continue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                inviteData.role === "manager"
                  ? "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200"
                  : "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
              }`}
            >
              {inviteData.role === "manager" ? "Manager" : "Sales Rep"}
            </span>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">New password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                autoFocus
                required
                minLength={8}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
                minLength={8}
              />
            </div>
            {submitError && (
              <p className="text-sm text-red-600" role="alert">
                {submitError}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="mr-2 h-4 w-4" />
              )}
              {submitting ? "Creating account..." : "Create account"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
