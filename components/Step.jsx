"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const DEFAULT_STEPS = [
    {
        title: "Fetching Your Product",
        subtitle: "Fetching...",
        completedSubtitle: "Complete",
        description: "We are getting your product details.",
    },
    {
        title: "Analyze User",
        subtitle: "Analyzing...",
        completedSubtitle: "Complete",
        description: "Verifying whether the user already exists.",
    },
    {
        title: "Creating Bill",
        subtitle: "Almost ready",
        completedSubtitle: "Complete",
        description: "Creating your bill and receipt.",
    },
];

export default function Step({
    currentStep = 1,
    steps = DEFAULT_STEPS,
    onComplete,
    product,
    setProduct,
    user,
    setUser,
    result,
    setResult,
    transcript
}) {
    const router = useRouter();
    const visibleSteps = steps.slice(0, 3);
    const totalSteps = visibleSteps.length;

    const clampStep = (val) =>
        Math.min(Math.max(Number(val) || 1, 1), Math.max(totalSteps, 1));

    const [activeStep, setActiveStep] = useState(() => clampStep(currentStep));
    const [stepStatuses, setStepStatuses] = useState({});
    const [runError, setRunError] = useState("");

    useEffect(() => {
        if (!transcript?.trim()) return

        const abortController = new AbortController()

        const runProductData = async () => {
            let savedBillId = null

            try {
                const response = await fetch("/api/bill", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ input: transcript }),
                    signal: abortController.signal,
                })

                if (!response.ok) {
                    const error = await response.json().catch(() => null)
                    throw new Error(error?.message || `Bill API failed with status ${response.status}`)
                }
                if (!response.body) {
                    throw new Error("Bill API returned no stream")
                }

                const reader = response.body.getReader()
                const decoder = new TextDecoder()
                let buffer = ""

                while (true) {
                    const { done, value } = await reader.read()
                    buffer += decoder.decode(value || new Uint8Array(), { stream: !done })

                    let newlineIndex = buffer.indexOf("\n")
                    while (newlineIndex !== -1) {
                        const line = buffer.slice(0, newlineIndex).trim()
                        buffer = buffer.slice(newlineIndex + 1)
                        newlineIndex = buffer.indexOf("\n")

                        if (!line) continue

                        const update = JSON.parse(line)
                        if (update.step === "step1") {
                            setStepStatuses((current) => ({ ...current, step1: update.status }))
                            if (update.status === "success") {
                                setProduct?.(update.data)
                                setActiveStep(2)
                            }
                        }
                        if (update.step === "step2") {
                            setStepStatuses((current) => ({ ...current, step2: update.status }))
                            if (update.status === "success") {
                                setUser?.(update.data)
                                setActiveStep(3)
                            }
                        }
                        if (update.step === "step3") {
                            setStepStatuses((current) => ({ ...current, step3: update.status }))
                            if (update.status === "success") {
                                setResult?.(update.data)
                                if (typeof update.data?.bill?.txn_id === "string") {
                                    savedBillId = update.data.bill.txn_id
                                }
                            }
                            if (update.status === "failed") {
                                setRunError(update.error || "Creating the bill failed")
                            }
                        }
                        if (update.step === "all" && update.status === "completed") {
                            setActiveStep(4)
                            if (savedBillId) {
                                router.push(`/bill/${encodeURIComponent(savedBillId)}`)
                            }
                            onComplete?.()
                        }
                        if (update.step === "error") {
                            setRunError(update.error || "Bill processing failed")
                        }
                    }

                    if (done) break
                }
            } catch (error) {
                if (error.name !== "AbortError") {
                    setRunError(error.message)
                }
            }
        }

        runProductData()
        return () => abortController.abort()
    }, [transcript, setProduct, setUser, setResult, onComplete, router])

    const currentStepData =
        visibleSteps[Math.min(activeStep - 1, totalSteps - 1)] || null;



    return (
        <div className="flex gap-4 w-full grid justify-center md:max-w-4xl items-center">
            {/* Stepper Card */}
            <div className="w-full p-6">
                <div className="flex flex-col space-y-5">
                    {visibleSteps.map((step, index) => {
                        const stepNumber = index + 1;
                        const isCompleted = activeStep > stepNumber;
                        const isActive = activeStep === stepNumber;
                        const isPending = activeStep < stepNumber;
                        const hasNextStep = index < totalSteps - 1;
                        const stepStatus = stepStatuses[`step${stepNumber}`];
                        const displaySubtitle = isCompleted
                            ? step.completedSubtitle ?? "Complete"
                            : stepStatus === "failed"
                                ? "Failed"
                            : step.subtitle;

                        return (
                            <div
                                key={step.id ?? stepNumber}
                                className={`relative flex items-start gap-4 transition-all duration-500 ${isPending
                                    ? "opacity-40 blur-[0.5px]"
                                    : "opacity-100 blur-0"
                                    }`}
                            >
                                {/* Vertical Connecting Line */}
                                {hasNextStep && (
                                    <div
                                        aria-hidden="true"
                                        className={`absolute left-[13px] top-8 w-[1.5px] h-6 transition-colors duration-500 ${isCompleted ? "bg-emerald-500" : "bg-black/15"
                                            }`}
                                    />
                                )}

                                {/* Step Status Indicator */}
                                <div className="relative flex items-center justify-center w-7 h-7 shrink-0 mt-0.5">
                                    {isActive && (
                                        <>
                                            <span className="absolute inset-0 rounded-full bg-black/20 blur-md animate-pulse" />
                                            <span className="w-7 h-7 rounded-full border-2 border-black/20 border-t-black animate-spin" />
                                            <span className="absolute w-2 h-2 rounded-full bg-black" />
                                        </>
                                    )}

                                    {isCompleted && (
                                        <div className="flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500 text-white shadow-[0_0_12px_rgba(16,185,129,0.35)] transition-transform duration-300 scale-100">
                                            <svg
                                                className="w-3.5 h-3.5 stroke-[2.5]"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    d="M5 13l4 4L19 7"
                                                />
                                            </svg>
                                        </div>
                                    )}

                                    {isPending && (
                                        <div className="flex items-center justify-center w-7 h-7 rounded-full border border-black/25 bg-black/5 text-xs font-medium text-black/60">
                                            {stepNumber}
                                        </div>
                                    )}
                                </div>

                                {/* Step Text Content */}
                                <div className="flex flex-col">
                                    <span
                                        className={`text-sm font-medium tracking-wide transition-colors duration-300 ${isActive || isCompleted
                                            ? "text-black"
                                            : "text-black/60"
                                            }`}
                                    >
                                        {step.title}
                                    </span>
                                    {displaySubtitle && (
                                        <span
                                            className={`text-xs flex mt-0.5 transition-colors duration-300 ${isCompleted
                                                ? "text-emerald-600 font-medium"
                                                : "text-black/50"
                                                }`}
                                        >
                                            {displaySubtitle}
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
            <div className="bottom w-full flex flex-col items-center">

                {/* Active / Latest Step Detail Card */}
                {currentStepData?.description && (
                    <div className="w-full p-6">
                        <p className="text-xl sm:text-2xl font-medium text-black/80 leading-snug">
                            {currentStepData.description}
                        </p>
                    </div>
                )}
                {runError && (
                    <p role="alert" className="w-full px-6 text-sm text-red-600">
                        {runError}
                    </p>
                )}
                {/* {currentStepData.description === "Creating your bill and receipt." && (<div className="buttons w-full flex gap-6 justify-center">
                    <Button className={"py-6 px-8 rounded-full text-lg cursor-pointer "}>Next</Button>
                    <Button className={"py-6 px-8 rounded-full text-lg cursor-pointer bg-emerald-600  hover:bg-emerald-600/50"}>Print</Button>

                </div>)} */}

            </div>

        </div>
    );
}