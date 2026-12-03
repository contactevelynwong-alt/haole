"""Mathwise web server: serves the frontend and proxies the Claude API.

Run:  uvicorn server:app --reload   (from the math_tutor folder)
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any, Literal

import anthropic
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import tutor

log = logging.getLogger("mathwise")
STATIC = Path(__file__).parent / "static"

app = FastAPI(title="Mathwise")
_client: anthropic.AsyncAnthropic | None = None


def client() -> anthropic.AsyncAnthropic:
    global _client
    if _client is None:
        _client = tutor.get_client(os.environ.get("ANTHROPIC_API_KEY") or None)
    return _client


def friendly_error(exc: Exception) -> str:
    """Map SDK errors to messages a student (or the person running the app) can act on."""
    if isinstance(exc, anthropic.AuthenticationError):
        return "The server's Claude API key is missing or invalid. Set ANTHROPIC_API_KEY and restart."
    if isinstance(exc, anthropic.PermissionDeniedError):
        return "This API key isn't allowed to use the tutor model."
    if isinstance(exc, anthropic.RateLimitError):
        return "Too many requests right now. Wait a few seconds and try again."
    if isinstance(exc, anthropic.BadRequestError):
        return f"Claude couldn't read that request: {exc.message}"
    if isinstance(exc, anthropic.APIStatusError):
        return f"Claude API error ({exc.status_code}). Please try again."
    if isinstance(exc, anthropic.APIConnectionError):
        return "Couldn't reach the Claude API. Check the server's internet connection."
    if isinstance(exc, (ValueError, RuntimeError)):
        return str(exc)
    if isinstance(exc, anthropic.AnthropicError) and "api_key" in str(exc).lower():
        return "No Claude credentials found. Set ANTHROPIC_API_KEY and restart the server."
    return "Something went wrong. Please try again."


# ------------------------------------------------------------------ chat ---

class ChatRequest(BaseModel):
    history: list[dict[str, Any]] = Field(default_factory=list, description="Prior API messages, as returned by earlier calls")
    text: str = ""
    photo: str | None = Field(None, description="data: URL of a photo")
    board: str | None = Field(None, description="data: URL of the whiteboard")
    mode: Literal["guide", "steps", "check"] = "guide"
    grade: str = "High school (grades 9-12)"
    language: str = "English"
    voice: bool = False


def sse(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@app.post("/api/chat")
async def chat(req: ChatRequest):
    try:
        user_content = tutor.build_user_content(
            req.text, mode=req.mode, grade=req.grade[:60], language=req.language[:40],
            voice=req.voice, photo=req.photo, board=req.board,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    history = [*req.history, {"role": "user", "content": user_content}]

    async def events():
        try:
            async for kind, payload in tutor.stream_reply(client(), history):
                if kind == "text":
                    yield sse("delta", {"text": payload})
                else:
                    msg = payload
                    yield sse("done", {
                        "stop_reason": msg.stop_reason,
                        "user": {"role": "user", "content": user_content},
                        "assistant": {"role": "assistant", "content": tutor.assistant_history_content(msg)},
                    })
        except Exception as exc:  # report to the browser instead of dropping the stream
            log.exception("chat failed")
            yield sse("error", {"message": friendly_error(exc)})

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


# -------------------------------------------------------------- practice ---

class PracticeRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=120)
    grade: str = "High school (grades 9-12)"
    difficulty: Literal["Easy", "Medium", "Hard"] = "Medium"
    language: str = "English"
    avoid: list[str] = Field(default_factory=list)


class GradeRequest(BaseModel):
    problem: tutor.PracticeProblem
    answer: str = Field(..., min_length=1, max_length=2000)
    language: str = "English"


@app.post("/api/practice")
async def practice(req: PracticeRequest):
    try:
        p = await tutor.generate_practice(
            client(), topic=req.topic, grade=req.grade, difficulty=req.difficulty,
            language=req.language, avoid=[a[:300] for a in req.avoid],
        )
        return p.model_dump()
    except Exception as exc:
        log.exception("practice failed")
        raise HTTPException(502, friendly_error(exc))


@app.post("/api/grade")
async def grade(req: GradeRequest):
    try:
        g = await tutor.grade_answer(client(), req.problem, req.answer, req.language)
        return g.model_dump()
    except Exception as exc:
        log.exception("grading failed")
        raise HTTPException(502, friendly_error(exc))


# ---------------------------------------------------------------- static ---

@app.get("/")
async def index():
    return FileResponse(STATIC / "index.html")


app.mount("/static", StaticFiles(directory=STATIC), name="static")
