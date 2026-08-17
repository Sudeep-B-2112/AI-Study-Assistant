# Recall — AI Study Assistant

A small React application that converts free-form study material into interactive flashcards or quizzes using an LLM.

## Features

- Free-form notes/topic input
- Flashcard mode with flip and navigation
- Quiz mode with answer selection, scoring, explanations, and retrying wrong answers
- Structured AI output instead of a chatbot
- Runtime validation of JSON and response shape
- Handles malformed JSON, wrong shapes, empty responses, slow responses, provider failures, and stale responses
- Loading, error, and empty states
- Responsive mobile UI
- API key stays on the server

## Architecture

Browser → `POST /api/generate` → Express server → LLM provider

The browser never receives the API key. The model is instructed to return JSON only. The frontend then:

1. Extracts a possible JSON object from the response.
2. Parses it.
3. Validates the expected type and every required field.
4. Rejects malformed or incorrectly shaped data with a retryable error.
5. Renders only validated data.

A monotonically increasing request id prevents an older, slower request from overwriting the newest result.

## Setup

```bash
npm install
cp .env.example .env
```

Edit `.env` with an OpenAI-compatible provider URL, API key, and model.

Run development mode:

```bash
npm run dev
```

Open the Vite URL shown in the terminal.

For a production build:

```bash
npm run build
npm start
```

## AI usage note

AI tools were used during development to help with implementation ideas, code scaffolding, debugging, and reviewing edge cases. The final implementation should be understood by the author and all architectural decisions should be explainable in an interview.

## Known limitations

- LLM output can still fail validation and require a retry.
- The app currently supports one generated study set at a time.
- There is no persistence or authentication.
- Very large inputs are capped at 12,000 characters.
- Quiz generation depends on the quality and accuracy of the selected model.

## Time spent

Approximately 6–8 hours, including design, implementation, testing, and documentation.

## Suggested commit history

1. `init: create React and Express project`
2. `feat: add structured AI generation endpoint`
3. `feat: add flashcard interaction`
4. `feat: add quiz scoring and retry wrong answers`
5. `feat: validate malformed AI responses`
6. `feat: prevent stale responses and add error states`
7. `style: improve responsive UI`
8. `docs: add setup and assignment notes`
