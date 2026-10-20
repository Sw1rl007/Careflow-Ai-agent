import { NextResponse } from 'next/server';
import Groq from 'groq-sdk';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File;

    if (!file) {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 });
    }

    // Force Whisper to use Hindi context to prevent Urdu script fallback for Hinglish/Hindi
    const transcription = await groq.audio.transcriptions.create({
      file: file,
      model: "whisper-large-v3",
      response_format: "json",
      language: "hi", 
      prompt: "Yeh Hinglish mein medical symptoms hain jaise bukhar, dard, saans phoolna, aur chakkar aana."
    });

    return NextResponse.json({ success: true, text: transcription.text });
  } catch (error) {
    console.error("Transcription Error:", error);
    return NextResponse.json({ success: false, error: "Failed to transcribe audio" }, { status: 500 });
  }
}