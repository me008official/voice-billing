const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const ALLOWED_AUDIO_TYPES = new Set(["audio/webm", "audio/mp4"]);

export async function POST(request) {
    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES + 64 * 1024) {
        return Response.json({ message: "Recording is too large." }, { status: 413 });
    }

    if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) {
        return Response.json({ message: "Audio file is required." }, { status: 415 });
    }

    let formData;
    try {
        formData = await request.formData();
    } catch {
        return Response.json({ message: "Invalid audio upload." }, { status: 400 });
    }

    const file = formData.get("file");
    if (!(typeof File !== "undefined" && file instanceof File) || file.size === 0) {
        return Response.json({ message: "Audio file is required." }, { status: 400 });
    }
    if (file.size > MAX_AUDIO_BYTES) {
        return Response.json({ message: "Recording is too large." }, { status: 413 });
    }

    const contentType = file.type.split(";")[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_TYPES.has(contentType)) {
        return Response.json({ message: "Unsupported audio format." }, { status: 415 });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
        return Response.json({ message: "Speech service is not configured." }, { status: 500 });
    }

    const groqFormData = new FormData();
    const extension = contentType === "audio/mp4" ? "m4a" : "webm";
    groqFormData.append("file", file, `bill.${extension}`);
    groqFormData.append("model", "whisper-large-v3");
    groqFormData.append("temperature", "0");
    groqFormData.append("response_format", "json");

    let groqResponse;
    try {
        groqResponse = await fetch(GROQ_URL, {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}` },
            body: groqFormData,
        });
    } catch {
        return Response.json({ message: "Could not reach the speech service." }, { status: 502 });
    }

    if (!groqResponse.ok) {
        return Response.json(
            {
                message: groqResponse.status === 429
                    ? "Too many requests. Wait a moment and try again."
                    : "Speech service could not process the recording.",
            },
            { status: groqResponse.status === 429 ? 429 : 502 }
        );
    }

    let result;
    try {
        result = await groqResponse.json();
    } catch {
        return Response.json({ message: "Speech service returned an invalid response." }, { status: 502 });
    }

    if (typeof result.text !== "string") {
        return Response.json({ message: "Speech service returned an invalid response." }, { status: 502 });
    }

    return Response.json({ text: result.text }, { headers: { "Cache-Control": "no-store" } });
}
