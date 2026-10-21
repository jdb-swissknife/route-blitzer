import { Switch, Route, Redirect, Router as WouterRouter, useLocation } from "wouter";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { QueryClient, QueryClientProvider, MutationCache } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import LoginPage from "@/pages/login";
import InvitePage from "@/pages/invite";
import ChangePasswordPage from "@/pages/change-password";
import NotFound from "@/pages/not-found";
import DailyRoute from "@/pages/daily-route";
import NeighborhoodDetail from "@/pages/neighborhood-detail";
import RepBoard from "@/pages/rep-board";
import Territory from "@/pages/territory";
import MyZone from "@/pages/my-zone";
import GeorgiaSetup from "@/pages/georgia-setup";
import ManagerDashboard from "@/pages/manager";
import CalendarPage from "@/pages/calendar";
import CoachingPage from "@/pages/coaching";
import JobsPage from "@/pages/jobs";
import TeamRosterPage from "@/pages/team-roster";
import CampaignsPage, { CampaignBuilderPage, CampaignDetailPage } from "@/pages/campaigns";
import ReturnVisitPage from "@/pages/return-visit";
import KnowledgeCapturesPage from "@/pages/knowledge-captures";
import TrainingPage from "@/pages/training";
import WorkspaceHandoff from "@/pages/workspace-handoff";
import { useSession } from "@/lib/use-session";
import { marketConfig } from "@workspace/market-config";
import { isRepPreview, repPreviewBase } from "@/lib/rep-preview";

const queryClient = new QueryClient({ mutationCache: new MutationCache({ onMutate: () => {
  if (isRepPreview()) throw new Error("Rep portal preview is read-only. Return to Team to make changes.");
} }) });
const routerBase = repPreviewBase() ?? import.meta.env.BASE_URL.replace(/\/$/, "");
const defaultAppPath = marketConfig.app.defaultCampaignId
  ? "/toledo-territory"
  : "/campaigns";

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, _errorInfo: ErrorInfo) {
    console.error("Pulsia Field render error", error);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
        <div className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold">Pulsia Field could not render this view</h1>
          <p className="mt-2 text-sm text-slate-600">Your campaign data is still safe. Reload the view, or send this diagnostic detail to the manager.</p>
          <pre className="mt-4 max-h-40 overflow-auto rounded-lg bg-slate-100 p-3 text-xs text-red-800">{this.state.error.message}</pre>
          <button type="button" onClick={() => window.location.reload()} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
            Reload Pulsia Field
          </button>
        </div>
      </div>
    );
  }
}

function AuthenticatedApp() {
  const { session } = useSession();
  const [location] = useLocation();

  // Enforce mustReset flow: if session requires a password reset and
  // the user is not on the change-password page, bounce them there.
  if (session?.mustReset && location !== "/change-password") {
    return <Redirect to="/change-password" />;
  }

  if (session?.readOnlyPreview) return <Layout><Switch>
    <Route path="/"><Redirect to="/my-zone" /></Route>
    <Route path="/my-zone" component={MyZone} />
    <Route path="/territory" component={MyZone} />
    <Route path="/neighborhoods/:id" component={MyZone} />
    <Route path="/board" component={RepBoard} />
    <Route path="/calendar" component={CalendarPage} />
    <Route path="/jobs" component={JobsPage} />
    <Route path="/coaching" component={CoachingPage} />
    <Route path="/training" component={TrainingPage} />
    <Route><p role="alert">This screen is not available in read-only rep preview. Use Field, Visits, Calendar, Jobs, Coaching or Training.</p></Route>
  </Switch></Layout>;

  return (
    <Layout>
      <Switch>
        <Route path="/">
          <Redirect to={session?.pilotMode || session?.role === "rep" ? "/my-zone" : defaultAppPath} />
        </Route>
        <Route path="/daily-route" component={DailyRoute} />
        <Route path="/my-zone" component={MyZone} />
        <Route path="/pilot-setup" component={GeorgiaSetup} />
        <Route path="/toledo-territory">
          <Territory forcedCampaignId={marketConfig.app.defaultCampaignId ?? undefined} />
        </Route>
        <Route path="/territory">
          <Territory />
        </Route>
        <Route path="/neighborhoods/:id" component={NeighborhoodDetail} />
        <Route path="/board" component={RepBoard} />
        <Route path="/calendar" component={CalendarPage} />
        <Route path="/appointments/:id/return" component={ReturnVisitPage} />
        <Route path="/knowledge-captures" component={KnowledgeCapturesPage} />
        <Route path="/jobs" component={JobsPage} />
        <Route path="/coaching" component={CoachingPage} />
        <Route path="/training" component={TrainingPage} />
        <Route path="/workspace-handoff/:reference" component={WorkspaceHandoff} />
        <Route path="/manager" component={ManagerDashboard} />
        <Route path="/team" component={TeamRosterPage} />
        <Route path="/campaigns/new" component={CampaignBuilderPage} />
        <Route path="/campaigns/:id/edit" component={CampaignBuilderPage} />
        <Route path="/campaigns/:id" component={CampaignDetailPage} />
        <Route path="/campaigns" component={CampaignsPage} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  const { session, isLoading, error } = useSession();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-500">
        Loading...
      </div>
    );
  }

  if (!session) {
    if (isRepPreview()) return <div className="mx-auto max-w-lg space-y-4 p-8"><h1 className="text-xl font-semibold">Rep portal preview unavailable</h1><p role="alert">{error ?? "Sign in as an owner/manager to view this rep's portal."}</p><a className="text-emerald-700 underline" href="/team">Return to Team / sign in</a></div>;
    // Remember the deep link that triggered the auth bounce so the login page
    // can return to it after signing in (e.g. /territory?zones=1).
    try {
      const path = window.location.pathname + window.location.search;
      if (!path.startsWith("/login") && !path.startsWith("/invite")) {
        window.sessionStorage.setItem("rb_return_to", path);
      }
    } catch {
      // sessionStorage unavailable (private mode etc.) — plain bounce instead
    }
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={routerBase}>
            <Switch>
              <Route path="/login" component={LoginPage} />
              <Route path="/invite/:tokenOrCode" component={InvitePage} />
              <Route>
                <Redirect to="/login" />
              </Route>
            </Switch>
            <Toaster />
          </WouterRouter>
        </TooltipProvider>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={routerBase}>
          <Switch>
            <Route path="/login">
              <Redirect to="/" />
            </Route>
            <Route path="/change-password">{isRepPreview() ? <Redirect to="/my-zone" /> : <ChangePasswordPage />}</Route>
            <Route path="/invite/:tokenOrCode">
              <Redirect to="/" />
            </Route>
            <Route>
              <AppErrorBoundary><AuthenticatedApp /></AppErrorBoundary>
            </Route>
          </Switch>
          <Toaster />
        </WouterRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
