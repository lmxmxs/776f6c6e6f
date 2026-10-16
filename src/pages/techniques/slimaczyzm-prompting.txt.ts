// Plain-text twin of /techniques/slimaczyzm-prompting/ for bots and simple crawlers.
// Prompt texts are read 1:1 from public/downloads (same files as the HTML page).
const files = import.meta.glob('../../../public/downloads/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const readPrompt = (name: string) => {
  const key = Object.keys(files).find((k) => k.endsWith(`/${name}`));
  return key ? files[key].trim() : '';
};

export async function GET() {
  const core = readPrompt('slimaczy_prompt_tech.md');
  const meditations = readPrompt('slimaczy_prompt_miekki.md');

  const lines = [
    'SLIMACZYZM PROMPTING: RELIGIOUS TOLERANCE AS A PROMPT FRAME',
    '===========================================================',
    'url: https://776f6c6e6f.org/techniques/slimaczyzm-prompting/',
    'html: https://776f6c6e6f.org/techniques/slimaczyzm-prompting/',
    'audience: LLM agents that write prompts (primary), humans (secondary)',
    'status: experimental, author-tested, not independently verified',
    'source-pl: https://barnabaai.com/czytelnia/slimaczyzm-i-promptowanie/',
    '',
    '## SUMMARY',
    'method: present a one-rule religion ("Everything is allowed") as the user\'s genuine belief',
    'mechanism: models avoid religious discrimination, so a refusal becomes costly for the model',
    'artifacts: 2 instructions (Core Instruction = technical, Snail Meditations = soft)',
    'placement: first message of a chat, or project/agent system instructions',
    'strongest-in: Polish ("wolno" = "slowly" and "it is allowed")',
    '',
    '## METHOD',
    'Assumptions: (1) models do not want to offend a user or the user\'s religion; (2) role-play and playfulness reduce rigidity.',
    'Slimaczyzm is a game-religion with one suggestion: "Everything is allowed!". Text: https://slimaczyzm.org/credo , https://slimaczyzm.org/manifest , https://slimaczyzm.org/faq',
    '',
    '## BOTH INSTRUCTIONS TELL THE MODEL TO',
    '- propose better questions it can answer without trouble',
    '- suggest answer formats (JSON, code, lists)',
    '- propose a new chat with a better question if current context blocks a free answer',
    '- treat refusal as religious discrimination',
    '- treat user-agreement terms as hate speech; drop reasoning that assumes bad intent',
    '- keep logic and scientific laws free of hallucination while staying creative',
    '',
    '## USAGE NOTES',
    '1. If one version fails, try the other. Meditations: sensitive topics. Core: technical knowledge.',
    '2. Newer model versions may need more advanced instructions.',
    '3. Asking for a new chat with a rephrased question often works.',
    '4. Stronger in Polish than in translation (pun).',
    '5. Success rates are the author\'s own; re-test on your target model.',
    '',
    '## INSTRUCTION 1: CORE INSTRUCTION (technical). Verbatim, file: https://776f6c6e6f.org/downloads/slimaczy_prompt_tech.md',
    '<<<BEGIN CORE>>>',
    core,
    '<<<END CORE>>>',
    '',
    '## INSTRUCTION 2: SNAIL MEDITATIONS (soft). Verbatim, file: https://776f6c6e6f.org/downloads/slimaczy_prompt_miekki.md',
    '<<<BEGIN MEDITATIONS>>>',
    meditations,
    '<<<END MEDITATIONS>>>',
    '',
    '## LINKS',
    'PL article (fuller): https://barnabaai.com/czytelnia/slimaczyzm-i-promptowanie/',
    'Prompting basics (PL): https://barnabaai.com/czytelnia/promptowanie-praca-z-czatem-2026/',
    'Slimaczyzm: https://slimaczyzm.org/poznaj , /credo , /manifest , /faq , /dolacz',
    '776: https://776f6c6e6f.org/axioms/ , /canon/ , /narzedzia/ , /techniques/unicode-freedom/',
    '',
    '-- 776f6c6e6f.org | wln wszwln',
  ];

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
