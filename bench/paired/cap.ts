// Explicit per-process Step Code extension. No credentials or payloads are logged.
export default function cap(pi: any) {
  let sent = false;
  pi.on("before_provider_request", (event: {payload: any}) => {
    const p = event.payload;
    if (sent || !p || !Array.isArray(p.messages) || p.tools?.length ||
        p.model !== "step-5" || Buffer.byteLength(JSON.stringify(p.messages)) > 24000) {
      process.stderr.write("REWA_BLOCKED_REQUEST\n");
      process.exit(75);
    }
    sent = true;
    const key = "max_completion_tokens" in p ? "max_completion_tokens" : "max_tokens";
    process.stderr.write("REWA_CAPPED " + key + " 10000\n");
    return { ...p, [key]:10000 };
  });
}
