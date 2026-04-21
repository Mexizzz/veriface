try { require('dotenv').config(); } catch(e) {}
const express = require('express');
const path = require('path');

const app = express();
app.use(express.json({ limit: '4mb' }));
app.use(express.static(__dirname));

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';

async function groq(messages, jsonMode = false, maxTokens = 1200) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('GROQ_API_KEY not set in .env');
  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      messages,
      max_tokens: maxTokens,
      temperature: 0.75,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
    })
  });
  if (!res.ok) { const t = await res.text(); throw new Error(`Groq ${res.status}: ${t}`); }
  const data = await res.json();
  return data.choices[0].message.content;
}

// ─── Generate interview questions ───────────────────────────────────────────
app.post('/api/generate', async (req, res) => {
  const { company, role, type, difficulty } = req.body;
  const typeMap = {
    behavioral: 'behavioral STAR-format',
    technical: 'technical depth / coding-conceptual',
    system_design: 'system design and architecture',
    case: 'case study and analytical',
    product: 'product sense and strategy'
  };
  const prompt = `You are an expert interview prep coach who deeply knows ${company}'s interview process.

Generate a realistic ${typeMap[type] || 'behavioral'} interview session for a ${difficulty}-level ${role} role at ${company}.

Return ONLY valid JSON — no markdown, no extra text:
{
  "interviewer_name": "<realistic first name>",
  "interviewer_title": "<e.g. Staff ${role} at ${company}>",
  "intro": "<warm 2-sentence intro from the interviewer, mentioning the role and company>",
  "questions": [
    "<question 1>",
    "<question 2>",
    "<question 3>",
    "<question 4>",
    "<question 5>",
    "<question 6>"
  ]
}`;
  try {
    const raw = await groq([{ role: 'user', content: prompt }], true, 1024);
    res.json(JSON.parse(raw));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Score a single answer ───────────────────────────────────────────────────
app.post('/api/score', async (req, res) => {
  const { question, answer, role, company, type } = req.body;
  if (!answer || answer.trim().length < 10) {
    return res.json({ scores: { structure:0,clarity:0,relevance:0,impact:0 }, overall:0,
      feedback:'No answer provided.', strength:'', improvement:'Provide a full answer.',
      sample_improvement:'' });
  }
  const prompt = `You are a senior interviewer at ${company} evaluating a candidate for a ${role} position.

Interview type: ${type}
Question: "${question}"
Candidate answer: "${answer}"

Evaluate the answer. Return ONLY valid JSON:
{
  "scores": {
    "structure": <0-100, how well-organised and clear the framework is>,
    "clarity": <0-100, how clear and concise>,
    "relevance": <0-100, how well it answers the specific question>,
    "impact": <0-100, how well it demonstrates results and value>
  },
  "overall": <0-100, weighted average>,
  "feedback": "<2-3 sentence honest and specific feedback>",
  "strength": "<the single best thing about the answer>",
  "improvement": "<the single most important thing to improve>",
  "sample_improvement": "<one sentence demonstrating how to strengthen a key part>"
}`;
  try {
    const raw = await groq([{ role: 'user', content: prompt }], true, 600);
    res.json(JSON.parse(raw));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Generate session summary ────────────────────────────────────────────────
app.post('/api/summary', async (req, res) => {
  const { company, role, type, difficulty, qna } = req.body;
  const avgScore = Math.round(qna.reduce((s, q) => s + (q.overall || 0), 0) / qna.length);
  const prompt = `You are an expert interview coach reviewing a ${difficulty} ${role} practice session at ${company}.

Average score: ${avgScore}/100 across ${qna.length} questions.

Generate a thorough debrief. Return ONLY valid JSON:
{
  "grade": "<letter grade: A+, A, A-, B+, B, B-, C+, C, D, F>",
  "summary": "<3-sentence overall assessment>",
  "strengths": ["<strength 1>", "<strength 2>", "<strength 3>"],
  "improvements": ["<area 1>", "<area 2>", "<area 3>"],
  "action_items": ["<specific action 1>", "<specific action 2>", "<specific action 3>"],
  "recommendation": "<one sentence next step for the candidate>"
}`;
  try {
    const raw = await groq([{ role: 'user', content: prompt }], true, 700);
    res.json(JSON.parse(raw));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Serve app pages ─────────────────────────────────────────────────────────
app.get('/app', (req, res) => res.sendFile(path.join(__dirname, 'app.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const PORT = process.env.PORT || 3010;
app.listen(PORT, () => {
  console.log(`\n  ✓  Veriface running at http://localhost:${PORT}\n`);
});
