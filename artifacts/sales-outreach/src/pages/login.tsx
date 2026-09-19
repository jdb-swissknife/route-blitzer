import { useState } from "react";
import { useLocation } from "wouter";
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
import { MapPin, LogIn } from "lucide-react";
import { login, useSession } from "@/lib/use-session";
import { marketConfig } from "@workspace/market-config";

export default function LoginPage() {
  const [, setLocation] = useLocation();
  const { refresh } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await login(username, password);
      // Hard-navigate so App.tsx's useSession re-initializes from the cookie.
      // Using wouter's setLocation here would NOT work -- App owns a separate
      // useSession instance and would not see this component's state update.
      // Same trick Layout.tsx uses on logout.
      //
      // Return-to-page: if the user opened a deep link (e.g. /territory?zones=1)
      // and was bounced to /login, honor it after signing in. The login page
      // preserves the original path in sessionStorage at module load.
      const returnTo = (() => {
        try {
          const raw = window.sessionStorage.getItem("rb_return_to");
          // Local path only: protocol-relative/backslash URLs must not become
          // an external redirect after authentication.
          return raw && raw.startsWith("/") && !raw.startsWith("//") && !/[\\\u0000-\u0020]/.test(raw) && new URL(raw, window.location.origin).origin === window.location.origin ? raw : null;
        } catch {
          return null;
        }
      })();

      const target = session.mustReset
        ? "/change-password"
        : returnTo
          ? returnTo
          : session.pilotMode || session.role === "rep"
            ? "/my-zone"
          : marketConfig.app.defaultCampaignId
            ? "/toledo-territory"
            : "/campaigns";
      window.sessionStorage.removeItem("rb_return_to");
      window.location.assign(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2">
            <MapPin className="h-6 w-6 text-emerald-600" />
            <CardTitle>{marketConfig.app.productName}</CardTitle>
          </div>
          <CardDescription>{marketConfig.app.releaseName} field operations · Sign in to continue</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="First Last, e.g. Bob Smith"
                autoComplete="username"
                autoFocus
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            {error && (
              <p className="text-sm text-red-600" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={submitting}>
              <LogIn className="mr-2 h-4 w-4" />
              {submitting ? "Signing in..." : "Sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
