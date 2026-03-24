What was implemented:

1. Minor style improvements (e.g. alignment fixes) and a basic mobile version. The look is very important - even small UI issues can cause users to lose trust in the tool.

2. Multi-document uploads as requested. The imporanance of these feature also follows from the data analysis - look like that users are creating multiple sessions for different docs. And another part of the data shows that the longer sessions the better feedback is. So if we aim to the UI and don't quite worry about token savings this is a good idea. However at some moment the traidoff between saved tokens should be taken into account. Check imporvements.md for more details on that.

Next section aims to address the most critical issue - missing citations. The implementation includes:

3. Added more accurate links. Clicking a citation highlights the correct document and page. This allows imporve user confidence in the output quality. Which is the major concern accourding to the data.

4. Post-response citation verification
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
