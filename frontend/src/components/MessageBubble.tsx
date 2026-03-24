import { motion } from "framer-motion";
import { Bot, ShieldCheck, ShieldAlert, ShieldQuestion, CircleGauge, TriangleAlert, ChevronDown, ChevronUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Streamdown } from "streamdown";
import "streamdown/styles.css";
import type { Message } from "../types";

const PAGE_REF_RE = /\[(Page\s+(\d+)[^\]]*)\]/gi;

/**
 * Walk the DOM tree inside `container`, find text nodes that contain
 * [Page N] patterns, and replace them with styled <button> elements.
 */
function replacePageRefs(container: HTMLElement) {
	const walker = document.createTreeWalker(
		container,
		NodeFilter.SHOW_TEXT,
	);

	const textNodes: Text[] = [];
	let node: Node | null;
	while ((node = walker.nextNode())) {
		if (PAGE_REF_RE.test(node.textContent || "")) {
			textNodes.push(node as Text);
		}
		PAGE_REF_RE.lastIndex = 0;
	}

	for (const textNode of textNodes) {
		const text = textNode.textContent || "";
		const fragment = document.createDocumentFragment();
		let lastIndex = 0;
		let match: RegExpExecArray | null;

		PAGE_REF_RE.lastIndex = 0;
		while ((match = PAGE_REF_RE.exec(text)) !== null) {
			if (match.index > lastIndex) {
				fragment.appendChild(
					document.createTextNode(text.slice(lastIndex, match.index)),
				);
			}
			const btn = document.createElement("button");
			btn.className = "page-ref-badge";
			// Compact label: "Page 4, Section 3.1" → "p.4 §3.1"
			const fullText = match[1] ?? "";
			const pageNum = match[2] ?? "";
			const extra = fullText
				.replace(/^Page\s+\d+/i, "")
				.replace(/,?\s*Section\s+/i, " §")
				.replace(/,?\s*Clause\s+/i, " cl.")
				.replace(/,?\s*Paragraph\s+/i, " ¶")
				.trim();
			btn.textContent = extra ? `p.${pageNum} ${extra}` : `p.${pageNum}`;
			btn.dataset.page = pageNum;
			btn.type = "button";
			fragment.appendChild(btn);
			lastIndex = PAGE_REF_RE.lastIndex;
		}

		if (lastIndex < text.length) {
			fragment.appendChild(
				document.createTextNode(text.slice(lastIndex)),
			);
		}

		textNode.parentNode?.replaceChild(fragment, textNode);
	}
}

function VerificationBadge({ score }: { score: number }) {
	if (score >= 0.8) {
		return (
			<span className="verification-badge verification-high" title={`${Math.round(score * 100)}% of citations verified`}>
				<ShieldCheck className="h-3 w-3" />
				Verified
			</span>
		);
	}
	if (score >= 0.5) {
		return (
			<span className="verification-badge verification-medium" title={`${Math.round(score * 100)}% of citations verified`}>
				<ShieldQuestion className="h-3 w-3" />
				Partially verified
			</span>
		);
	}
	return (
		<span className="verification-badge verification-low" title={`${Math.round(score * 100)}% of citations verified`}>
			<ShieldAlert className="h-3 w-3" />
			Needs review
		</span>
	);
}

const CONFIDENCE_CONFIG = {
	high: { label: "High confidence", className: "confidence-high" },
	medium: { label: "Medium confidence", className: "confidence-medium" },
	low: { label: "Low confidence", className: "confidence-low" },
} as const;

function ConfidenceBadge({ level }: { level: "high" | "medium" | "low" }) {
	const config = CONFIDENCE_CONFIG[level];
	return (
		<span className={`confidence-badge ${config.className}`}>
			<CircleGauge className="h-3 w-3" />
			{config.label}
		</span>
	);
}

function FactCheckWarnings({ warnings }: { warnings: { claim: string; reason: string }[] }) {
	const [expanded, setExpanded] = useState(false);

	return (
		<div className="fact-check-container">
			<button
				type="button"
				className="fact-check-toggle"
				onClick={() => setExpanded((v) => !v)}
			>
				<TriangleAlert className="h-3 w-3" />
				<span>{warnings.length} potential {warnings.length === 1 ? "issue" : "issues"} flagged</span>
				{expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
			</button>
			{expanded && (
				<ul className="fact-check-list">
					{warnings.map((w, i) => (
						<li key={`${w.claim.slice(0, 20)}-${i}`} className="fact-check-item">
							<p className="fact-check-claim">&ldquo;{w.claim}&rdquo;</p>
							<p className="fact-check-reason">{w.reason}</p>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

interface MessageBubbleProps {
	message: Message;
	onPageRef?: (page: number) => void;
}

export function MessageBubble({ message, onPageRef }: MessageBubbleProps) {
	const contentRef = useRef<HTMLDivElement>(null);

	// After Streamdown renders, replace [Page N] text with clickable badges
	useEffect(() => {
		if (contentRef.current && message.role === "assistant") {
			replacePageRefs(contentRef.current);
		}
	}, [message.content, message.role]);

	const handleClick = useCallback(
		(e: React.MouseEvent) => {
			const target = e.target as HTMLElement;
			if (target.classList.contains("page-ref-badge")) {
				const page = target.dataset.page;
				if (page) onPageRef?.(Number.parseInt(page, 10));
			}
		},
		[onPageRef],
	);

	if (message.role === "system") {
		return (
			<motion.div
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				transition={{ duration: 0.2 }}
				className="flex justify-center py-2"
			>
				<p className="text-xs text-neutral-400">{message.content}</p>
			</motion.div>
		);
	}

	if (message.role === "user") {
		return (
			<motion.div
				initial={{ opacity: 0, y: 8 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: 0.2 }}
				className="flex justify-end py-1.5"
			>
				<div className="max-w-[90%] rounded-2xl rounded-br-md bg-neutral-100 px-3 py-2 md:max-w-[75%] md:px-4 md:py-2.5">
					<p className="whitespace-pre-wrap text-sm text-neutral-800">
						{message.content}
					</p>
				</div>
			</motion.div>
		);
	}

	// Assistant message
	return (
		<motion.div
			initial={{ opacity: 0, y: 8 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.2 }}
			className="flex gap-2 py-1.5 md:gap-3"
		>
			<div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-neutral-900 md:h-7 md:w-7">
				<Bot className="h-3.5 w-3.5 text-white md:h-4 md:w-4" />
			</div>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: badge clicks are handled via delegation */}
			<div className="min-w-0 max-w-[90%] md:max-w-[80%]" onClick={handleClick}>
				<div className="prose" ref={contentRef}>
					<Streamdown>{message.content}</Streamdown>
				</div>
				{(message.sources_cited > 0 || message.confidence) && (
					<div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-neutral-400">
						{message.sources_cited > 0 && (
							<span>
								{message.sources_cited} source
								{message.sources_cited !== 1 ? "s" : ""} cited
							</span>
						)}
						{message.verification_score != null && (
							<VerificationBadge score={message.verification_score} />
						)}
						{message.confidence && (
							<ConfidenceBadge level={message.confidence} />
						)}
					</div>
				)}
				{message.fact_check_warnings && message.fact_check_warnings.length > 0 && (
					<FactCheckWarnings warnings={message.fact_check_warnings} />
				)}
			</div>
		</motion.div>
	);
}

interface StreamingBubbleProps {
	content: string;
	onPageRef?: (page: number) => void;
}

export function StreamingBubble({ content, onPageRef }: StreamingBubbleProps) {
	const contentRef = useRef<HTMLDivElement>(null);
	const prevLengthRef = useRef(0);

	// During streaming, only run replacement when content grows significantly
	// (avoids thrashing on every character)
	useEffect(() => {
		if (!contentRef.current || !content) return;
		// Only process when we've accumulated at least 20 new chars
		// or content includes a closing bracket (possible end of [Page N])
		const delta = content.length - prevLengthRef.current;
		if (delta > 20 || content.slice(-1) === "]") {
			replacePageRefs(contentRef.current);
			prevLengthRef.current = content.length;
		}
	}, [content]);

	const handleClick = useCallback(
		(e: React.MouseEvent) => {
			const target = e.target as HTMLElement;
			if (target.classList.contains("page-ref-badge")) {
				const page = target.dataset.page;
				if (page) onPageRef?.(Number.parseInt(page, 10));
			}
		},
		[onPageRef],
	);

	return (
		<div className="flex gap-2 py-1.5 md:gap-3">
			<div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-neutral-900 md:h-7 md:w-7">
				<Bot className="h-3.5 w-3.5 text-white md:h-4 md:w-4" />
			</div>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: badge clicks are handled via delegation */}
			<div className="min-w-0 max-w-[90%] md:max-w-[80%]" onClick={handleClick}>
				{content ? (
					<div className="prose" ref={contentRef}>
						<Streamdown mode="streaming">{content}</Streamdown>
					</div>
				) : (
					<div className="flex items-center gap-1 py-2">
						<span className="h-1.5 w-1.5 animate-pulse rounded-full bg-neutral-400" />
						<span
							className="h-1.5 w-1.5 animate-pulse rounded-full bg-neutral-400"
							style={{ animationDelay: "0.15s" }}
						/>
						<span
							className="h-1.5 w-1.5 animate-pulse rounded-full bg-neutral-400"
							style={{ animationDelay: "0.3s" }}
						/>
					</div>
				)}
				<span className="inline-block h-4 w-0.5 animate-pulse bg-neutral-400" />
			</div>
		</div>
	);
}
