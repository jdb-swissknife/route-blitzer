import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db, mediaTable } from "@workspace/db";
import { decodeBase64Payload } from "./media-payload";

export function pilotUploadDirectory(): string {
  const directory = process.env.PULSIA_PILOT_UPLOAD_DIR;
  if (!directory || !isAbsolute(directory)) throw new Error("Dedicated absolute pilot media directory required");
  return directory;
}

type AudioTx=Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function savePilotAudio(visitId: number, userId: number, body: Record<string, unknown>, options?:{tx?:AudioTx;repMemo?:boolean}) {
  const memo=options?.repMemo===true&&body.recordingPurpose==='rep_memo'&&body.memoConfirmed===true;
  if (body.type !== "audio" || (!memo&&body.consentConfirmed !== true)) throw new Error("Explicit recording consent and audio type required");
  const mimeType = String(body.mimeType ?? "");
  if (!/^audio\/(webm|mp4)(;codecs=opus)?$/.test(mimeType)) throw new Error("Supported audio format required");
  if (typeof body.base64 !== "string" || body.base64.length > 14_000_000) throw new Error("Recording exceeds 10 MB; use a shorter recording");
  const bytes = decodeBase64Payload(body.base64);
  if (bytes.length < 1000 || bytes.length > 10_000_000) throw new Error("Recording must be between 1 KB and 10 MB");
  const mp4 = mimeType.startsWith("audio/mp4");
  if (mp4 ? bytes.subarray(4,8).toString() !== "ftyp" : bytes.subarray(0,4).toString("hex") !== "1a45dfa3") throw new Error("Recording container does not match its format");
  const digest = createHash("sha256").update(bytes).digest("hex");
  const name = `audio-${visitId}-${digest}.${mp4 ? "m4a" : "webm"}`;
  const url = `/api/media/file/${name}`;
  const dir = pilotUploadDirectory();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const save=async (tx:AudioTx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${url}))`);
    const [existing] = await tx.select().from(mediaTable).where(and(eq(mediaTable.homeVisitId,visitId),eq(mediaTable.url,url))).limit(1);
    if (existing) {
      if(((existing.transcriptionMetadata as Record<string,unknown>|null)?.recordingPurpose==='rep_memo')!==memo)throw new Error('Recording already belongs to a different recording purpose.');
      return existing;
    }
    // Deterministic restricted file + DB lock make response-loss retries safe.
    await writeFile(join(dir,name),bytes,{mode:0o600});
    const [saved] = await tx.insert(mediaTable).values({homeVisitId:visitId,type:"audio",url,filename:name,mimeType,sizeBytes:bytes.length,caption:memo?'Rep observation voice note':"Consent-confirmed pilot recording",transcriptionStatus:"none",transcriptionMetadata:{...(memo?{recordingPurpose:'rep_memo',memoConfirmed:true}:{consentConfirmed:true}),confirmedByUserId:userId,confirmedAt:new Date().toISOString(),sha256:digest,providerProcessing:false}}).returning();
    return saved;
  };
  return options?.tx?save(options.tx):db.transaction(save);
}
