1. Minor style improvements (e.g. alignment fixes). Mobile not yet addressed.

2. Multi-document uploads

3. Basic mobile support

4. More accurate links. Clicking a citation highlights the correct document and page.

5. Post-response citation verification
   - Extracts each claim and its cited page from the LLM response
   - Verifies each citation against the actual page text via a dedicated verification agent
   - All checks run concurrently; pages that don't exist in the document auto-fail
   - Verification score (0.0–1.0) stored per message, displayed as a badge (Verified / Partially verified / Needs review)

6. Confidence score
   - System prompt instructs the LLM to self-assess confidence (high/medium/low) via a hidden `<!-- confidence: LEVEL -->` tag
   - Tag is parsed and stripped from the response before storage
   - Displayed as a colored badge alongside citation info

7. Self-reflection fact-check
   - A separate fact-check agent reviews the full answer against the document to catch unsupported claims, including uncited ones
   - Runs in parallel with citation verification — no extra latency
   - Flagged claims stored as JSON; frontend shows a collapsible warnings panel with each claim and reason
