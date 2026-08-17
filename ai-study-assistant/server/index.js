import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

console.log("ENV CHECK:", {
  baseUrl: process.env.LLM_BASE_URL,
  hasApiKey: Boolean(process.env.LLM_API_KEY),
  apiKeyLength: process.env.LLM_API_KEY?.length || 0,
  apiKeyPrefix: process.env.LLM_API_KEY?.slice(0, 10) || "MISSING",
  model: process.env.LLM_MODEL,
});

const app = express();

app.use(cors());
app.use(express.json({ limit: "200kb" }));

const PORT = process.env.PORT || 3001;

const LLM_BASE_URL = process.env.LLM_BASE_URL;
const LLM_API_KEY = process.env.LLM_API_KEY;
const LLM_MODEL = process.env.LLM_MODEL;

/*
|--------------------------------------------------------------------------
| System Prompt
|--------------------------------------------------------------------------
*/

function systemPrompt() {
  return `
You are an educational content generator.

Return ONLY valid JSON.

Do not return:
- Markdown
- Code fences
- Explanations outside JSON
- Extra text before or after JSON

The JSON must follow EXACTLY one of these structures.

FLASHCARDS:

{
  "type": "flashcards",
  "title": "short topic title",
  "items": [
    {
      "id": "1",
      "front": "question or term",
      "back": "answer or explanation"
    }
  ]
}

QUIZ:

{
  "type": "quiz",
  "title": "short topic title",
  "items": [
    {
      "id": "1",
      "question": "question",
      "options": [
        "Option A",
        "Option B",
        "Option C",
        "Option D"
      ],
      "correctIndex": 0,
      "explanation": "Explain why the correct answer is correct"
    }
  ]
}

Rules:

- Generate between 5 and 10 items.
- Every item must have a unique string id.
- For quiz mode, provide exactly 4 options.
- correctIndex must be an integer from 0 to 3.
- Keep answers grounded in the user's supplied material.
- Do not invent unnecessary information.
- Do not include fields outside the required schema.
`;
}

/*
|--------------------------------------------------------------------------
| Build User Prompt
|--------------------------------------------------------------------------
*/

function buildUserPrompt(text, mode) {
  return `
Generate ${mode} from the following study material.

MODE:
${mode}

STUDY MATERIAL:
${text}
`;
}

/*
|--------------------------------------------------------------------------
| Generate API
|--------------------------------------------------------------------------
*/

app.post("/api/generate", async (req, res) => {
  const { text, mode } = req.body ?? {};

  /*
  |--------------------------------------------------------------------------
  | Validate request
  |--------------------------------------------------------------------------
  */

  if (typeof text !== "string" || text.trim().length < 10) {
    return res.status(400).json({
      error: "Please provide at least 10 characters of study material.",
    });
  }

  if (!["flashcards", "quiz"].includes(mode)) {
    return res.status(400).json({
      error: "Mode must be either flashcards or quiz.",
    });
  }

  /*
  |--------------------------------------------------------------------------
  | Validate environment variables
  |--------------------------------------------------------------------------
  */

  if (!LLM_BASE_URL) {
    return res.status(500).json({
      error: "LLM_BASE_URL is missing from your .env file.",
    });
  }

  if (!LLM_API_KEY) {
    return res.status(500).json({
      error: "LLM_API_KEY is missing from your .env file.",
    });
  }

  if (!LLM_MODEL) {
    return res.status(500).json({
      error: "LLM_MODEL is missing from your .env file.",
    });
  }

  /*
  |--------------------------------------------------------------------------
  | Abort request after 30 seconds
  |--------------------------------------------------------------------------
  */

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 30000);

  try {
    const url = `${LLM_BASE_URL.replace(
      /\/$/,
      ""
    )}/chat/completions`;

    console.log("Sending request to:", url);
    console.log("Using model:", LLM_MODEL);

    /*
    |--------------------------------------------------------------------------
    | Call OpenRouter / OpenAI-compatible API
    |--------------------------------------------------------------------------
    */

    const response = await fetch(url, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",

        "Authorization": `Bearer ${LLM_API_KEY.trim()}`,

        "HTTP-Referer": "http://localhost:5173",

        "X-Title": "Recall AI Study Assistant",
      },

      body: JSON.stringify({
        model: LLM_MODEL,

        temperature: 0.2,

        messages: [
          {
            role: "system",
            content: systemPrompt(),
          },
          {
            role: "user",
            content: buildUserPrompt(text.trim(), mode),
          },
        ],
      }),

      signal: controller.signal,
    });

    /*
    |--------------------------------------------------------------------------
    | Read provider response safely
    |--------------------------------------------------------------------------
    */

    const responseText = await response.text();

    let body = null;

    try {
      body = responseText ? JSON.parse(responseText) : null;
    } catch (error) {
      console.error("Provider returned invalid JSON:");
      console.error(responseText);

      return res.status(502).json({
        error: "The AI provider returned an invalid response.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Handle provider errors
    |--------------------------------------------------------------------------
    */

    if (!response.ok) {
      console.error("=================================");
      console.error("LLM PROVIDER ERROR");
      console.error("Status:", response.status);
      console.error("Response:", JSON.stringify(body, null, 2));
      console.error("=================================");

      const providerMessage =
        body?.error?.message ||
        body?.message ||
        "Unknown provider error";

      return res.status(502).json({
        error: `AI provider error (${response.status}): ${providerMessage}`,
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Extract AI response
    |--------------------------------------------------------------------------
    */

    const content =
      body?.choices?.[0]?.message?.content;

    if (typeof content !== "string" || !content.trim()) {
      console.error("AI returned empty content:");
      console.error(JSON.stringify(body, null, 2));

      return res.status(502).json({
        error:
          "The AI returned an empty response. Please try again.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | Return raw AI content to frontend
    |--------------------------------------------------------------------------
    */

    return res.json({
      content,
    });

  } catch (error) {
    console.error("=================================");
    console.error("SERVER ERROR");
    console.error(error);
    console.error("=================================");

    if (error?.name === "AbortError") {
      return res.status(504).json({
        error:
          "The AI request timed out after 30 seconds. Please try again.",
      });
    }

    return res.status(502).json({
      error:
        "Unable to reach the AI provider. Check your internet connection and API configuration.",
    });

  } finally {
    clearTimeout(timeout);
  }
});

/*
|--------------------------------------------------------------------------
| Production Frontend
|--------------------------------------------------------------------------
*/

app.use(express.static("dist"));

/*
|--------------------------------------------------------------------------
| Start Server
|--------------------------------------------------------------------------
*/

app.listen(PORT, () => {
  console.log("=================================");
  console.log(`Server running on http://localhost:${PORT}`);
  console.log("=================================");
});