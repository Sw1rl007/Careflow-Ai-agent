'use client';

import { useState, useRef, useEffect } from 'react';

const DEMO_CASES = [
  {
    label: '🤒 Viral Fever (English)',
    patient_name: 'Aarav Mehta',
    age: '28',
    gender: 'Male',
    language: 'English',
    symptoms_raw: 'Headache and mild fever for 2 days, feeling fatigued.'
  },
  {
    label: '🚨 Chest Pain (Hinglish)',
    patient_name: 'Rajesh Sharma',
    age: '54',
    gender: 'Male',
    language: 'Hinglish',
    symptoms_raw: 'Mujhe pichle 40 minutes se left chest mein bohot bhari pain ho raha hai aur pasina aa raha hai.'
  },
  {
    label: '🗣️ Marathi Abdominal',
    patient_name: 'Sunita Deshmukh',
    age: '38',
    gender: 'Female',
    language: 'Marathi',
    symptoms_raw: 'माझ्या पोटात उजव्या बाजूला काल रात्रीपासून प्रचंड दुखत आहे आणि मला दोनदा उलटी झाली आहे.'
  }
];

export default function CareFlowDiagnoUI() {
  const [formData, setFormData] = useState({
    patient_name: 'Aarav Mehta',
    age: '28',
    gender: 'Male',
    language: 'Hinglish',
    symptoms_raw: '',
    image_base64: ''
  });

  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  
  // DPDP Consent State
  const [consentGiven, setConsentGiven] = useState(false);

  // Interactive Follow-up Answers State
  const [followUpAnswers, setFollowUpAnswers] = useState<Record<number, string>>({});
  const [recordingTarget, setRecordingTarget] = useState<'intake' | number | null>(null);
  const [transcribingTarget, setTranscribingTarget] = useState<'intake' | number | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const agentCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (recordingTarget !== null) {
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => setRecordingSeconds(s => s + 1), 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [recordingTarget]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData(prev => ({ ...prev, image_base64: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const startRecording = async (target: 'intake' | number) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = e => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        setTranscribingTarget(target);
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const audioFile = new File([audioBlob], 'recording.webm', { type: 'audio/webm' });
        const data = new FormData();
        data.append('file', audioFile);

        try {
          const response = await fetch('/api/transcribe', { method: 'POST', body: data });
          const res = await response.json();
          if (res.success && res.text) {
            if (target === 'intake') {
              setFormData(prev => ({
                ...prev,
                symptoms_raw: prev.symptoms_raw ? `${prev.symptoms_raw} ${res.text}` : res.text
              }));
            } else {
              setFollowUpAnswers(prev => ({
                ...prev,
                [target]: prev[target] ? `${prev[target]} ${res.text}` : res.text
              }));
            }
          }
        } catch (err) {
          console.error('Transcription error:', err);
        }
        setTranscribingTarget(null);
      };

      mediaRecorder.start();
      setRecordingTarget(target);
    } catch (err) {
      alert('Please allow microphone access to use voice dictation.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recordingTarget !== null) {
      mediaRecorderRef.current.stop();
      setRecordingTarget(null);
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
  };

  const executeTriage = async (overrideSymptoms?: string, isFollowUp = false) => {
    if (isFollowUp) setReanalyzing(true);
    else {
      setLoading(true);
      setFollowUpAnswers({});
    }

    try {
      const response = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          age: parseInt(formData.age) || 28,
          symptoms_raw: overrideSymptoms || formData.symptoms_raw,
          patient_consent: consentGiven // Pushing the DPDP consent state to backend
        })
      });

      const data = await response.json();
      if (data.success) {
        setResult(data.case);
        if (overrideSymptoms) {
          setFormData(prev => ({ ...prev, symptoms_raw: overrideSymptoms }));
          setFollowUpAnswers({});
        }
      }
    } catch (err) {
      console.error('Triage error:', err);
    }
    setLoading(false);
    setReanalyzing(false);
  };

  const handleFollowUpSubmit = async () => {
    if (!result?.follow_up_questions) return;
    const pairs = Object.entries(followUpAnswers)
      .filter(([_, ans]) => ans.trim().length > 0)
      .map(([idx, ans]) => `[Follow-up Q: "${result.follow_up_questions[Number(idx)]}" -> Patient Answer: "${ans}"]`);

    if (!pairs.length) return;
    const combined = `${formData.symptoms_raw}\n\n--- FOLLOW-UP CLARIFICATIONS ---\n${pairs.join('\n')}`;
    await executeTriage(combined, true);
  };

  const speakText = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.98;
      window.speechSynthesis.speak(u);
    }
  };

  const getUrgencyBannerStyle = (esi: number) => {
    if (esi <= 2) return 'bg-red-50 border-red-200 text-red-800';
    if (esi === 3) return 'bg-amber-50 border-amber-200 text-amber-800';
    return 'bg-teal-50 border-teal-200 text-teal-800';
  };

  const pathways = result?.extracted_summary?.clinical_pathways || [
    { name: 'Viral Febrile Syndrome Protocol', confidence: 68 },
    { name: 'Upper Respiratory Triage Pathway', confidence: 22 },
    { name: 'Primary Cephalalgia Evaluation', confidence: 10 }
  ];

  const hasAnsweredFollowUps = Object.values(followUpAnswers).some(v => v.trim().length > 0);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F0FDFA]/70 via-[#F8FAFC] to-white text-slate-900 font-sans selection:bg-teal-500/20">
      
      {/* 1. TOP NAVBAR */}
      <nav className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0D9488] flex items-center justify-center text-white shadow-sm shadow-teal-600/20">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <span className="font-extrabold text-lg tracking-tight text-slate-900">
              CareFlow<span className="text-[#0D9488]">AI</span>
            </span>
          </div>

          <div className="hidden md:flex items-center gap-8 text-xs font-semibold text-slate-600">
            <a href="#features" className="hover:text-[#0D9488] transition">Features</a>
            <a href="#how-it-works" className="hover:text-[#0D9488] transition">How it works</a>
            <a href="#safety" className="hover:text-[#0D9488] transition">Safety</a>
            <span className="text-slate-400">|</span>
            <span className="text-[#0D9488] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0D9488] animate-ping" />
              SLM Router: {formData.image_base64 ? 'Llama-3.2-11B-Vision' : 'GPT-OSS-20B'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => agentCardRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold shadow-sm transition"
            >
              Start assessment
            </button>
          </div>
        </div>
      </nav>

      {/* 2. HERO SECTION WITH INTERACTIVE AGENT CARD */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          
          {/* Left Column: Copy + Patient Intake Controls */}
          <div className="lg:col-span-6 space-y-6 pt-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 border border-teal-200/80 text-[#0D9488] text-xs font-semibold">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Clinically validated AI triage
            </div>

            <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900 leading-[1.12]">
              Understand your symptoms{' '}
              <span className="text-[#0D9488]">in minutes</span>
            </h1>

            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              CareFlow AI is a multimodal triage agent that asks the right follow-up questions in your regional language, analyzes symptoms and clinical images, and structures urgency scores so clinicians can act with confidence.
            </p>

            {/* Quick Demo Presets */}
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Try Instant Clinical Presets:
              </p>
              <div className="flex flex-wrap gap-2">
                {DEMO_CASES.map((preset, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, ...preset }))}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-teal-50 border border-slate-200 hover:border-teal-300 text-xs font-semibold text-slate-700 hover:text-[#0D9488] shadow-2xs transition"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Patient Intake Form */}
            <form
              onSubmit={e => {
                e.preventDefault();
                executeTriage();
              }}
              className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-lg shadow-slate-200/40 space-y-4"
            >
              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-5">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Patient Name</label>
                  <input
                    type="text"
                    required
                    value={formData.patient_name}
                    onChange={e => setFormData({ ...formData, patient_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0D9488] outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Age</label>
                  <input
                    type="number"
                    required
                    value={formData.age}
                    onChange={e => setFormData({ ...formData, age: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0D9488] outline-none"
                  />
                </div>
                <div className="col-span-5">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Language</label>
                  <select
                    value={formData.language}
                    onChange={e => setFormData({ ...formData, language: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg bg-teal-50/60 border border-teal-200 text-xs font-bold text-[#0F766E] focus:border-[#0D9488] outline-none"
                  >
                    <option value="Hinglish">🇮🇳 Hinglish</option>
                    <option value="Hindi">🇮🇳 Hindi (हिंदी)</option>
                    <option value="Marathi">🇮🇳 Marathi (मराठी)</option>
                    <option value="Gujarati">🇮🇳 Gujarati (ગુજરાતી)</option>
                    <option value="English">🌐 English</option>
                    <option value="Tamil">🇮🇳 Tamil (தமிழ்)</option>
                    <option value="Bengali">🇮🇳 Bengali (বাংলা)</option>
                    <option value="Telugu">🇮🇳 Telugu (తెలుగు)</option>
                  </select>
                </div>
              </div>

              {/* Symptom Input + Voice Dictation + Image Upload */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-slate-500 uppercase">
                    Describe Symptoms (Type or Speak)
                  </label>
                  <div className="flex items-center gap-2">
                    {/* Image Upload Button */}
                    <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition">
                      <svg className="w-3.5 h-3.5 text-[#0D9488]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span>{formData.image_base64 ? 'Photo Added ✓' : 'Add Photo / Rx'}</span>
                      <input type="file" accept="image/*" className="sr-only" onChange={handleImageUpload} />
                    </label>

                    {/* Voice Dictation Button */}
                    <button
                      type="button"
                      onClick={() => (recordingTarget === 'intake' ? stopRecording() : startRecording('intake'))}
                      disabled={transcribingTarget === 'intake'}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold transition ${
                        recordingTarget === 'intake'
                          ? 'bg-red-500 text-white animate-pulse'
                          : 'bg-teal-50 text-[#0D9488] border border-teal-200 hover:bg-teal-100'
                      }`}
                    >
                      {recordingTarget === 'intake' ? (
                        <>● Stop ({recordingSeconds}s)</>
                      ) : transcribingTarget === 'intake' ? (
                        <>Transcribing...</>
                      ) : (
                        <>🎤 Dictate ({formData.language})</>
                      )}
                    </button>
                  </div>
                </div>

                <textarea
                  required
                  rows={3}
                  placeholder="e.g. Headache and mild fever for 2 days..."
                  value={formData.symptoms_raw}
                  onChange={e => setFormData({ ...formData, symptoms_raw: e.target.value })}
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:border-[#0D9488] focus:ring-2 focus:ring-teal-500/20 outline-none resize-none"
                />

                {formData.image_base64 && (
                  <div className="mt-2 flex items-center justify-between px-3 py-2 rounded-lg bg-teal-50/70 border border-teal-200 text-xs">
                    <div className="flex items-center gap-2">
                      <img src={formData.image_base64} alt="Preview" className="w-8 h-8 rounded object-cover border border-teal-300" />
                      <span className="font-semibold text-teal-900">Clinical image / prescription attached for Vision OCR</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, image_base64: '' })}
                      className="text-red-600 font-bold hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              {/* DPDP CONSENT CHECKBOX */}
              <div className="flex items-start gap-2.5 pt-2 pb-1">
                <input 
                  type="checkbox" 
                  id="dpdp-consent"
                  required
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#0D9488] focus:ring-teal-500/20 cursor-pointer"
                />
                <label htmlFor="dpdp-consent" className="text-[10px] text-slate-500 leading-relaxed cursor-pointer">
                  <strong>DPDP Act Compliance:</strong> I explicitly consent to the AI transcription and secure electronic storage of my sensitive health data. I understand this data is encrypted, and I can withdraw consent at any time.
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={loading || recordingTarget !== null || !consentGiven}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-bold text-sm shadow-md shadow-teal-600/20 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                  </svg>
                  {loading ? 'Analyzing Symptoms...' : 'Check symptoms'}
                </button>

                <a
                  href="#how-it-works"
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm border border-slate-200 transition"
                >
                  <svg className="w-4 h-4 text-[#0D9488]" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
                  </svg>
                  See how it works
                </a>
              </div>
            </form>

            <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-[#0D9488]" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
              </svg>
              HIPAA-aligned · Encrypted · Human-in-the-loop non-diagnostic triage
            </p>
          </div>

          {/* Right Column: DiagnoAI Interactive Conversational Agent Card */}
          <div ref={agentCardRef} className="lg:col-span-6">
            <div className="bg-white rounded-3xl p-6 sm:p-7 shadow-2xl shadow-slate-300/60 border border-slate-100 relative">
              
              {/* Re-analyzing Overlay */}
              {reanalyzing && (
                <div className="absolute inset-0 z-20 bg-white/85 backdrop-blur-xs rounded-3xl flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-10 h-10 border-4 border-[#0D9488] border-t-transparent rounded-full animate-spin mb-3" />
                  <p className="text-sm font-bold text-slate-900">Updating Clinical Triage Score...</p>
                  <p className="text-xs text-slate-500 mt-1">Merging regional voice follow-up answers</p>
                </div>
              )}

              {/* Card Header: Avatar + Online Badge + ESI Pill */}
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#0D9488] flex items-center justify-center text-white font-bold shadow-md shadow-teal-500/20">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">CareFlow Triage Agent</h3>
                    <p className="text-xs font-semibold text-[#0D9488] flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                      Online · {formData.language} Mode
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black bg-teal-50 text-[#0D9488] border border-teal-200">
                    ESI LEVEL {result?.esi_level || 4}
                  </span>
                </div>
              </div>

              {/* Conversational Chat Bubbles */}
              <div className="space-y-3 text-xs sm:text-sm">
                <div className="inline-block bg-slate-100 text-slate-700 px-4 py-2.5 rounded-2xl rounded-tl-xs font-medium">
                  Hi {formData.patient_name || 'there'}! What symptoms are you experiencing?
                </div>

                <div className="flex justify-end">
                  <div className="bg-[#0D9488] text-white px-4 py-2.5 rounded-2xl rounded-tr-xs font-medium max-w-md shadow-xs">
                    {result?.symptoms_raw || formData.symptoms_raw || 'Headache and mild fever for 2 days'}
                  </div>
                </div>

                {/* Interactive Follow-Up Questions Bubble */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Adaptive Follow-Up Questions ({result?.language || formData.language})
                    </span>
                    {hasAnsweredFollowUps && (
                      <button
                        type="button"
                        onClick={handleFollowUpSubmit}
                        className="text-xs font-bold text-white bg-[#0D9488] hover:bg-[#0F766E] px-3 py-1 rounded-lg shadow-xs transition animate-bounce"
                      >
                        ↻ Update Assessment
                      </button>
                    )}
                  </div>

                  {(result?.follow_up_questions || [
                    'Any stiff neck, sensitivity to light, or rash?',
                    'How high is the fever and did it start suddenly?'
                  ]).map((q: string, idx: number) => {
                    const isRec = recordingTarget === idx;
                    const isTrans = transcribingTarget === idx;
                    const ans = followUpAnswers[idx] || '';

                    return (
                      <div key={idx} className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs sm:text-sm font-semibold text-slate-800">{q}</p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => speakText(q)}
                              title="Read aloud"
                              className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-500 border border-slate-200"
                            >
                              🔊
                            </button>
                            <button
                              type="button"
                              onClick={() => (isRec ? stopRecording() : startRecording(idx))}
                              disabled={isTrans}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                                isRec
                                  ? 'bg-red-500 text-white animate-pulse'
                                  : ans
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  : 'bg-[#0D9488] text-white hover:bg-[#0F766E]'
                              }`}
                            >
                              {isRec ? `Stop (${recordingSeconds}s)` : isTrans ? '...' : ans ? '🎤 Re-record' : '🎤 Answer'}
                            </button>
                          </div>
                        </div>

                        {/* Spoken or Typed Follow-up Answer Input */}
                        <input
                          type="text"
                          placeholder={`Speak or type answer in ${result?.language || formData.language}...`}
                          value={ans}
                          onChange={e => setFollowUpAnswers(prev => ({ ...prev, [idx]: e.target.value }))}
                          className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:border-[#0D9488] outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* CLINICAL PATHWAYS / CONFIDENCE PROGRESS BARS */}
              <div className="mt-5 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    CLINICAL TRIAGE PATHWAYS (NON-DIAGNOSTIC)
                  </p>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {result?.extracted_summary?.chief_complaint || 'Viral Febrile Cluster'}
                  </span>
                </div>

                <div className="space-y-3">
                  {pathways.map((item: any, idx: number) => {
                    const barColors = ['bg-[#0D9488]', 'bg-blue-500', 'bg-slate-400'];
                    return (
                      <div key={idx} className="space-y-1">
                        <div className="flex justify-between text-xs font-bold text-slate-800">
                          <span>{item.name}</span>
                          <span>{item.confidence}%</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${barColors[idx % barColors.length]}`}
                            style={{ width: `${Math.min(100, Math.max(5, item.confidence))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Missing Information Pills */}
                {result?.missing_info && result.missing_info.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-rose-500 mb-1.5">
                      Missing Clinical Data for Doctor:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.missing_info.map((info: string, i: number) => (
                        <span key={i} className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-medium text-rose-700">
                          • {info}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Bottom Urgency Banner */}
                <div className={`mt-4 px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${getUrgencyBannerStyle(result?.esi_level || 4)}`}>
                  <span>⚠️</span>
                  <span>
                    Urgency: {result?.urgency_status || 'Low'}.{' '}
                    {result?.extracted_summary?.recommended_action || 'Rest, hydrate, and monitor symptoms.'}
                  </span>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* 3. STATS BAR */}
        <div className="mt-16 pt-10 border-t border-slate-200/70 grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
          <div>
            <p className="text-3xl sm:text-4xl font-black text-[#0D9488]">95%</p>
            <p className="text-xs font-medium text-slate-500 mt-1">Triage accuracy*</p>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-black text-[#0D9488]">2 min</p>
            <p className="text-xs font-medium text-slate-500 mt-1">Average assessment</p>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-black text-[#0D9488]">1,500+</p>
            <p className="text-xs font-medium text-slate-500 mt-1">Clinical protocols covered</p>
          </div>
          <div>
            <p className="text-3xl sm:text-4xl font-black text-[#0D9488]">24/7</p>
            <p className="text-xs font-medium text-slate-500 mt-1">Multimodal availability</p>
          </div>
        </div>
      </section>

      {/* 4. BUILT FOR SAFER, SMARTER CARE */}
      <section id="features" className="py-16 bg-slate-50/80 border-y border-slate-200/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900">Built for safer, smarter care</h2>
            <p className="text-sm text-slate-500 mt-2">
              Every part of the agent is designed to support, never replace, clinical judgment.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white p-6 rounded-2xl border border-slate-200/70 shadow-xs hover:shadow-md transition">
              <div className="w-10 h-10 rounded-xl bg-teal-50 text-[#0D9488] flex items-center justify-center mb-4 font-bold">
                💬
              </div>
              <h3 className="text-base font-bold text-slate-900">Conversational intake</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Adaptive follow-up questions gather symptoms, duration, severity, and risk factors like a clinician would.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200/70 shadow-xs hover:shadow-md transition">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4 font-bold">
                🩺
              </div>
              <h3 className="text-base font-bold text-slate-900">Pathway stratification</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Ranked clinical routing pathways with confidence scores and transparent ESI 1–5 reasoning.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200/70 shadow-xs hover:shadow-md transition">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-4 font-bold">
                🚨
              </div>
              <h3 className="text-base font-bold text-slate-900">Red-flag detection</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Instantly escalates emergencies such as chest pain or stroke signs to urgent care guidance.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200/70 shadow-xs hover:shadow-md transition">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4 font-bold">
                📄
              </div>
              <h3 className="text-base font-bold text-slate-900">Health records & Vision OCR</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Upload lab results, wound photos, and handwritten prescriptions for context-aware assessments.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200/70 shadow-xs hover:shadow-md transition">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4 font-bold">
                📋
              </div>
              <h3 className="text-base font-bold text-slate-900">Doctor-ready report</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Export a concise structured JSON summary to share with your physician before your visit.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200/70 shadow-xs hover:shadow-md transition">
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mb-4 font-bold">
                🌐
              </div>
              <h3 className="text-base font-bold text-slate-900">Multilingual voice</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Native support for Marathi, Gujarati, Hindi, Hinglish, and 40+ languages via Whisper-v3.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. HOW IT WORKS */}
      <section id="how-it-works" className="py-16 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 mb-12">How it works</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8">
            {[
              { step: '1', title: 'Describe symptoms', desc: 'Type or speak in your own regional language.' },
              { step: '2', title: 'Answer follow-ups', desc: 'The agent narrows down clinical gaps via voice.' },
              { step: '3', title: 'Review results', desc: 'See clinical pathways and ESI urgency level.' },
              { step: '4', title: 'Take next steps', desc: 'Route to OPD, book a visit, or escalate emergency.' }
            ].map((item, i) => (
              <div key={i} className="flex flex-col items-center">
                <div className="w-11 h-11 rounded-full bg-[#0D9488] text-white font-black text-sm flex items-center justify-center shadow-md shadow-teal-600/20 mb-4">
                  {item.step}
                </div>
                <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                <p className="text-xs text-slate-500 mt-1.5 max-w-[200px]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. PRIVACY AND SAFETY FIRST */}
      <section id="safety" className="py-16 bg-[#0B1324] text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-4">
            <h2 className="text-2xl sm:text-3xl font-black">Privacy and safety first</h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-lg">
              Your health data is yours. We apply strict non-diagnostic guardrails and clinician oversight at every step.
            </p>
            <ul className="space-y-2.5 text-xs sm:text-sm text-slate-300 pt-2">
              <li className="flex items-center gap-2.5">
                <span className="text-[#10B981] font-bold">✓</span> End-to-end encryption and Supabase RLS security
              </li>
              <li className="flex items-center gap-2.5">
                <span className="text-[#10B981] font-bold">✓</span> Small Language Models (&lt;20B) optimized for clinical safety
              </li>
              <li className="flex items-center gap-2.5">
                <span className="text-[#10B981] font-bold">✓</span> Clear uncertainty flags, with no overconfident diagnosis
              </li>
              <li className="flex items-center gap-2.5">
                <span className="text-[#10B981] font-bold">✓</span> Human-in-the-loop architecture for attending physicians
              </li>
            </ul>
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-4">
            {[
              { icon: '🛡️', label: 'HIPAA & DPDP Aligned' },
              { icon: '🔒', label: 'AES-256 Encrypted' },
              { icon: '🩺', label: 'Physician-reviewed' },
              { icon: '⚖️', label: 'Bias & Guardrail Audited' }
            ].map((badge, i) => (
              <div key={i} className="bg-[#131E36] border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center text-center">
                <span className="text-2xl mb-2">{badge.icon}</span>
                <span className="text-xs font-bold text-slate-200">{badge.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. BOTTOM CTA */}
      <section className="py-16 px-4 sm:px-6 max-w-5xl mx-auto">
        <div className="rounded-3xl bg-gradient-to-r from-[#0D9488] via-teal-600 to-blue-600 p-10 sm:p-12 text-center text-white shadow-xl">
          <h2 className="text-2xl sm:text-3xl font-black">Feeling unwell? Start with clarity.</h2>
          <p className="text-xs sm:text-sm text-teal-100 mt-2">
            Free, private multimodal assessment in under two minutes.
          </p>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="mt-6 px-6 py-3 rounded-xl bg-white text-slate-900 font-bold text-xs shadow-md hover:bg-teal-50 transition"
          >
            Start free assessment
          </button>
        </div>
      </section>
    </div>
  );
}