import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import NotFound from "@/pages/not-found";
import DailyRoute from "@/pages/daily-route";
import NeighborhoodDetail from "@/pages/neighborhood-detail";
import DoorLog from "@/pages/door-log";
import Territory from "@/pages/territory";

const queryClient = new QueryClient();

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Layout>
            <Switch>
              <Route path="/" component={DailyRoute} />
              <Route path="/territory" component={Territory} />
              <Route path="/neighborhoods/:id" component={NeighborhoodDetail} />
              <Route path="/door-log" component={DoorLog} />
              <Route component={NotFound} />
            </Switch>
          </Layout>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
