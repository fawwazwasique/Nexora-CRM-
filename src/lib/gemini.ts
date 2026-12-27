import { GoogleGenAI } from '@google/genai';

export const aiClient = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export async function generateBusinessInsight(prompt: string, contextJson: string): Promise<string> {
  const interaction = await aiClient.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are NEXORA Executive Analytics Advisor for an automotive spare-parts distributor in the UAE (currency: AED). Provide concise, factual, explainable recommendations strictly grounded in the provided transactional database metrics. Never fabricate numbers not present in the context. Format clearly with short headings and concrete action items.',
    input: `Database Context:\n${contextJson}\n\nQuestion:\n${prompt}`,
    store: false,
  });

  return interaction.output_text ?? 'No analytical output returned.';
}

export interface PromoVideoScript {
  brandTagline: string;
  mottoHeadline: string;
  mottoSubline: string;
  inventoryHeadline: string;
  inventoryPoints: string[];
  workflowHeadline: string;
  workflowSteps: string[];
  metricsHeadline: string;
  closingHeadline: string;
  closingCta: string;
  narrationLines: string[];
}

export async function generatePromoVideoScript(
  audiencePrompt: string,
  orgName: string,
  industry: string,
): Promise<PromoVideoScript> {
  const interaction = await aiClient.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You write clear, energetic, executive motion-graphics video copy for NEXORA — Unified Business Operations Platform & Business Intelligence Suite. Keep every visual headline under 7 words, every bullet under 4 words, and every subline under 15 words. Also provide exactly 8 complete, engaging, well-elaborated voiceover narrationLines (one for each scene: 1 Logo Reveal & Welcome, 2 Why We Built NEXORA & Motto, 3 Inventory Ledger & FIFO Engine, 4 CRM & Sales Fulfillment, 5 Procurement & Quality Control, 6 Warehouse & Freight Logistics, 7 Finance & Live Intelligence, 8 Closing Call to Action). Each narration line should be 26 to 34 words—explaining clearly what problem it solves, how the feature works, and the real business benefit in ~10 to 12 seconds per chapter. Return strictly valid JSON matching the schema.',
    input: `Organization: ${orgName}\nIndustry: ${industry}\nCreative direction: ${audiencePrompt || 'Introduce NEXORA properly from start to finish: our motto, why it was built, how every department works together, and the real-world value for the business.'}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          brandTagline: { type: 'string' },
          mottoHeadline: { type: 'string' },
          mottoSubline: { type: 'string' },
          inventoryHeadline: { type: 'string' },
          inventoryPoints: { type: 'array', items: { type: 'string' } },
          workflowHeadline: { type: 'string' },
          workflowSteps: { type: 'array', items: { type: 'string' } },
          metricsHeadline: { type: 'string' },
          closingHeadline: { type: 'string' },
          closingCta: { type: 'string' },
          narrationLines: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'brandTagline',
          'mottoHeadline',
          'mottoSubline',
          'inventoryHeadline',
          'inventoryPoints',
          'workflowHeadline',
          'workflowSteps',
          'metricsHeadline',
          'closingHeadline',
          'closingCta',
          'narrationLines',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('No video script returned from AI model.');
  }
  return JSON.parse(text) as PromoVideoScript;
}

export const ALLOWED_TTS_VOICES = ['Kore', 'Charon', 'Puck', 'Fenrir', 'Zephyr'] as const;
export type TtsVoice = (typeof ALLOWED_TTS_VOICES)[number];

export async function generatePromoVoiceover(
  text: string,
  voice: TtsVoice = 'Zephyr',
): Promise<{ data: string; mimeType: string }> {
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text,
        annotations: [
          {
            type: 'speech_metadata',
            style: 'High-energy, enthusiastic, upbeat modern tech launch presenter with crisp pacing and bold excitement',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'en-US',
          voice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('No voiceover audio returned from speech model.');
  }
  return {
    data: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
  };
}
