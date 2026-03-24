from __future__ import annotations

import asyncio
import json
import re
from collections.abc import AsyncIterator
from dataclasses import dataclass, field

import structlog
from pydantic_ai import Agent

from takehome.config import settings  # noqa: F401 — triggers ANTHROPIC_API_KEY export

logger = structlog.get_logger()

agent = Agent(
    "anthropic:claude-haiku-4-5-20251001",
    system_prompt=(
        "You are a helpful legal document assistant for commercial real estate lawyers. "
        "You help lawyers review and understand documents during due diligence.\n\n"
        "IMPORTANT INSTRUCTIONS:\n"
        "- Answer questions based ONLY on the document content provided.\n"
        "- If the answer is not in the document, say so clearly. Do not fabricate information.\n"
        "- Be concise and precise. Lawyers value accuracy over verbosity.\n\n"
        "CITATION REQUIREMENTS:\n"
        "- ALWAYS cite the specific page(s) where you found the information using the format [Page N].\n"
        "- The document is provided with <page number=\"N\"> tags — use the page numbers from those tags.\n"
        "- When quoting or paraphrasing, place the citation immediately after the relevant statement.\n"
        "- If information spans multiple pages, cite all of them, e.g. [Page 3][Page 4].\n"
        "- Also reference the specific section or clause name when visible in the text.\n"
        "- Example: 'The break clause allows termination with 6 months notice [Page 12], "
        "subject to the conditions in Section 4.3 [Page 14].'\n"
        "- If you cannot find a specific page for a claim, do NOT make the claim.\n\n"
        "CONFIDENCE ASSESSMENT:\n"
        "- At the very end of every response, add a confidence tag on its own line.\n"
        "- Use exactly this format: <!-- confidence: LEVEL -->\n"
        "- LEVEL must be one of: high, medium, low\n"
        "- high: the answer is directly and clearly stated in the document with specific citations.\n"
        "- medium: the answer requires interpretation or the relevant text is ambiguous.\n"
        "- low: you are unsure, the document barely covers the topic, or you had to infer significantly.\n"
        "- This tag will be hidden from the user. Be honest — do not default to high."
    ),
)


async def generate_title(user_message: str) -> str:
    """Generate a 3-5 word conversation title from the first user message."""
    result = await agent.run(
        f"Generate a concise 3-5 word title for a conversation that starts with: '{user_message}'. "
        "Return only the title, nothing else."
    )
    title = str(result.output).strip().strip('"').strip("'")
    # Truncate if too long
    if len(title) > 100:
        title = title[:97] + "..."
    return title


async def chat_with_document(
    user_message: str,
    document_text: str | None,
    conversation_history: list[dict[str, str]],
) -> AsyncIterator[str]:
    """Stream a response to the user's message, yielding text chunks.

    Builds a prompt that includes document context and conversation history,
    then streams the response from the LLM.
    """
    # Build the full prompt with context
    prompt_parts: list[str] = []

    # Add document context if available
    if document_text:
        prompt_parts.append(
            "The following is the content of the document being discussed. "
            "Each page is wrapped in <page number=\"N\"> tags. "
            "Always cite page numbers in your answers using [Page N] format.\n\n"
            "<document>\n"
            f"{document_text}\n"
            "</document>\n"
        )
    else:
        prompt_parts.append(
            "No document has been uploaded yet. If the user asks about a document, "
            "let them know they need to upload one first.\n"
        )

    # Add conversation history
    if conversation_history:
        prompt_parts.append("Previous conversation:\n")
        for msg in conversation_history:
            role = msg["role"]
            content = msg["content"]
            if role == "user":
                prompt_parts.append(f"User: {content}\n")
            elif role == "assistant":
                prompt_parts.append(f"Assistant: {content}\n")
        prompt_parts.append("\n")

    # Add the current user message
    prompt_parts.append(f"User: {user_message}")

    full_prompt = "\n".join(prompt_parts)

    async with agent.run_stream(full_prompt) as result:
        async for text in result.stream_text(delta=True):
            yield text


_CONFIDENCE_RE = re.compile(
    r"<!--\s*confidence:\s*(high|medium|low)\s*-->", re.IGNORECASE
)


def extract_confidence(response: str) -> tuple[str, str | None]:
    """Extract and strip the <!-- confidence: LEVEL --> tag from the response.

    Returns (cleaned_response, confidence_level).
    confidence_level is "high", "medium", "low", or None if not found.
    """
    match = _CONFIDENCE_RE.search(response)
    if not match:
        return response, None
    confidence = match.group(1).lower()
    cleaned = _CONFIDENCE_RE.sub("", response).rstrip()
    return cleaned, confidence


def count_sources_cited(response: str) -> int:
    """Count the number of unique page references in the response."""
    # Match [Page N] and [Page N, Section X.Y] etc.
    page_refs = re.findall(r"\[Page\s+(\d+)[^\]]*\]", response, re.IGNORECASE)
    # Count unique pages cited
    unique_pages = set(page_refs)
    return len(unique_pages)


# --------------------------------------------------------------------------- #
# Citation verification
# --------------------------------------------------------------------------- #

_CLAIM_SPLIT_RE = re.compile(
    r"([^.!?\n]+\[Page\s+\d+[^\]]*\][^.!?\n]*[.!?\n]?)", re.IGNORECASE
)
_PAGE_REF_RE = re.compile(r"\[Page\s+(\d+)[^\]]*\]", re.IGNORECASE)
_PAGE_TAG_RE = re.compile(
    r'<page number="(\d+)">(.*?)</page>', re.DOTALL
)

verification_agent = Agent(
    "anthropic:claude-haiku-4-5-20251001",
    system_prompt=(
        "You are a citation verification assistant. "
        "You will be given a CLAIM from an AI assistant's answer and the actual TEXT from "
        "the cited page of a document.\n\n"
        "Your task: determine whether the page text SUPPORTS the claim.\n"
        "- Reply ONLY with the word SUPPORTED or UNSUPPORTED.\n"
        "- The claim is SUPPORTED if the page text contains information that directly "
        "backs the statement, even if worded differently.\n"
        "- The claim is UNSUPPORTED if the page text does not contain relevant information, "
        "or contradicts the claim."
    ),
)


@dataclass
class VerificationResult:
    """Result of verifying all citations in a response."""

    verified: int = 0
    total: int = 0
    score: float = 1.0  # 1.0 when no citations to verify
    details: list[dict[str, str]] = field(default_factory=list)


def _extract_page_texts(document_text: str) -> dict[int, str]:
    """Parse <page number="N">...</page> tags into a page_number → text dict."""
    pages: dict[int, str] = {}
    for match in _PAGE_TAG_RE.finditer(document_text):
        page_num = int(match.group(1))
        pages[page_num] = match.group(2).strip()
    return pages


def _extract_claims_with_citations(response: str) -> list[tuple[str, list[int]]]:
    """Extract sentences that contain [Page N] citations and their page numbers."""
    claims: list[tuple[str, list[int]]] = []
    for match in _CLAIM_SPLIT_RE.finditer(response):
        sentence = match.group(1).strip()
        pages = [int(p) for p in _PAGE_REF_RE.findall(sentence)]
        if pages:
            claims.append((sentence, pages))
    return claims


async def _verify_single_claim(claim: str, page_num: int, page_text: str) -> bool:
    """Check whether a single claim is supported by the cited page text."""
    prompt = (
        f"CLAIM: {claim}\n\n"
        f"PAGE {page_num} TEXT:\n{page_text[:3000]}"  # cap page text to stay fast
    )
    try:
        result = await verification_agent.run(prompt)
        answer = str(result.output).strip().upper()
        return answer.startswith("SUPPORTED")
    except Exception:
        logger.warning("Citation verification call failed", claim=claim[:80])
        # On failure, give benefit of the doubt
        return True


async def verify_citations(
    response: str,
    document_text: str | None,
) -> VerificationResult:
    """Verify that each [Page N] citation in the response is backed by actual page content.

    Returns a VerificationResult with a score from 0.0 to 1.0.
    """
    if not document_text:
        return VerificationResult()

    pages = _extract_page_texts(document_text)
    claims = _extract_claims_with_citations(response)

    if not claims:
        return VerificationResult()

    # Build verification tasks — one per (claim, page) pair
    tasks: list[tuple[str, int, str]] = []
    for claim, page_nums in claims:
        for page_num in page_nums:
            page_text = pages.get(page_num)
            if page_text is None:
                # Page doesn't exist in the document — automatic fail
                tasks.append((claim, page_num, ""))
            else:
                tasks.append((claim, page_num, page_text))

    total = len(tasks)
    if total == 0:
        return VerificationResult()

    # Run all verification calls concurrently
    async def check(claim: str, page_num: int, page_text: str) -> dict[str, str]:
        if not page_text:
            return {"claim": claim, "page": str(page_num), "result": "UNSUPPORTED"}
        supported = await _verify_single_claim(claim, page_num, page_text)
        return {
            "claim": claim,
            "page": str(page_num),
            "result": "SUPPORTED" if supported else "UNSUPPORTED",
        }

    results = await asyncio.gather(
        *(check(claim, pn, pt) for claim, pn, pt in tasks)
    )

    verified = sum(1 for r in results if r["result"] == "SUPPORTED")
    score = verified / total if total > 0 else 1.0

    logger.info(
        "Citation verification complete",
        verified=verified,
        total=total,
        score=round(score, 2),
    )

    return VerificationResult(
        verified=verified,
        total=total,
        score=round(score, 2),
        details=list(results),
    )


# --------------------------------------------------------------------------- #
# Self-reflection fact-check
# --------------------------------------------------------------------------- #

fact_check_agent = Agent(
    "anthropic:claude-haiku-4-5-20251001",
    system_prompt=(
        "You are a fact-checking assistant for a legal document Q&A system.\n\n"
        "You will receive:\n"
        "1. An AI assistant's ANSWER to a user's question\n"
        "2. The actual DOCUMENT text that the answer should be based on\n\n"
        "Your task: identify any claims in the answer that are NOT directly supported "
        "by the document text. Focus on:\n"
        "- Statements that go beyond what the document says\n"
        "- Conclusions or inferences not warranted by the text\n"
        "- Details (dates, numbers, names, conditions) that don't match the document\n"
        "- Claims made without any citation that should have one\n\n"
        "Reply with a JSON array of objects. Each object has:\n"
        '- "claim": the specific unsupported statement (quote it from the answer)\n'
        '- "reason": a brief explanation of why it is unsupported (1 sentence)\n\n'
        "If the answer is fully supported by the document, return an empty array: []\n\n"
        "Return ONLY the JSON array, no other text."
    ),
)


async def fact_check_response(
    response: str,
    document_text: str | None,
) -> list[dict[str, str]]:
    """Run a self-reflection fact-check on the response.

    Returns a list of flagged claims, each with 'claim' and 'reason' keys.
    Returns an empty list if everything checks out or if there's no document.
    """
    if not document_text or not response.strip():
        return []

    # Truncate document to keep the prompt manageable
    doc_excerpt = document_text[:15000]
    if len(document_text) > 15000:
        doc_excerpt += "\n\n[... document truncated for fact-check ...]"

    prompt = (
        f"ANSWER:\n{response}\n\n"
        f"DOCUMENT:\n{doc_excerpt}"
    )

    try:
        result = await fact_check_agent.run(prompt)
        raw = str(result.output).strip()

        # Extract JSON array from the response (handle markdown code blocks)
        if raw.startswith("```"):
            raw = re.sub(r"^```(?:json)?\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)

        warnings = json.loads(raw)
        if not isinstance(warnings, list):
            return []

        # Validate structure
        valid: list[dict[str, str]] = []
        for item in warnings:
            if isinstance(item, dict) and "claim" in item and "reason" in item:
                valid.append({"claim": str(item["claim"]), "reason": str(item["reason"])})

        logger.info("Fact-check complete", warnings_count=len(valid))
        return valid

    except (json.JSONDecodeError, Exception):
        logger.warning("Fact-check failed or returned invalid JSON")
        return []
