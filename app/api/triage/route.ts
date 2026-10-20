import { NextResponse } from 'next/server';
import Groq from 'groq-sdk';
import { supabase } from '@/lib/supabase';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { patient_name, age, gender, language, symptoms_raw, image_base64, patient_consent } = body;

    const systemPrompt = `You are CareFlow AI, a clinically validated Human-in-the-Loop Healthcare Triage Agent.
    CRITICAL GUARDRAIL: You must NOT definitively diagnose diseases or prescribe medication.
    Your job is to structure patient symptoms, assign an Emergency Severity Index (ESI) score from 1 to 5, provide 3 non-diagnostic "clinical_pathways", and identify missing critical information.

    LOCALIZATION RULE:
    The patient's preferred language is "${language || 'English'}". You MUST write all strings inside the "follow_up_questions" array in "${language || 'English'}".

    IMAGE HANDLING RULES:
    1. If an image shows a physical symptom, analyze visual severity and factor it into the ESI score.
    2. If the image contains written text, extract 'Current Medications' or 'Medical History' via OCR.

    Output ONLY a valid JSON object matching this exact structure:
    {
      "extracted_summary": {
        "chief_complaint": "concise clinical summary in English",
        "timeline": "duration/onset",
        "recommended_action": "e.g., Rest, hydrate, and monitor OR Immediate ER evaluation"
      },
      "esi_level": 3,
      "urgency_status": "Urgent",
      "clinical_pathways": [
        {"name": "Primary Clinical Pathway / Syndrome Cluster", "confidence": 68}
      ],
      "conflicts": [{"flag": "Any ambiguity or red-flag note"}],
      "missing_info": ["Missing clinical item 1"],
      "follow_up_questions": [
        "Localized follow-up question 1 in ${language}"
      ]
    }`;

    let chatCompletion;

    if (image_base64) {
      chatCompletion = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: [{ type: 'text', text: `Patient: ${patient_name}, Age: ${age}, Gender: ${gender}. Symptoms (${language}): ${symptoms_raw}` }, { type: 'image_url', image_url: { url: image_base64 } }] as any }
        ],
        model: 'llama-3.2-11b-vision-preview',
        temperature: 0.2,
        response_format: { type: 'json_object' },
      });
    } else {
      chatCompletion = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Patient: ${patient_name}, Age: ${age}, Gender: ${gender}. Symptoms (${language}): ${symptoms_raw}` }
        ],
        model: 'openai/gpt-oss-20b',
        temperature: 0.2,
        response_format: { type: 'json_object' },
      });
    }

    const aiResponse = JSON.parse(chatCompletion.choices[0]?.message?.content || '{}');

    const enrichedSummary = {
      ...aiResponse.extracted_summary,
      clinical_pathways: aiResponse.clinical_pathways || [
        { name: 'General Clinical Evaluation', confidence: 70 }
      ]
    };

    // DPDP CONSENT CHECK: Only insert into Supabase if consent is explicitly granted
    if (patient_consent) {
      const { data, error } = await supabase
        .from('triage_cases')
        .insert([{
          patient_name, age, gender, language, symptoms_raw,
          extracted_summary: enrichedSummary,
          esi_level: aiResponse.esi_level,
          urgency_status: aiResponse.urgency_status,
          conflicts: aiResponse.conflicts,
          missing_info: aiResponse.missing_info,
          follow_up_questions: aiResponse.follow_up_questions,
          status: 'pending_review'
        }])
        .select();

      if (error) throw error;
      return NextResponse.json({ success: true, case: data[0] });
    } else {
      // Return transient data to the frontend without storing it
      return NextResponse.json({ 
        success: true, 
        case: {
          id: 'TRANSIENT-NO-CONSENT',
          patient_name, age, gender, language, symptoms_raw,
          extracted_summary: enrichedSummary,
          esi_level: aiResponse.esi_level,
          urgency_status: aiResponse.urgency_status,
          conflicts: aiResponse.conflicts,
          missing_info: aiResponse.missing_info,
          follow_up_questions: aiResponse.follow_up_questions
        } 
      });
    }

  } catch (error) {
    console.error("Triage AI Error:", error);
    return NextResponse.json({ success: false, error: "Failed to process triage case" }, { status: 500 });
  }
}