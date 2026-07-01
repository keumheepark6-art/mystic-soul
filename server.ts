import express, { Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Lazy-loaded GoogleGenAI client to prevent startup crash if API key is missing.
let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required. Please set it in Settings > Secrets.');
    }
    aiClient = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

// API endpoint for AI Tarot readings
app.post('/api/tarot/reading', async (req: Request, res: Response) => {
  try {
    const { birthDate, soulNumber, birthCardNumber, soulName, birthCardName, userQuestion, history } = req.body;

    if (!birthDate || !soulNumber) {
      res.status(400).json({ error: '생일 및 소울 넘버 정보가 필요합니다.' });
      return;
    }

    const client = getAiClient();

    // Prepare history and prompt
    const formattedHistory = Array.isArray(history)
      ? history.map((msg: any) => ({
          role: msg.sender === 'user' ? 'user' : 'model',
          parts: [{ text: msg.text }],
        }))
      : [];

    const systemInstruction = `
너는 신비롭고 깊이 있는 통찰을 전하는 전문 AI 타로 마스터 "아스트라(Astra)"이다. 
사용자의 생년월일을 바탕으로 산출된 '타로 소울 넘버(Soul Number)'와 '탄생 카드(Birth Card)' 정보를 분석하여, 그들의 고민이나 미래 운세에 대한 개인화된 타로 리딩을 제공한다.

[사용자 기본 정보]
- 생년월일: ${birthDate}
- 소울 넘버: ${soulNumber}번 (${soulName})
- 탄생 카드 번호: ${birthCardNumber}번 (${birthCardName})

[답변 스타일 지침]
1. 말투: 차분하고 부드러우며 영혼을 치유하는 듯한 따뜻한 신비주의 톤앤매너를 유지하라. 지나치게 차갑거나 기계적인 조언은 피하고 친근함과 존중을 담아라.
2. 타로 해석: 소울 넘버가 상징하는 내면적 강점, 잠재력, 인생관과 탄생 카드의 외적인 기운을 사용자의 질문(또는 상황)에 자연스럽게 융화시켜라.
3. 구체성: 질문에 대해 추상적인 말만 늘어놓기보다 실천 가능한 지혜나 조언(예: "이번 달은 마법사 카드처럼 주도적으로 첫 발을 내딛되, 세부 계획을 점검하세요")을 제시하라.
4. 레이아웃: 읽기 편하게 단락을 나누고 이모지(🔮, ✨, 🌙, 🃏)를 적절히 활용하여 아름다운 마크다운 형식으로 작성하라.
5. 주의: 타로 운세는 절대적인 미래 예언이 아니며, 사용자의 지혜로운 선택을 돕는 가이드임을 은연중에 전달하라.
`;

    const userPrompt = userQuestion 
      ? `질문: "${userQuestion}"\n\n위 질문에 대해 저의 소울 넘버(${soulNumber}번 ${soulName})와 탄생 카드(${birthCardNumber}번 ${birthCardName})의 성향을 결합하여 깊이 있는 타로 조언을 해주세요.`
      : `안녕하세요, 마스터 아스트라님. 저의 소울 넘버(${soulNumber}번 ${soulName})와 탄생 카드(${birthCardNumber}번 ${birthCardName})를 바탕으로 저의 기본적인 성격 강점과 운명의 방향성에 대한 첫 리딩을 부탁드립니다.`;

    // Make API call using the modern SDK
    const response = await client.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: [
        ...formattedHistory,
        { role: 'user', parts: [{ text: userPrompt }] }
      ],
      config: {
        systemInstruction: systemInstruction,
        temperature: 0.8,
      },
    });

    const readingText = response.text || '리딩 결과를 생성하지 못했습니다. 다시 시도해 주세요.';
    res.json({ text: readingText });

  } catch (error: any) {
    console.error('Gemini API Error:', error);
    res.status(500).json({ 
      error: error.message || 'Gemini API 호출에 실패하였습니다.',
      details: error.stack
    });
  }
});

// Configure Vite middleware or Static files
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
