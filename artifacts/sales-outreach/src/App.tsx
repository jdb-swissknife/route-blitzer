import { Switch, Route, Redirect, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import ManagerDashboard from "@/pages/manager";
import CalendarPage from "@/pages/calendar";
import CoachingPage from "@/pages/coaching";
import JobsPage from "@/pages/jobs";
import { useSession } from "@/lib/use-session";

const queryClient = new QueryClient();

function AuthenticatedApp() {
  const { session } = useSession();
  const [location] = useLocation();

  // Enforce mustReset flow: if session requires a password reset and
  // the user is not on the change-password page, bounce them there.
  if (session?.mustReset && location !== "/change-password") {
    return <Redirect to="/change-password" />;
  }

  return (
    <Layout>
      <Switch>
        <Route path="/">
          <Redirect to="/territory" />
        </Route>
        <Route path="/daily-route" component={DailyRoute} />
        <Route path="/territory" component={Territory} />
        <Route path="/neighborhoods/:id" component={NeighborhoodDetail} />
        <Route path="/board" component={RepBoard} />
        <Route path="/calendar" component={CalendarPage} />
        <Route path="/jobs" component={JobsPage} />
        <Route path="/coaching" component={CoachingPage} />
        <Route path="/manager" component={ManagerDashboard} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  const { session, isLoading } = useSession();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-500">
        Loading...
      </div>
    );
  }

  if (!session) {
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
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
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Switch>
            <Route path="/login">
              <Redirect to="/" />
            </Route>
            <Route path="/change-password" component={ChangePasswordPage} />
            <Route path="/invite/:tokenOrCode">
              <Redirect to="/" />
            </Route>
            <Route>
              <AuthenticatedApp />
            </Route>
          </Switch>
          <Toaster />
        </WouterRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
