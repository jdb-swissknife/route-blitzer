export function decodeBase64Payload(value: string): Buffer {
  // Browser MediaRecorder may include codec parameters in the data URL MIME
  // prefix, so remove everything through the first comma before decoding.
  const raw = value.replace(/^data:[^,]*,/, "");
  return Buffer.from(raw, "base64");
}
