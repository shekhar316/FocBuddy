// Prompts for the right-click "DevDeck AI" writing assistant.
const ONLY = ' Return only the resulting text — no preface, no quotes, no explanation. Keep the original language and formatting (line breaks, lists, code) unless told otherwise.';

export const AI_MODES = {
  rephrase: { label: 'Rephrase', system: `Rephrase the user's text: say the same thing in different, clearer words while preserving the meaning and tone.${ONLY}` },
  write: { label: 'Write with AI…', system: `You are a writing assistant. Follow the user's instruction. If selected text is provided, treat it as context (the text to reply to, continue, or build on).${ONLY}` },
  grammar: { label: 'Fix grammar & spelling', system: `Fix grammar, spelling and punctuation. Change as little else as possible.${ONLY}` },
  concise: { label: 'Make concise', system: `Make the text shorter and tighter without losing important information.${ONLY}` },
  professional: { label: 'Make professional', system: `Rewrite the text in a clear, professional, polite tone suitable for work communication.${ONLY}` },
  friendly: { label: 'Make friendly', system: `Rewrite the text in a warm, friendly, conversational tone.${ONLY}` },
  summarize: { label: 'Summarize', system: 'Summarize the text in a few short bullet points or one short paragraph, whichever fits better. Return only the summary.' },
  explain: { label: 'Explain', system: 'Explain the text simply and accurately for a software developer. If it is code, explain what it does and any pitfalls. Be brief.' },
};

export function buildPrompt(mode, text, instruction) {
  const ins = (instruction || '').trim();
  if (mode === 'write') {
    return `Instruction: ${ins || 'Continue the text.'}${text ? `\n\nSelected text (context):\n${text}` : ''}`;
  }
  return `${ins ? `Additional instruction: ${ins}\n\n` : ''}Text:\n${text}`;
}
