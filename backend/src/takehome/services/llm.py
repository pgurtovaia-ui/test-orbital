from __future__ import annotations

import re
from collections.abc import AsyncIterator

from pydantic_ai import Agent

from takehome.config import settings  # noqa: F401 — triggers ANTHROPIC_API_KEY export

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
        "- If you cannot find a specific page for a claim, do NOT make the claim."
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


def count_sources_cited(response: str) -> int:
    """Count the number of unique page references in the response."""
    # Match [Page N] and [Page N, Section X.Y] etc.
    page_refs = re.findall(r"\[Page\s+(\d+)[^\]]*\]", response, re.IGNORECASE)
    # Count unique pages cited
    unique_pages = set(page_refs)
    return len(unique_pages)
