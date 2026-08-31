import { MapPin } from "lucide-react";
import { marketConfig } from "@workspace/market-config";

/**
 * Branded wrapper for Clerk sign-in / sign-up pages.
 */
export function AuthPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-8">
      <div className="mb-6 flex flex-col items-center gap-2">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-md">
          <MapPin className="h-6 w-6" />
        </div>
        <div className="text-center">
          <h1 className="text-xl font-bold text-slate-900">
            {marketConfig.app.productName}
          </h1>
          <p className="text-xs text-slate-500">{marketConfig.app.tagline}</p>
        </div>
      </div>
      <div className="flex w-full justify-center">{children}</div>
    </div>
  );
}
