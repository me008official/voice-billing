"use client"

import React, { useState, useRef, useEffect } from "react";

export default function VoiceRecorder() {
  const [recording, setRecording] = useState(false);
  const [audioURL, setAudioURL] = useState("");
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const audioRef = useRef(null);
  const timerRef = useRef(null);
  const blobUrlRef = useRef("");

  const formatTime = (seconds) => {
    const min = Math.floor(seconds / 60);
    const sec = seconds % 60;

    return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  // Start recording
  const startRecording = async () => {
    try {
      setError("");

      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = "";
      }

      setAudioURL("");
      setDuration(0);
      setPlaying(false);
      chunksRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      streamRef.current = stream;

      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ].find((type) => MediaRecorder.isTypeSupported(type));

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );

      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType,
        });

        const url = URL.createObjectURL(blob);

        blobUrlRef.current = url;
        setAudioURL(url);

        stream.getTracks().forEach((track) => track.stop());
      };

      recorder.start();
      setRecording(true);

      timerRef.current = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);

    } catch (err) {
      setError("Microphone access failed. Please allow microphone permission.");
      console.error(err);
    }
  };

  // Stop recording
  const stopRecording = () => {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }

    clearInterval(timerRef.current);
    setRecording(false);
  };

  // Play / Pause
  const togglePlayback = async () => {
    if (!audioRef.current) return;

    if (audioRef.current.paused) {
      try {
        await audioRef.current.play();
      } catch {
        setError("Unable to play audio.");
      }
    } else {
      audioRef.current.pause();
    }
  };

  // Reset
  const resetRecording = () => {
    if (recording) {
      stopRecording();
    }

    audioRef.current?.pause();

    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = "";
    }

    setAudioURL("");
    setDuration(0);
    setPlaying(false);
    setError("");
  };

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);

      if (recorderRef.current?.state === "recording") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }

      streamRef.current?.getTracks().forEach((track) => track.stop());

      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#080b14] flex items-center justify-center p-4 sm:p-6 text-white">

      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-gradient-to-br from-[#171d30] to-[#101522] p-6 sm:p-8 shadow-2xl shadow-black/40">

        {/* Header */}
        <div className="flex items-center gap-3 mb-10">
          <div className="w-12 h-12 rounded-2xl bg-violet-600 flex items-center justify-center text-2xl shadow-lg shadow-violet-600/30">
            🎙
          </div>

          <div>
            <h1 className="text-lg font-bold tracking-tight">
              Voice Studio
            </h1>
            <p className="text-xs text-slate-400">
              Your personal audio recorder
            </p>
          </div>

          <div className="ml-auto">
            <span className="text-[10px] uppercase tracking-widest text-slate-500 border border-white/10 px-3 py-1.5 rounded-full">
              Local
            </span>
          </div>
        </div>

        {/* Recording Status */}
        <div className="flex items-center justify-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              recording
                ? "bg-red-500 animate-pulse"
                : "bg-emerald-400"
            }`}
          />

          <span className="text-xs font-semibold tracking-[0.2em] uppercase text-slate-400">
            {recording
              ? "Recording in progress"
              : audioURL
              ? "Recording completed"
              : "Ready to record"}
          </span>
        </div>

        {/* Timer */}
        <div className="text-center my-7">
          <h2 className="text-6xl sm:text-7xl font-semibold tracking-tighter tabular-nums">
            {formatTime(duration)}
          </h2>

          <p className="text-xs text-slate-500 mt-3">
            {recording
              ? "Keep speaking, we're listening..."
              : "Your recording time"}
          </p>
        </div>

        {/* Animated Waveform */}
        <div className="h-24 flex items-center justify-center gap-1.5 mb-8">
          {Array.from({ length: 35 }).map((_, i) => (
            <div
              key={i}
              className={`w-1.5 rounded-full transition-all duration-300 ${
                recording
                  ? "bg-violet-400 animate-pulse"
                  : audioURL
                  ? "bg-violet-500/70"
                  : "bg-slate-700"
              }`}
              style={{
                height: recording
                  ? `${15 + Math.random() * 65}px`
                  : `${10 + Math.abs(Math.sin(i * 0.5)) * 25}px`,
                animationDelay: `${i * 30}ms`,
              }}
            />
          ))}
        </div>

        {/* Main Record Button */}
        <button
          onClick={recording ? stopRecording : startRecording}
          className={`w-full py-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-3 transition-all duration-300 active:scale-95 ${
            recording
              ? "bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 shadow-lg shadow-red-500/20"
              : "bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-lg shadow-violet-600/25"
          }`}
        >
          {recording ? (
            <>
              <span className="w-3 h-3 bg-white rounded-sm" />
              Stop Recording
            </>
          ) : (
            <>
              <span className="text-lg">●</span>
              Start Recording
            </>
          )}
        </button>

        {/* Audio Player */}
        {audioURL && !recording && (
          <div className="mt-6 rounded-2xl bg-[#0b1020] border border-white/10 p-4">

            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold">
                  Your Recording
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Audio is ready to play
                </p>
              </div>

              <div className="w-10 h-10 rounded-xl bg-violet-500/15 flex items-center justify-center">
                🎵
              </div>
            </div>

            <audio
              ref={audioRef}
              src={audioURL}
              controls
              className="w-full h-10"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
            />

            <div className="grid grid-cols-3 gap-2 mt-4">

              <button
                onClick={togglePlayback}
                className="rounded-xl bg-violet-600/15 hover:bg-violet-600/25 text-violet-300 py-3 text-xs font-medium transition"
              >
                {playing ? "Ⅱ Pause" : "▶ Play"}
              </button>

              <a
                href={audioURL}
                download="voice-recording.webm"
                className="rounded-xl bg-white/5 hover:bg-white/10 text-center py-3 text-xs font-medium text-slate-300 transition"
              >
                ↓ Download
              </a>

              <button
                onClick={resetRecording}
                className="rounded-xl bg-white/5 hover:bg-red-500/15 hover:text-red-400 text-slate-300 py-3 text-xs font-medium transition"
              >
                ↻ Reset
              </button>

            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <p className="text-red-400 text-xs text-center mt-4">
            {error}
          </p>
        )}

        {/* Footer */}
        <div className="border-t border-white/10 mt-8 pt-5 text-center">
          <p className="text-xs text-slate-500">
            🔒 Private recording · No API calls · No uploads
          </p>
        </div>

      </div>
    </div>
  );
}
