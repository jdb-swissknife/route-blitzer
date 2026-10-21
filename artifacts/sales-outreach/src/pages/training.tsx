import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import {
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Crosshair,
  GraduationCap,
  MapPinned,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useSession } from "@/lib/use-session";
import { marketConfig } from "@workspace/market-config";

type TrainingStep = {
  id: string;
  title: string;
  detail: string;
};

const REP_STEPS: TrainingStep[] = [
  {
    id: "confirm",
    title: "Confirm your account and campaign",
    detail: "Sign in, confirm your name and rep role, then open Field. Use only the campaign assigned by your manager.",
  },
  {
    id: "locate",
    title: "Start from where you are",
    detail: "On Field, tap Locate me and start logging. Allow location access. If GPS is unavailable, choose the approved campaign area manually.",
  },
  {
    id: "target",
    title: "Choose the actual home",
    detail: "On the field map, select the matching home pin or tap the correct location. Verify the street address before saving.",
  },
  {
    id: "outcome",
    title: "Log the visit outcome",
    detail: "Choose Not Home, Callback, Book, or Not Interested. Add only facts observed or discussed, then tap Log Visit once.",
  },
  {
    id: "follow-up",
    title: "Finish the follow-up",
    detail: "For Callback or Book, set the date and time. Choose a closer or Manager when assignment is needed. Confirm the item appears in Calendar.",
  },
  {
    id: "verify",
    title: "Verify before moving on",
    detail: "Wait for Visit logged. If offline, keep the draft on the device and submit after reconnecting—do not recreate the same visit.",
  },
];

const MANAGER_STEPS: TrainingStep[] = [
  {
    id: "campaign",
    title: "Prepare the campaign",
    detail: "Confirm the market, approved geography, products, dates, and assignment mode before activation.",
  },
  {
    id: "roster",
    title: "Confirm the roster",
    detail: "Invite or activate the correct people, verify each role, and remove access for anyone who should not work the campaign.",
  },
  {
    id: "territory",
    title: "Assign field access",
    detail: "For Exclusive Zones, assign each rep a zone. For Shared Pool, explain that all authorized reps use the same approved campaign pool.",
  },
  {
    id: "rehearse",
    title: "Run one supervised practice visit",
    detail: "Have the rep locate the campaign area, log one synthetic practice visit, refresh, and verify that the result persists.",
  },
  {
    id: "exceptions",
    title: "Clear appointment exceptions",
    detail: "Open Calendar, assign every booked visit waiting for a closer, and verify callbacks and appointments have the right owner and time.",
  },
  {
    id: "closeout",
    title: "Close the shift",
    detail: "Review visits, notes, attribution, callbacks, and unresolved issues. Pause work immediately if another team’s data appears.",
  },
];

function trainingStorageKey(userId: number, role: string) {
  return `pulsia-field:${marketConfig.app.releaseName}:training:${userId}:${role}`;
}

export default function TrainingPage() {
  const { session } = useSession();
  const isManager = session?.role === "manager";
  const steps = isManager ? MANAGER_STEPS : REP_STEPS;
  const storageKey = session && !session.readOnlyPreview ? trainingStorageKey(session.userId, session.role) : null;
  const [completed, setCompleted] = useState<string[]>([]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
      setCompleted(Array.isArray(stored) ? stored.filter((value): value is string => typeof value === "string") : []);
    } catch {
      setCompleted([]);
    }
  }, [storageKey]);

  const completeCount = useMemo(
    () => steps.filter((step) => completed.includes(step.id)).length,
    [completed, steps],
  );
  const allComplete = completeCount === steps.length;

  const toggleStep = (id: string) => {
    if (session?.readOnlyPreview) return;
    setCompleted((current) => {
      const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
      if (storageKey) window.localStorage.setItem(storageKey, JSON.stringify(next));
      return next;
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">Pulsia Field training</h1>
            <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">
              {marketConfig.app.releaseName}
            </Badge>
            <Badge variant="outline" className="capitalize">{session?.role ?? "rep"} path</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            A first-shift guide for logging visits consistently from any approved campaign area.
          </p>
        </div>
        <Link href="/territory">
          <Button previewInteractive className="bg-emerald-700 text-white hover:bg-emerald-800">
            <Crosshair className="mr-2 h-4 w-4" /> Open Field
          </Button>
        </Link>
      </div>

      <Card className="border-emerald-200 bg-emerald-50/70 p-5">
        <div className="flex items-start gap-3">
          <GraduationCap className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-emerald-950">First-shift checklist</h2>
              <span className="text-sm font-medium text-emerald-800">{session?.readOnlyPreview ? "Device-local completion unavailable" : `${completeCount}/${steps.length} complete`}</span>
            </div>
            <p className="mt-1 text-sm text-emerald-900">
              Complete this on the same phone and browser you will use in the field. Progress is saved on this device.
              {session?.readOnlyPreview && " Preview shows the guide only; the rep's device-local completion is not available here."}
            </p>
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        {steps.map((step, index) => {
          const checked = completed.includes(step.id);
          return (
            <Card key={step.id} className={`p-4 ${checked ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200"}`}>
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  disabled={!!session?.readOnlyPreview}
                  checked={checked}
                  onChange={() => toggleStep(step.id)}
                  className="mt-1 h-5 w-5 shrink-0 accent-emerald-700"
                />
                <span>
                  <span className="block font-semibold text-slate-900">{index + 1}. {step.title}</span>
                  <span className="mt-1 block text-sm leading-6 text-slate-600">{step.detail}</span>
                </span>
              </label>
            </Card>
          );
        })}
      </div>

      {allComplete && (
        <Card className="border-emerald-300 bg-emerald-50 p-5" role="status">
          <div className="flex items-center gap-3 text-emerald-900">
            <CheckCircle2 className="h-6 w-6" />
            <div>
              <p className="font-semibold">Device checklist complete</p>
              <p className="text-sm">A manager must still observe the practice visit and confirm onboarding sign-off.</p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <MapPinned className="h-5 w-5 text-emerald-700" /> The field loop
          </h2>
          <ol className="mt-3 space-y-2 text-sm text-slate-600">
            <li>1. Open Field and confirm the campaign.</li>
            <li>2. Locate yourself or choose the approved area.</li>
            <li>3. Select the actual home and outcome.</li>
            <li>4. Save once and wait for confirmation.</li>
            <li>5. Check Calendar when follow-up is required.</li>
          </ol>
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-sky-700" /> Stop and ask a manager when
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li>• The campaign, zone, address, or customer is not the one you expect.</li>
            <li>• Another team’s records appear.</li>
            <li>• A saved visit disappears after refresh.</li>
            <li>• An appointment has no owner or the wrong time.</li>
            <li>• Recording consent was not clearly given.</li>
          </ul>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="font-semibold text-slate-900">Onboarding sign-off</h2>
        <div className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
          <div className="flex items-center gap-2"><UserRoundCheck className="h-4 w-4 text-emerald-700" /> Correct account and role</div>
          <div className="flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-emerald-700" /> Practice visit persisted</div>
          <div className="flex items-center gap-2"><CalendarCheck className="h-4 w-4 text-emerald-700" /> Follow-up verified</div>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Training completion on this device is a coaching aid, not authorization to activate a campaign or use unapproved customer data.
        </p>
      </Card>
    </div>
  );
}