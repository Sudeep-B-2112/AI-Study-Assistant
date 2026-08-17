import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const DEMO_TEXT = `Photosynthesis is the process by which plants convert light energy into chemical energy. It occurs mainly in chloroplasts. The overall inputs are carbon dioxide and water, and the main products are glucose and oxygen. Chlorophyll absorbs light energy.`;

function cleanJson(raw) {
  const trimmed = raw.trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first === -1 || last === -1 || last < first) {
    throw new Error("The AI did not return a JSON object.");
  }
  return JSON.parse(trimmed.slice(first, last + 1));
}

function validateData(data, expectedType) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Response must be an object.");
  if (data.type !== expectedType) throw new Error("The AI returned the wrong content type.");
  if (typeof data.title !== "string" || !data.title.trim()) throw new Error("Response is missing a title.");
  if (!Array.isArray(data.items) || data.items.length === 0) throw new Error("Response has no study items.");
  if (data.items.length > 15) throw new Error("Response contains too many items.");

  const ids = new Set();
  data.items.forEach((item, i) => {
    if (!item || typeof item !== "object") throw new Error(`Item ${i + 1} is invalid.`);
    if (typeof item.id !== "string" || !item.id) throw new Error(`Item ${i + 1} has no id.`);
    if (ids.has(item.id)) throw new Error("Response contains duplicate ids.");
    ids.add(item.id);

    if (expectedType === "flashcards") {
      if (typeof item.front !== "string" || !item.front.trim() || typeof item.back !== "string" || !item.back.trim()) {
        throw new Error(`Flashcard ${i + 1} has the wrong shape.`);
      }
    } else {
      if (typeof item.question !== "string" || !item.question.trim()) throw new Error(`Question ${i + 1} is invalid.`);
      if (!Array.isArray(item.options) || item.options.length !== 4 || item.options.some(x => typeof x !== "string" || !x.trim())) {
        throw new Error(`Question ${i + 1} must have exactly 4 options.`);
      }
      if (!Number.isInteger(item.correctIndex) || item.correctIndex < 0 || item.correctIndex > 3) {
        throw new Error(`Question ${i + 1} has an invalid answer.`);
      }
      if (typeof item.explanation !== "string" || !item.explanation.trim()) throw new Error(`Question ${i + 1} is missing an explanation.`);
    }
  });
  return data;
}

function Flashcards({ data }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const item = data.items[index];

  const move = (direction) => {
    setFlipped(false);
    setIndex(i => Math.max(0, Math.min(data.items.length - 1, i + direction)));
  };

  return <section className="result">
    <div className="resultHead">
      <div><span className="eyebrow">FLASHCARDS</span><h2>{data.title}</h2></div>
      <span className="counter">{index + 1} / {data.items.length}</span>
    </div>
    <button className={`card ${flipped ? "flipped" : ""}`} onClick={() => setFlipped(v => !v)}>
      <span className="cardLabel">{flipped ? "ANSWER" : "QUESTION"}</span>
      <strong>{flipped ? item.back : item.front}</strong>
      <small>Tap to {flipped ? "see question" : "reveal answer"}</small>
    </button>
    <div className="nav">
      <button onClick={() => move(-1)} disabled={index === 0}>← Previous</button>
      <button onClick={() => move(1)} disabled={index === data.items.length - 1}>Next →</button>
    </div>
  </section>;
}

function Quiz({ data }) {
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [retryWrong, setRetryWrong] = useState(null);

  const questions = retryWrong ?? data.items;
  const answeredCount = Object.keys(answers).filter(id => questions.some(q => q.id === id)).length;
  const score = submitted ? questions.filter(q => answers[q.id] === q.correctIndex).length : 0;
  const wrong = submitted ? questions.filter(q => answers[q.id] !== q.correctIndex) : [];

  const retry = () => {
    setRetryWrong(wrong);
    setAnswers({});
    setSubmitted(false);
  };

  if (retryWrong && retryWrong.length === 0) {
    setRetryWrong(null); setAnswers({}); setSubmitted(false);
  }

  return <section className="result">
    <div className="resultHead">
      <div><span className="eyebrow">QUIZ</span><h2>{retryWrong ? `${data.title} — Retry` : data.title}</h2></div>
      <span className="counter">{answeredCount} / {questions.length} answered</span>
    </div>

    {questions.map((q, qi) => {
      const selected = answers[q.id];
      return <article className="question" key={q.id}>
        <h3>{qi + 1}. {q.question}</h3>
        <div className="options">
          {q.options.map((option, oi) => {
            let state = "";
            if (submitted && oi === q.correctIndex) state = "correct";
            if (submitted && selected === oi && oi !== q.correctIndex) state = "wrong";
            return <button key={oi} className={`option ${state} ${selected === oi ? "selected" : ""}`}
              disabled={submitted}
              onClick={() => setAnswers(a => ({ ...a, [q.id]: oi }))}>
              <span>{String.fromCharCode(65 + oi)}</span>{option}
            </button>;
          })}
        </div>
        {submitted && <p className="explanation"><b>Explanation:</b> {q.explanation}</p>}
      </article>;
    })}

    {!submitted ? (
      <button className="primary" disabled={answeredCount !== questions.length} onClick={() => setSubmitted(true)}>
        Check answers
      </button>
    ) : (
      <div className="scoreBox">
        <h3>You scored {score} / {questions.length}</h3>
        {wrong.length > 0 ? <button className="primary" onClick={retry}>Retry {wrong.length} wrong answer{wrong.length > 1 ? "s" : ""}</button>
          : <button className="primary" onClick={() => { setAnswers({}); setSubmitted(false); setRetryWrong(null); }}>Take again</button>}
      </div>
    )}
  </section>;
}

function App() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState("flashcards");
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const latestRequest = useRef(0);
  const lastRequest = useRef(null);

  useEffect(() => () => { latestRequest.current += 1; }, []);

  async function generate(requestOverride) {
    const request = requestOverride ?? { text, mode };
    if (!request.text.trim()) {
      setError("Paste some notes or describe a topic first.");
      setStatus("error");
      return;
    }

    const requestId = ++latestRequest.current;
    lastRequest.current = request;
    setStatus("loading");
    setError("");

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request)
      });
    const responseText = await response.text();

if (requestId !== latestRequest.current) return;

let body;

try {
  body = responseText ? JSON.parse(responseText) : null;
} catch {
  throw new Error(
    "The server returned an invalid response. Check that the backend is running."
  );
}

if (!response.ok) {
  throw new Error(body?.error || "Generation failed.");
}

if (!body?.content) {
  throw new Error(
    "The server returned an empty response. Please try again."
  );
}
      const parsed = validateData(cleanJson(body.content), request.mode);
      setData(parsed);
      setStatus("success");
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      setData(null);
      setError(err.message === "Unexpected end of JSON input"
        ? "The AI returned incomplete JSON. Try again."
        : err.message || "Something went wrong.");
      setStatus("error");
    }
  }

  function reset() {
    latestRequest.current += 1;
    setData(null); setStatus("idle"); setError("");
  }

  return <main>
    <header>
      <div className="logo">R</div>
      <div><h1>Recall</h1><p>Turn anything into active recall.</p></div>
    </header>

    {!data && <section className="composer">
      <div className="intro">
        <span className="eyebrow">AI STUDY ASSISTANT</span>
        <h2>Paste notes. Start learning.</h2>
        <p>Generate structured flashcards or a quiz from your own material.</p>
      </div>

      <textarea value={text} onChange={e => setText(e.target.value)}
        placeholder="Paste lecture notes, an article, or a topic you want to study..."
        maxLength={12000} disabled={status === "loading"} />
      <div className="composerFooter">
        <span>{text.length}/12000</span>
        <button className="linkButton" onClick={() => setText(DEMO_TEXT)} disabled={status === "loading"}>Use example</button>
      </div>

      <div className="modePicker" role="group" aria-label="Study mode">
        <button className={mode === "flashcards" ? "active" : ""} onClick={() => setMode("flashcards")} disabled={status === "loading"}>
          <b>▣ Flashcards</b><small>Flip through key concepts</small>
        </button>
        <button className={mode === "quiz" ? "active" : ""} onClick={() => setMode("quiz")} disabled={status === "loading"}>
          <b>✓ Quiz</b><small>Test yourself and retry mistakes</small>
        </button>
      </div>

      <button className="primary generate" onClick={() => generate()} disabled={status === "loading" || !text.trim()}>
        {status === "loading" ? <><i className="spinner" /> Generating…</> : `Generate ${mode === "quiz" ? "quiz" : "flashcards"}`}
      </button>

      {status === "loading" && <div className="state"><i className="spinner" /> The AI is structuring your study material…</div>}
      {status === "error" && <div className="error" role="alert">
        <div><b>Couldn't generate study material</b><br /><span>{error}</span></div>
        <button onClick={() => generate(lastRequest.current)}>Retry</button>
      </div>}
    </section>}

    {data && <>
      <button className="back" onClick={reset}>← Create another set</button>
      {data.type === "flashcards" ? <Flashcards data={data} /> : <Quiz data={data} />}
    </>}

    <footer>Built for learning, not chatting. AI output is validated before it reaches the UI.</footer>
  </main>;
}

createRoot(document.getElementById("root")).render(<App />);
