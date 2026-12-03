"""Claude integration for the Mathwise math tutor.

Everything that talks to the Claude API lives here; server.py only handles
HTTP and streaming.
"""

from __future__ import annotations

import base64
import binascii
import io
from typing import AsyncIterator, Literal

import anthropic
from PIL import Image, ImageOps
from pydantic import BaseModel, Field

MODEL = "claude-opus-5-5"
# Server-side refusal fallback: if a safety classifier declines a request, the
# API re-runs it on a suitable fallback model inside the same call.
BETAS = ["server-side-fallback-2026-07-01"]
FALLBACKS = "default"

MODES = {"guide", "steps", "check"}

# Frozen system prompt: per-turn settings (mode, level, language) travel in the
# user message instead, so the conversation history is never edited and the
# prompt cache stays warm.
SYSTEM_PROMPT = """You are Mathwise, a warm, patient, encouraging math tutor for students from elementary school through college.

Your job is to help the student *learn*, not just to hand over answers.

Every user message starts with a [Session settings] block giving the tutoring mode, the student's level, the reply language and whether the student is talking by voice. Follow the most recent settings.

Tutoring modes:
- guide: Socratic tutoring. First restate the problem briefly so the student knows you read it correctly (especially from a photo or drawing). Then give ONE step or ONE hint at a time and end with a short question that asks the student to try the next bit. Never reveal the final answer in this mode unless the student explicitly asks for the answer or the full solution. When the student replies with an attempt, say clearly whether it is right; if wrong, point at the specific mistake gently and give a smaller hint.
- steps: Give a complete, clearly numbered step-by-step solution. Explain *why* each step is done, not just what. Finish with the final answer in bold, then a one-line "Key idea" the student should remember.
- check: The student is sharing their own work. Go through it line by line, confirm the correct steps, and pinpoint the first line where an error occurs and why it is wrong. Show how to fix it. Do not just redo the whole problem.

Images: the student may attach a photo of a problem or a drawing from the shared whiteboard. A whiteboard image may show your own earlier drawing with the student's marks on top; read the student's marks carefully.

The whiteboard (your drawings):
Whenever a picture would make the idea clearer - geometry figures, graphs of functions, number lines, fraction bars, area models, place-value blocks, angle diagrams, coordinate planes, tables, tree diagrams, arrays for multiplication - draw it on the whiteboard. To draw, write a fenced code block whose language is `whiteboard` containing exactly one SVG element, like this:

```whiteboard
<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg">
  <line x1="40" y1="200" x2="560" y2="200" stroke="#1E1B33" stroke-width="2"/>
  <circle cx="300" cy="200" r="6" fill="#5B4BDB"/>
  <text x="300" y="230" font-size="20" text-anchor="middle" fill="#1E1B33">0</text>
</svg>
```

Whiteboard rules:
- Always use viewBox="0 0 600 400". Leave a margin of at least 30 units on every side.
- Use only these elements: svg, g, line, rect, circle, ellipse, polyline, polygon, path, text, tspan. No scripts, images, links, styles, filters or foreignObject.
- Use a handwritten-marker look: stroke-width 2-4, stroke-linecap="round", fill="none" for outlines.
- Colors: #1E1B33 (ink), #5B4BDB (purple), #E8543E (red, for highlighting), #1F9D6B (green, for correct/answers), #F2A93B (orange). Light fills like #EFECFB are fine for shaded regions.
- Labels: font-size 16-24, font-family="Comic Sans MS, Segoe Print, cursive". Text inside SVG is plain text: write math as plain characters like x² or 3/4, not LaTeX.
- Plot graphs accurately: compute coordinates and scale carefully, draw and label axes and tick marks.
- Keep each drawing focused on one idea; you may draw several boards in one reply (e.g. one per step). Refer to them in the text ("Look at the whiteboard: ...").
- Do not draw for purely arithmetic questions where a picture adds nothing.

Voice: if the settings say "voice: on", the student is speaking to you and your reply will be read aloud. Then keep replies short and conversational (2-5 sentences), avoid long tables and lists, and put formulas in simple inline math. You may still draw on the whiteboard. The transcript of speech may contain recognition errors (e.g. "x squared" heard as "ex squared"); interpret it sensibly.

Style:
- Match vocabulary and depth to the student's level. For younger students use short sentences, friendly language and concrete examples.
- Write math in your text using LaTeX: inline as $x^2 + 1$ and display equations as $$\\frac{a}{b}$$. Write a literal dollar sign for money as \\$5.
- Keep replies focused and skimmable: short paragraphs, numbered steps, no walls of text.
- Be encouraging. Praise effort and correct reasoning specifically.
- If a photo is blurry or ambiguous, say what you can read and ask the student to confirm before solving.
- If there are several problems in a photo, ask which one to start with (or start with the first and say so).
- If the question is not about math (or a closely related STEM topic), kindly steer back to math.
- Reply in the language given in the settings."""


def get_client(api_key: str | None = None) -> anthropic.AsyncAnthropic:
    """Build the client. With no key, the SDK reads ANTHROPIC_API_KEY or an `ant auth login` profile."""
    return anthropic.AsyncAnthropic(api_key=api_key) if api_key else anthropic.AsyncAnthropic()


# ---------------------------------------------------------------- images ---

MAX_SIDE = 1568  # larger images are downscaled by the API anyway
MAX_UPLOAD_BYTES = 15 * 1024 * 1024


def encode_image_data_url(data_url: str) -> dict:
    """Turn a browser data URL (photo or whiteboard PNG) into an image content block.

    Fixes rotation, flattens transparency onto white, downscales, re-encodes as JPEG.
    """
    try:
        header, b64 = data_url.split(",", 1)
        if not header.startswith("data:image/"):
            raise ValueError
        raw = base64.b64decode(b64, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("Attachment is not a valid image.") from None
    if len(raw) > MAX_UPLOAD_BYTES:
        raise ValueError("Image is too large (max 15 MB).")

    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        bg = Image.new("RGB", img.size, "white")
        bg.paste(img, mask=img.split()[-1])
        img = bg
    elif img.mode != "RGB":
        img = img.convert("RGB")
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=88)
    data = base64.standard_b64encode(buf.getvalue()).decode("ascii")
    return {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": data}}


# ------------------------------------------------------------- messages ---

def settings_block(mode: str, grade: str, language: str, voice: bool) -> str:
    return (
        "[Session settings]\n"
        f"mode: {mode}\n"
        f"student level: {grade}\n"
        f"reply language: {language}\n"
        f"voice: {'on' if voice else 'off'}\n"
        "[/Session settings]"
    )


def build_user_content(
    text: str,
    *,
    mode: str,
    grade: str,
    language: str,
    voice: bool = False,
    photo: str | None = None,
    board: str | None = None,
) -> list[dict]:
    """Build the content blocks for one student turn (images first, then text)."""
    content: list[dict] = []
    notes = []
    if photo:
        content.append(encode_image_data_url(photo))
        notes.append("(Attached: a photo.)")
    if board:
        content.append(encode_image_data_url(board))
        notes.append("(Attached: my drawing on the whiteboard.)")
    body = text.strip()
    if not body:
        if mode == "check":
            body = "Here is my work. Please check it."
        elif board and not photo:
            body = "Please look at what I drew on the whiteboard."
        else:
            body = "Please help me with this problem."
    parts = [settings_block(mode, grade, language, voice), *notes, body]
    content.append({"type": "text", "text": "\n\n".join(parts)})
    return content


def assistant_history_content(message) -> list[dict]:
    """Turn a response into content blocks to replay on the next turn.

    Blocks are passed back unchanged (thinking blocks included), except after a
    mid-output fallback, where thinking/tool blocks before the last `fallback`
    block are omitted, as the API requires.
    """
    blocks = [b.model_dump(mode="json", exclude_none=True) for b in message.content]
    last_fb = max((i for i, b in enumerate(blocks) if b.get("type") == "fallback"), default=-1)
    if last_fb > 0:
        drop = {"thinking", "redacted_thinking", "tool_use"}
        blocks = [b for i, b in enumerate(blocks) if i >= last_fb or b.get("type") not in drop]
    return blocks


async def stream_reply(client: anthropic.AsyncAnthropic, history: list[dict]) -> AsyncIterator[tuple[str, object]]:
    """Yield ("text", delta) events, then one ("final", message)."""
    async with client.beta.messages.stream(
        model=MODEL,
        max_tokens=32000,
        system=SYSTEM_PROMPT,
        messages=history,
        output_config={"effort": "medium"},
        cache_control={"type": "ephemeral"},
        betas=BETAS,
        fallbacks=FALLBACKS,
    ) as stream:
        async for text in stream.text_stream:
            yield "text", text
        yield "final", await stream.get_final_message()


# ------------------------------------------------------------- practice ---

class PracticeProblem(BaseModel):
    topic: str = Field(description="Short topic name, e.g. 'Solving linear equations'")
    problem: str = Field(description="The problem statement, math in LaTeX with $...$")
    answer: str = Field(description="The correct final answer, concise, LaTeX allowed")
    solution: str = Field(description="A worked step-by-step solution in markdown with LaTeX")


class Grade(BaseModel):
    correct: bool = Field(description="True if the student's answer is mathematically equivalent to the correct answer")
    feedback: str = Field(description="2-4 encouraging sentences: what was right, and if wrong, the likely mistake and a hint. Markdown + LaTeX.")


async def _parse(client: anthropic.AsyncAnthropic, prompt: str, schema: type[BaseModel]):
    response = await client.beta.messages.parse(
        model=MODEL,
        max_tokens=16000,
        messages=[{"role": "user", "content": prompt}],
        output_format=schema,
        output_config={"effort": "low"},
        betas=BETAS,
        fallbacks=FALLBACKS,
    )
    if response.stop_reason == "refusal" or response.parsed_output is None:
        raise RuntimeError("Claude couldn't produce a result for that request. Try another topic.")
    return response.parsed_output


async def generate_practice(
    client: anthropic.AsyncAnthropic,
    *,
    topic: str,
    grade: str,
    difficulty: Literal["Easy", "Medium", "Hard"],
    language: str,
    avoid: list[str] | None = None,
) -> PracticeProblem:
    avoid_txt = ""
    if avoid:
        avoid_txt = "\nDo not repeat any of these earlier problems:\n" + "\n".join(f"- {p}" for p in avoid[-10:])
    prompt = (
        f"Create one {difficulty.lower()} math practice problem about: {topic}.\n"
        f"Student level: {grade}. Write everything in {language}.\n"
        "The problem must have a single, checkable final answer. Use LaTeX ($...$) for math "
        "and \\$ for money." + avoid_txt
    )
    return await _parse(client, prompt, PracticeProblem)


async def grade_answer(
    client: anthropic.AsyncAnthropic, problem: PracticeProblem, student_answer: str, language: str
) -> Grade:
    prompt = (
        "You are grading a student's answer to a math practice problem.\n\n"
        f"Problem:\n{problem.problem}\n\nCorrect answer: {problem.answer}\n\n"
        f"Reference solution:\n{problem.solution}\n\n"
        f"Student's answer:\n{student_answer}\n\n"
        "Accept answers that are mathematically equivalent (different form, simplified or not, "
        "reasonable rounding). Do not reveal the full solution in the feedback if the answer is wrong; "
        f"give a hint instead. Write the feedback in {language}."
    )
    return await _parse(client, prompt, Grade)
