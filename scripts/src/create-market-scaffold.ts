import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  SOURCE_VERACITY_LABELS,
  type SalesVerticalKey,
} from "@workspace/market-config";

type Args = {
  slug?: string;
  name?: string;
  city?: string;
  state?: string;
  vertical?: SalesVerticalKey;
  dryRun: boolean;
};

const allowedVerticals: SalesVerticalKey[] = [
  "hvac",
  "roofing",
  "solar",
  "pest",
  "security",
  "home_services",
  "field_sales",
  "other",
];

function parseArgs(argv: string[]): Args {
  const args: Args = { dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--dry-run") {
      args.dryRun = true;
      continue;
    }
    if (!next || next.startsWith("--")) continue;
    if (arg === "--slug") args.slug = next;
    if (arg === "--name") args.name = next;
    if (arg === "--city") args.city = next;
    if (arg === "--state") args.state = next.toUpperCase();
    if (arg === "--vertical") args.vertical = next as SalesVerticalKey;
    i += 1;
  }
  return args;
}

function validate(
  args: Args,
): asserts args is Args &
  Required<Pick<Args, "slug" | "name" | "city" | "state" | "vertical">> {
  if (!args.slug || !/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(args.slug)) {
    throw new Error("--slug is required and must be kebab-case, 3-64 chars");
  }
  if (!args.name) throw new Error("--name is required");
  if (!args.city) throw new Error("--city is required");
  if (!args.state || !/^[A-Z]{2}$/.test(args.state))
    throw new Error("--state must be a 2-letter code");
  if (!args.vertical || !allowedVerticals.includes(args.vertical)) {
    throw new Error(
      `--vertical must be one of: ${allowedVerticals.join(", ")}`,
    );
  }
}

function auditTemplate(
  args: Args &
    Required<Pick<Args, "slug" | "name" | "city" | "state" | "vertical">>,
): string {
  const labels = Object.values(SOURCE_VERACITY_LABELS)
    .map((label) => `- ${label}`)
    .join("\n");
  return (
    `# ${args.name} Market Route OS Data Audit\n\n` +
    `Market: ${args.city}, ${args.state}\n\n` +
    `Vertical: ${args.vertical}\n\n` +
    `## Data veracity labels\n\n${labels}\n\n` +
    `## Required before scoring\n\n` +
    `| Factor | Source URL/file | Granularity | Veracity label | Production use | Notes |\n` +
    `| --- | --- | --- | --- | --- | --- |\n` +
    `| Territory/subdivision names |  | parcel/subdivision | unavailable | exclude_until_verified |  |\n` +
    `| Parcel coordinates |  | parcel | unavailable | exclude_until_verified |  |\n` +
    `| Owner occupancy |  | parcel/proxy | unavailable | exclude_until_verified |  |\n` +
    `| Value/fit signal |  | parcel | unavailable | exclude_until_verified |  |\n` +
    `| Vertical-specific need signal |  | parcel/permit/tract | unavailable | exclude_until_verified |  |\n` +
    `| Door-confirmed condition | app visit form | door | Door-confirmed | active_after_capture |  |\n\n` +
    `## Rule\n\nDo not seed fake production neighborhoods. Dev-only data must be labeled and excluded from production scoring.\n`
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  validate(args);

  const dirs = [
    join("data", args.slug, "parcels"),
    join("data", args.slug, "subdivisions"),
    join("data", args.slug, "acs"),
    join("data", args.slug, "permits"),
    join("data", args.slug, "audit"),
    join("docs", "markets", args.slug),
    join("config", "markets"),
  ];
  const files = [
    {
      path: join("docs", "markets", args.slug, "data-audit.md"),
      content: auditTemplate(args),
    },
    {
      path: join("config", "markets", `${args.slug}.json`),
      content:
        JSON.stringify(
          {
            marketSlug: args.slug,
            customerName: args.name,
            city: args.city,
            state: args.state,
            vertical: args.vertical,
            targetZipCodes: [],
            counties: [],
            dataPolicy:
              "Fill with verified sources only. Do not use fake production data.",
          },
          null,
          2,
        ) + "\n",
    },
  ];

  console.log(
    `${args.dryRun ? "Would create" : "Creating"} Market Route OS scaffold for ${args.name} (${args.slug})`,
  );
  for (const dir of dirs) console.log(`dir  ${dir}`);
  for (const file of files) console.log(`file ${file.path}`);

  if (args.dryRun) return;

  for (const dir of dirs) await mkdir(dir, { recursive: true });
  for (const file of files) await writeFile(file.path, file.content, "utf8");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
