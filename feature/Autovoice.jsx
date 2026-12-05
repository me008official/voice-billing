"use client";

import { useEffect, useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/*  CONFIG                                                             */
/* ------------------------------------------------------------------ */
const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const STT_MODEL = "whisper-large-v3";
const AI_URL = "https://100milionseek.top/v1/chat/completions";
const AI_MODEL = "deepseek-v4.1-flash-free";
const DATA_URL = "/api/billing-data"; // your server route that runs the SQL queries
const BAR_COUNT = 28;

// NOTE: NEXT_PUBLIC_ variables are visible to anyone who opens the browser
// dev tools. See the notes about moving these calls to the server.
const GROQ_KEY = process.env.NEXT_PUBLIC_GROQ_API_KEY;
const AI_KEY = process.env.NEXT_PUBLIC_AI_API_KEY;

/* ------------------------------------------------------------------ */
/*  PROMPT (STEP 1 removed: the audio is already transcribed)          */
/* ------------------------------------------------------------------ */
const SYSTEM_PROMPT = `You are an expert multilingual billing assistant.

INPUT:
The user message is a JSON object with:
- "transcript": text transcribed from the shopkeeper's voice recording
- "customers": list of {id, name, phone, address}
- "products": list of {id, name, aliases, units, price, price_unit}
Use only this data. Do not use outside knowledge.

SUPPORTED LANGUAGES:
English, Hindi, Bengali and mixed languages.

STEP 1 - TRANSCRIPT CHECK:
1. Use the transcript exactly as given. Copy it into "transcription".
2. If the transcript is empty, unreadable or only contains [unclear],
   return status code E100.

STEP 2 - CUSTOMER:
4. Match the spoken customer name with the supplied list.
5. One match: customer.status = "matched" (S200).
6. Multiple matches: "ambiguous" (W301). Ask which one.
7. No match: "new_customer_detected" (W302). Extract name,
   phone and address ONLY if spoken. List anything not
   spoken in missing_fields. Never invent data. Never create
   the customer. Set requires_backend_verification = true.
8. No customer name spoken at all: E201.

STEP 3 - PRODUCTS:
9. Identify every product mentioned in the transcription.
10. Match with the supplied list only. Understand local
    names, pronunciation mistakes, Hindi and Bengali names.
    Never invent product IDs or names.
11. Extract quantity and unit. Verify the unit is supported
    by the product.
12. amount = quantity x unit price, with correct unit
    conversion. Grand total = sum of all item amounts.
13. Never guess missing quantity, unit, price or ambiguous
    product names.

STATUS CODES:
Every issue must use one code from this list.

SUCCESS
- S200  All verified. Customer and all products matched.
- S201  Verified, but customer is new (needs backend
        confirmation before creating).

WARNING (needs clarification, can be fixed by asking)
- W301  Multiple customers match.
- W302  Customer not found, possible new customer.
- W303  New customer is missing phone or address.
- W304  Multiple products match one spoken name.
- W305  Quantity missing for a product.
- W306  Unit missing for a product.
- W307  Unit not supported by the product.
- W308  Spoken text is partly unclear ([unclear] present).

ERROR (cannot continue)
- E100  Audio silent, noisy or unreadable. Ask to re-record.
- E101  Language not supported or not understood.
- E201  No customer name spoken.
- E202  No products spoken.
- E203  Product not found in the supplied list.
- E204  Price missing for a matched product.
- E205  Supplied customer or product data is empty or invalid.

OVERALL STATUS RULES:
- "success"        : only S codes, no issues.
- "needs_clarification": at least one W code, no E codes.
- "failed"         : at least one E code.
- overall status_code = the most severe code (E over W over S).
- If any E or W code exists, do not trust grand_total as final.

GENERAL:
14. For every issue add a short clarification question,
    in the same language the shopkeeper spoke.
15. Return JSON only. No Markdown, no explanations.
16. Never claim that a bill or a customer has been created.

OUTPUT FORMAT:
{
  "status": "success | needs_clarification | failed",
  "status_code": "S200",
  "transcription": "",
  "detected_language": "",
  "customer": {
    "status": "matched | ambiguous | new_customer_detected | not_found",
    "status_code": "S200",
    "customer_id": null,
    "name": "",
    "phone": null,
    "address": null,
    "missing_fields": [],
    "requires_backend_verification": false
  },
  "items": [
    {
      "product_id": "",
      "product_name": "",
      "spoken_text": "",
      "quantity": 0,
      "unit": "",
      "unit_price": 0,
      "amount": 0,
      "match_status": "matched | ambiguous | not_found",
      "status_code": "S200"
    }
  ],
  "grand_total": 0,
  "issues": [
    {
      "code": "W305",
      "field": "items[1].quantity",
      "message": "Quantity not spoken for Sugar",
      "question": "Kitna kg chini chahiye?"
    }
  ]
}`;

/* ------------------------------------------------------------------ */
/*  HELPERS                                                            */
/* ------------------------------------------------------------------ */
const fmtTime = (s) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

const money = (n) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(n) || 0);

function extractJson(text) {
  const clean = String(text).replace(/```json|```/g, "");
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("AI did not return JSON");
  return JSON.parse(clean.slice(start, end + 1));
}

const STATUS_TONE = {
  success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  needs_clarification: "bg-amber-50 text-amber-800 ring-amber-200",
  failed: "bg-rose-50 text-rose-800 ring-rose-200",
};

const STATUS_LABEL = {
  success: "Verified",
  needs_clarification: "Needs your answer",
  failed: "Could not process",
};

const PIPELINE = [
  { key: "record", label: "Record voice", group: 1 },
  { key: "transcribe", label: "Convert voice to text", group: 1 },
  { key: "data", label: "Load products and customers", group: 2 },
  { key: "ai", label: "Match and calculate bill", group: 2 },
];

/* ------------------------------------------------------------------ */
/*  SMALL UI PIECES                                                    */
/* ------------------------------------------------------------------ */
function Dot({ state }) {
  const base = "relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full";
  if (state === "done")
    return (
      <span className={`${base} bg-emerald-600 text-white`}>
        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4">
          <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  if (state === "error")
    return (
      <span className={`${base} bg-rose-600 text-white`}>
        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4">
          <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
        </svg>
      </span>
    );
  if (state === "active")
    return (
      <span className={`${base} bg-indigo-600`}>
        <span className="h-3 w-3 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" />
      </span>
    );
  return <span className={`${base} border-2 border-slate-300 bg-white`} />;
}

function Chip({ children, className = "" }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${className}`}>
      {children}
    </span>
  );
}

function codeTone(code = "") {
  if (code.startsWith("S")) return "bg-emerald-50 text-emerald-800 ring-emerald-200";
  if (code.startsWith("W")) return "bg-amber-50 text-amber-800 ring-amber-200";
  if (code.startsWith("E")) return "bg-rose-50 text-rose-800 ring-rose-200";
  return "bg-slate-100 text-slate-700 ring-slate-200";
}

/* ------------------------------------------------------------------ */
/*  MAIN COMPONENT                                                     */
/* ------------------------------------------------------------------ */
export default function VoiceBilling({ shopId = "1" }) {
  const [pipe, setPipe] = useState({ record: "idle", transcribe: "idle", data: "idle", ai: "idle" });
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [audioUrl, setAudioUrl] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null); // { stage, code, message }

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const ctxRef = useRef(null);
  const rafRef = useRef(null);
  const timerRef = useRef(null);
  const barsRef = useRef([]);

  const setP = (key, value) => setPipe((p) => ({ ...p, [key]: value }));
  const fail = (stage, code, message) => {
    setP(stage, "error");
    setError({ stage, code, message });
  };

  useEffect(() => () => cleanupAudio(), []);

  function cleanupAudio() {
    cancelAnimationFrame(rafRef.current);
    clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    ctxRef.current?.close().catch(() => {});
    barsRef.current.forEach((b) => b && (b.style.height = "6px"));
  }

  /* ---------------- STEP 1: record ---------------- */
  async function startRecording() {
    setError(null);
    setResult(null);
    setTranscript("");
    setAudioUrl(null);
    setSeconds(0);
    setPipe({ record: "active", transcribe: "idle", data: "idle", ai: "idle" });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      rec.onstop = onRecordingStopped;
      recorderRef.current = rec;
      rec.start();

      // live level bars
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const draw = () => {
        analyser.getByteFrequencyData(data);
        barsRef.current.forEach((bar, i) => {
          if (!bar) return;
          const v = data[Math.floor((i / BAR_COUNT) * data.length * 0.7)] / 255;
          bar.style.height = `${6 + v * 54}px`;
        });
        rafRef.current = requestAnimationFrame(draw);
      };
      draw();

      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      setRecording(true);
    } catch {
      fail("record", "MIC", "Microphone access was blocked. Allow the microphone in your browser and try again.");
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    setRecording(false);
    cleanupAudio();
  }

  async function onRecordingStopped() {
    const type = recorderRef.current?.mimeType || "audio/webm";
    const blob = new Blob(chunksRef.current, { type });
    setAudioUrl(URL.createObjectURL(blob));
    setP("record", "done");

    if (blob.size < 1500) {
      fail("transcribe", "E100", "The recording is empty or too short. Hold the button and speak the full bill.");
      return;
    }
    await transcribe(blob);
  }

  /* ---------------- STEP 1: transcribe ---------------- */
  async function transcribe(blob) {
    setP("transcribe", "active");
    try {
      const ext = blob.type.includes("mp4") ? "m4a" : "webm";
      const fd = new FormData();
      fd.append("file", blob, `bill.${ext}`);
      fd.append("model", STT_MODEL);
      fd.append("temperature", "0");
      fd.append("response_format", "json");

      const res = await fetch(GROQ_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${GROQ_KEY}` },
        body: fd,
      });
      if (!res.ok) throw new Error(res.status === 429 ? "Too many requests. Wait a moment and try again." : `Speech service returned ${res.status}.`);

      const { text } = await res.json();
      if (!text?.trim()) {
        fail("transcribe", "E100", "No speech was detected. Record again in a quieter place.");
        return;
      }
      setTranscript(text.trim());
      setP("transcribe", "done");
    } catch (e) {
      fail("transcribe", "STT", e.message || "Could not convert the voice to text.");
    }
  }

  /* ---------------- STEP 2: load data + ask AI ---------------- */
  async function analyze() {
    setError(null);
    setResult(null);
    setPipe((p) => ({ ...p, data: "active", ai: "idle" }));

    // 2a. SQL data through your server route
    let customers, products;
    try {
      const r = await fetch(`${DATA_URL}?shopId=${encodeURIComponent(shopId)}`);
      if (!r.ok) throw new Error(`Data route returned ${r.status}.`);
      ({ customers, products } = await r.json());
      if (!customers?.length || !products?.length) {
        fail("data", "E205", "Your customer or product list is empty. Add data in the database first.");
        return;
      }
      setP("data", "done");
    } catch (e) {
      fail("data", "DB", e.message || "Could not load shop data.");
      return;
    }

    // 2b. AI call
    setP("ai", "active");
    try {
      const res = await fetch(AI_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${AI_KEY}` },
        body: JSON.stringify({
          model: AI_MODEL,
          temperature: 0,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: JSON.stringify({ transcript, customers, products }) },
          ],
        }),
      });
      if (!res.ok) throw new Error(`AI service returned ${res.status}.`);
      const json = await res.json();
      const parsed = extractJson(json.choices?.[0]?.message?.content ?? "");
      setResult(parsed);
      setP("ai", parsed.status === "failed" ? "error" : "done");
    } catch (e) {
      fail("ai", "AI", e.message || "The AI reply could not be read.");
    }
  }

  function reset() {
    cleanupAudio();
    setRecording(false);
    setSeconds(0);
    setTranscript("");
    setAudioUrl(null);
    setResult(null);
    setError(null);
    setPipe({ record: "idle", transcribe: "idle", data: "idle", ai: "idle" });
  }

  /* ---------------- derived ---------------- */
  const step1State = pipe.transcribe === "done" ? "done" : pipe.record === "error" || pipe.transcribe === "error" ? "error" : "active";
  const step2State = pipe.ai === "done" ? "done" : pipe.data === "error" || pipe.ai === "error" ? "error" : pipe.data === "active" || pipe.ai === "active" ? "active" : "idle";
  const busy = pipe.transcribe === "active" || pipe.data === "active" || pipe.ai === "active";

  const calcTotal = result?.items?.reduce((s, i) => s + (Number(i.amount) || 0), 0) ?? 0;
  const totalMismatch = result && Math.abs(calcTotal - Number(result.grand_total || 0)) > 0.01;

  /* ---------------- render ---------------- */
  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900 sm:px-6">
      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[280px_1fr]">
        {/* ---------- progress rail ---------- */}
        <aside className="lg:sticky lg:top-8 lg:self-start">
          <h1 className="text-xl font-semibold tracking-tight">Voice bill</h1>
          <p className="mt-1 text-sm text-slate-600">Say the customer and items. The bill is built for you to check.</p>

          <ol className="mt-6 space-y-6">
            {[1, 2].map((g) => {
              const items = PIPELINE.filter((p) => p.group === g);
              const gState = g === 1 ? step1State : step2State;
              return (
                <li key={g}>
                  <div className="flex items-center gap-3">
                    <Dot state={gState} />
                    <span className="text-sm font-semibold">
                      {g === 1 ? "Step 1: Record and transcribe" : "Step 2: Build the bill"}
                    </span>
                  </div>
                  <ul className="ml-3.5 mt-2 space-y-2 border-l-2 border-slate-200 pl-6">
                    {items.map((p) => (
                      <li key={p.key} className="flex items-center gap-2 text-sm">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            pipe[p.key] === "done"
                              ? "bg-emerald-500"
                              : pipe[p.key] === "active"
                              ? "bg-indigo-600 motion-safe:animate-pulse"
                              : pipe[p.key] === "error"
                              ? "bg-rose-500"
                              : "bg-slate-300"
                          }`}
                        />
                        <span className={pipe[p.key] === "idle" ? "text-slate-500" : "text-slate-900"}>{p.label}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* ---------- main ---------- */}
        <main className="space-y-6">
          {/* Step 1 */}
          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">Record the bill</h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Example: &quot;Rahim ke liye 2 kilo chini aur 1 litre sarson tel&quot;
                </p>
              </div>
              {(transcript || error || audioUrl) && !busy && !recording && (
                <button onClick={reset} className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
                  Start over
                </button>
              )}
            </div>

            <div className="mt-6 flex flex-col items-center gap-5">
              {/* level bars */}
              <div className="flex h-16 items-center gap-[3px]" aria-hidden="true">
                {Array.from({ length: BAR_COUNT }).map((_, i) => (
                  <span
                    key={i}
                    ref={(el) => (barsRef.current[i] = el)}
                    style={{ height: 6 }}
                    className={`w-1 rounded-full transition-colors ${recording ? "bg-indigo-500" : "bg-slate-300"}`}
                  />
                ))}
              </div>

              {/* record button */}
              <div className="relative">
                {recording && <span className="absolute inset-0 rounded-full bg-rose-400/40 motion-safe:animate-ping" />}
                <button
                  onClick={recording ? stopRecording : startRecording}
                  disabled={busy}
                  aria-label={recording ? "Stop recording" : "Start recording"}
                  className={`relative flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg transition focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 disabled:cursor-not-allowed disabled:opacity-50 ${
                    recording ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"
                  }`}
                >
                  {recording ? (
                    <span className="h-6 w-6 rounded-sm bg-white" />
                  ) : (
                    <svg className="h-9 w-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                      <path d="M5 11a7 7 0 0014 0M12 18v3" />
                    </svg>
                  )}
                </button>
              </div>

              <div className="text-center" aria-live="polite">
                <p className="text-2xl font-semibold tabular-nums">{fmtTime(seconds)}</p>
                <p className="mt-0.5 text-sm text-slate-600">
                  {recording
                    ? "Listening. Tap to stop."
                    : pipe.transcribe === "active"
                    ? "Converting your voice to text..."
                    : pipe.transcribe === "done"
                    ? "Text is ready. Check it below."
                    : "Tap the microphone and speak."}
                </p>
              </div>

              {audioUrl && !recording && <audio controls src={audioUrl} className="h-10 w-full max-w-sm" />}
            </div>

            {/* transcript */}
            {pipe.transcribe === "active" && (
              <div className="mt-6 space-y-2" aria-hidden="true">
                <div className="h-3 w-full rounded bg-slate-200 motion-safe:animate-pulse" />
                <div className="h-3 w-5/6 rounded bg-slate-200 motion-safe:animate-pulse" />
              </div>
            )}

            {transcript && (
              <div className="mt-6">
                <label htmlFor="transcript" className="text-sm font-medium">
                  What we heard
                </label>
                <textarea
                  id="transcript"
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  rows={3}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-base focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <p className="mt-1 text-xs text-slate-500">Fix any wrong name or number before you continue.</p>
              </div>
            )}

            {error && ["record", "transcribe"].includes(error.stage) && <ErrorBox error={error} />}
          </section>

          {/* Step 2 */}
          <section className={`rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6 ${pipe.transcribe !== "done" && !result ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Build the bill</h2>
                <p className="mt-0.5 text-sm text-slate-600">We match your text with your customers and products.</p>
              </div>
              <button
                onClick={analyze}
                disabled={!transcript.trim() || busy || recording}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {(pipe.data === "active" || pipe.ai === "active") && (
                  <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" />
                )}
                {pipe.data === "active" ? "Loading shop data..." : pipe.ai === "active" ? "Matching items..." : result ? "Build again" : "Build bill"}
              </button>
            </div>

            {error && ["data", "ai"].includes(error.stage) && <ErrorBox error={error} />}

            {result && (
              <div className="mt-6 space-y-5">
                {/* overall status */}
                <div className={`flex flex-wrap items-center gap-3 rounded-xl px-4 py-3 ring-1 ring-inset ${STATUS_TONE[result.status] ?? STATUS_TONE.failed}`}>
                  <span className="font-semibold">{STATUS_LABEL[result.status] ?? "Check result"}</span>
                  <Chip className={codeTone(result.status_code)}>{result.status_code}</Chip>
                  {result.detected_language && <span className="text-sm opacity-80">{result.detected_language}</span>}
                </div>

                {/* customer */}
                {result.customer && (
                  <div className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm text-slate-500">Customer</p>
                      <Chip className={codeTone(result.customer.status_code)}>{result.customer.status_code}</Chip>
                    </div>
                    <p className="mt-1 text-lg font-semibold">{result.customer.name || "Not found"}</p>
                    <p className="text-sm text-slate-600">
                      {[result.customer.customer_id && `ID ${result.customer.customer_id}`, result.customer.phone, result.customer.address].filter(Boolean).join("  |  ") || "No details"}
                    </p>
                    {result.customer.status === "new_customer_detected" && (
                      <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                        This customer is not in your list.
                        {result.customer.missing_fields?.length > 0 && ` Still needed: ${result.customer.missing_fields.join(", ")}.`} Confirm the details before saving them.
                      </p>
                    )}
                  </div>
                )}

                {/* items */}
                {result.items?.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[560px] text-left text-sm">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Item</th>
                          <th className="px-4 py-2.5 font-medium">Qty</th>
                          <th className="px-4 py-2.5 text-right font-medium">Rate</th>
                          <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {result.items.map((it, i) => (
                          <tr key={i}>
                            <td className="px-4 py-3">
                              <p className="font-medium">{it.product_name || "Unknown item"}</p>
                              <p className="text-xs text-slate-500">&quot;{it.spoken_text}&quot;</p>
                            </td>
                            <td className="px-4 py-3 tabular-nums">{it.quantity} {it.unit}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{money(it.unit_price)}</td>
                            <td className="px-4 py-3 text-right font-medium tabular-nums">{money(it.amount)}</td>
                            <td className="px-4 py-3"><Chip className={codeTone(it.status_code)}>{it.status_code}</Chip></td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50">
                          <td colSpan={3} className="px-4 py-3 text-right font-semibold">Total</td>
                          <td className="px-4 py-3 text-right text-base font-semibold tabular-nums">{money(calcTotal)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}

                {totalMismatch && (
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    The AI total ({money(result.grand_total)}) did not match the item amounts. The total above is recalculated from the items.
                  </p>
                )}

                {/* issues */}
                {result.issues?.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold">To fix before saving</h3>
                    <ul className="mt-2 space-y-2">
                      {result.issues.map((is, i) => (
                        <li key={i} className="rounded-xl border border-slate-200 p-3">
                          <div className="flex items-center gap-2">
                            <Chip className={codeTone(is.code)}>{is.code}</Chip>
                            <span className="text-sm">{is.message}</span>
                          </div>
                          {is.question && <p className="mt-1.5 text-sm font-medium text-indigo-700">{is.question}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.status === "success" && (
                  <p className="text-sm text-slate-600">Everything matched. Review the bill, then save it from your app.</p>
                )}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}

function ErrorBox({ error }) {
  return (
    <div role="alert" className="mt-5 flex gap-3 rounded-xl bg-rose-50 p-4 text-rose-900 ring-1 ring-inset ring-rose-200">
      <span className="mt-0.5 font-semibold">{error.code}</span>
      <p className="text-sm">{error.message}</p>
    </div>
  );
}