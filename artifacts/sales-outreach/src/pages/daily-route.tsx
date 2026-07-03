import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Wrench } from "lucide-react";

export default function DailyRoute() {
  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900">Daily Route</h1>
          <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">
            In development
          </Badge>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Route generation is temporarily disabled while we rebuild this workflow through GitHub PRs.
        </p>
      </div>

      <Card className="border-dashed border-amber-200 bg-amber-50/60 p-8">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 rounded-full bg-white p-3 text-amber-600 shadow-sm">
            <Wrench className="h-8 w-8" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">Daily Route is in development</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            This section is intentionally non-interactive for now. Once the route-generation work is ready,
            we can ship it through the repo with pull requests and staged updates.
          </p>
        </div>
      </Card>
    </div>
  );
}
