"use client";

import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from "react";

const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const STT_MODEL = "whisper-large-v3";
const GROQ_KEY = process.env.NEXT_PUBLIC_GROQ_API_KEY;
const BAR_COUNT = 28;

const fmtTime = (s) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function Voiceinput({ onTranscribed, step, setStep, onReset, setTranscript, transcript }) {
    const [recording, setRecording] = useState(false);
    const [transcribing, setTranscribing] = useState(false);
    const [seconds, setSeconds] = useState(0);
    // const [transcript, setTranscript] = useState("");
    const [audioUrl, setAudioUrl] = useState(null);
    const [error, setError] = useState(null);

    const recorderRef = useRef(null);
    const streamRef = useRef(null);
    const chunksRef = useRef([]);
    const ctxRef = useRef(null);
    const rafRef = useRef(null);
    const timerRef = useRef(null);
    const barsRef = useRef([]);

    useEffect(() => () => cleanupAudio(), []);

    function cleanupAudio() {
        cancelAnimationFrame(rafRef.current);
        clearInterval(timerRef.current);
        streamRef.current?.getTracks().forEach((t) => t.stop());
        ctxRef.current?.close().catch(() => { });
        barsRef.current.forEach((b) => b && (b.style.height = "6px"));
    }

    async function startRecording() {
        setError(null);
        setTranscript("");
        setAudioUrl(null);
        setSeconds(0);
        onTranscribed?.("");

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
            setError({
                code: "MIC",
                message: "Microphone access was blocked. Allow the microphone in your browser and try again.",
            });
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

        if (blob.size < 1500) {
            setError({
                code: "E100",
                message: "The recording is empty or too short. Hold the button and speak the full bill.",
            });
            return;
        }
        await transcribe(blob);
    }

    async function transcribe(blob) {
        setTranscribing(true);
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
            if (!res.ok) {
                throw new Error(
                    res.status === 429
                        ? "Too many requests. Wait a moment and try again."
                        : `Speech service returned ${res.status}.`
                );
            }

            const { text } = await res.json();
            if (!text?.trim()) {
                setError({
                    code: "E100",
                    message: "No speech was detected. Record again in a quieter place.",
                });
                return;
            }

            const cleanText = text.trim();
            setTranscript(cleanText);
            onTranscribed?.(cleanText);

        } catch (e) {
            setError({
                code: "STT",
                message: e.message || "Could not convert the voice to text.",
            });
        } finally {
            setTranscribing(false);
        }
    }
    const setNext = () => {
        if (step === 0) {
            if(transcribing === "Thank you."){
                return alert(" your are going with ai defult data so please record voice then next")
            }
            setStep(1)
        } else {
            return
        }

    }

    function handleReset() {
        cleanupAudio();
        setRecording(false);
        setTranscribing(false);
        setSeconds(0);
        setTranscript("");
        setAudioUrl(null);
        setError(null);
        onReset?.();
    }

    function handleTranscriptChange(val) {
        setTranscript(val);
        onTranscribed?.(val);
    }

    return (
        <section className="rounded-2xl bg-white p-5  ring-slate-200 sm:p-6">
            <div className="flex items-start justify-between gap-4">
                <div className="text-center">
                    <h2 className="text-primary font-bold text-4xl">Record the bill</h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                        Example: &quot;Rahim ke liye 2 kilo chini aur 1 litre sarson tel&quot;
                    </p>
                </div>
                {(transcript || error || audioUrl) && !transcribing && !recording && (
                    <Button
                        type="button"
                        onClick={handleReset}
                        className="text-[1rem] font-normal bg-red-500 cursor-pointer font-bold h-auto w-auto px-4 py-2 rounded-full"
                    >
                        Start Over
                    </Button>
                )}
            </div>

            <div className="mt-6 flex flex-col items-center gap-5">
                <div className="flex h-16 items-center gap-[3px]" aria-hidden="true">
                    {Array.from({ length: BAR_COUNT }).map((_, i) => (
                        <span
                            key={i}
                            ref={(el) => (barsRef.current[i] = el)}
                            style={{ height: 6 }}
                            className={`w-1 rounded-full transition-colors ${recording ? "bg-indigo-500" : "bg-slate-300"
                                }`}
                        />
                    ))}
                </div>

                <div className="relative">
                    {recording && (
                        <span className="absolute inset-0 rounded-full bg-rose-400/40 motion-safe:animate-ping" />
                    )}
                    <button
                        type="button"
                        onClick={recording ? stopRecording : startRecording}
                        disabled={transcribing}
                        aria-label={recording ? "Stop recording" : "Start recording"}
                        className={`relative flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg transition focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 disabled:cursor-not-allowed disabled:opacity-50 ${recording ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
                            }`}
                    >
                        {recording ? (
                            <span className="h-6 w-6 rounded-sm bg-white" />
                        ) : (
                            <svg
                                className="h-9 w-9"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                            >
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
                            : transcribing
                                ? "Converting your voice to text..."
                                : transcript
                                    ? "Text is ready. Check it below."
                                    : "Tap the microphone and speak."}
                    </p>
                </div>

                {audioUrl && !recording && (
                    <audio controls src={audioUrl} className="h-10 w-full max-w-sm" />
                )}
            </div>

            {transcribing && (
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
                        onChange={(e) => handleTranscriptChange(e.target.value)}
                        rows={3}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-base focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                        Fix any wrong name or number before you continue.
                    </p>
                </div>
            )}
            {transcript && (
                <div className="mt-6 flex w-full justify-center">
                    <Button onClick={(e) => setNext()} className={"px-8 py-6 rounded-full text-lg cursor-pointer bg-emerald-600"}>Create Bill</Button>
                </div>
            )}

            {error && (
                <div
                    role="alert"
                    className="mt-5 flex gap-3 rounded-xl bg-rose-50 p-4 text-rose-900 ring-1 ring-inset ring-rose-200"
                >
                    <span className="mt-0.5 font-semibold">{error.code}</span>
                    <p className="text-sm">{error.message}</p>
                </div>
            )}
        </section>
    );
}