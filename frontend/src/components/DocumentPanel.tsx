import * as Tabs from "@radix-ui/react-tabs";
import {
	ChevronLeft,
	ChevronRight,
	FileText,
	Library,
	Loader2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Document as PDFDocument, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { getDocumentUrl } from "../lib/api";
import { relativeTime } from "../lib/utils";
import type { Document } from "../types";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
	"pdfjs-dist/build/pdf.worker.min.mjs",
	import.meta.url,
).toString();

const MIN_WIDTH = 280;
const MAX_WIDTH = 700;
const DEFAULT_WIDTH = 400;

interface DocumentPanelProps {
	conversationDocs: Document[];
	allDocuments: Document[];
	documentsLoading: boolean;
	targetPage?: { page: number; seq: number } | null;
}

export function DocumentPanel({
	conversationDocs,
	allDocuments,
	documentsLoading,
	targetPage,
}: DocumentPanelProps) {
	const [activeTab, setActiveTab] = useState("viewer");
	const [previewDoc, setPreviewDoc] = useState<Document | null>(null);
	const [numPages, setNumPages] = useState<number>(0);
	const [currentPage, setCurrentPage] = useState(1);
	const [pdfLoading, setPdfLoading] = useState(true);
	const [pdfError, setPdfError] = useState<string | null>(null);
	const [width, setWidth] = useState(DEFAULT_WIDTH);
	const [dragging, setDragging] = useState(false);
	const [highlightPage, setHighlightPage] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);

	// Navigate to page when a citation ref is clicked
	useEffect(() => {
		if (targetPage && targetPage.page >= 1 && (!numPages || targetPage.page <= numPages)) {
			setCurrentPage(targetPage.page);
			setActiveTab("viewer");
			setHighlightPage(true);
			const timer = setTimeout(() => setHighlightPage(false), 1200);
			return () => clearTimeout(timer);
		}
	}, [targetPage?.page, targetPage?.seq, numPages]);

	const viewerDoc = previewDoc ?? conversationDocs[0] ?? null;

	const handleDocumentClick = useCallback(
		(doc: Document) => {
			setPreviewDoc(doc);
			setCurrentPage(1);
			setPdfLoading(true);
			setPdfError(null);
			setActiveTab("viewer");
		},
		[],
	);

	const handleMouseDown = useCallback(
		(e: React.MouseEvent) => {
			e.preventDefault();
			setDragging(true);

			const startX = e.clientX;
			const startWidth = width;

			const handleMouseMove = (moveEvent: MouseEvent) => {
				const delta = startX - moveEvent.clientX;
				const newWidth = Math.min(
					MAX_WIDTH,
					Math.max(MIN_WIDTH, startWidth + delta),
				);
				setWidth(newWidth);
			};

			const handleMouseUp = () => {
				setDragging(false);
				window.removeEventListener("mousemove", handleMouseMove);
				window.removeEventListener("mouseup", handleMouseUp);
			};

			window.addEventListener("mousemove", handleMouseMove);
			window.addEventListener("mouseup", handleMouseUp);
		},
		[width],
	);

	const pdfPageWidth = width - 48;

	return (
		<div
			ref={containerRef}
			style={{ width }}
			className="relative flex h-full flex-shrink-0 flex-col border-l border-neutral-200 bg-white"
		>
			{/* Resize handle */}
			<div
				className={`absolute top-0 left-0 z-10 h-full w-1.5 cursor-col-resize transition-colors hover:bg-neutral-300 ${
					dragging ? "bg-neutral-400" : ""
				}`}
				onMouseDown={handleMouseDown}
			/>

			<Tabs.Root value={activeTab} onValueChange={setActiveTab} className="flex flex-1 flex-col">
				<Tabs.List className="flex shrink-0 border-b border-neutral-200">
					<Tabs.Trigger
						value="viewer"
						className="flex flex-1 items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-neutral-500 data-[state=active]:text-neutral-900 data-[state=active]:shadow-[inset_0_-2px_0_0_currentColor]"
					>
						<FileText className="h-3.5 w-3.5" />
						Viewer
					</Tabs.Trigger>
					<Tabs.Trigger
						value="documents"
						className="flex flex-1 items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-neutral-500 data-[state=active]:text-neutral-900 data-[state=active]:shadow-[inset_0_-2px_0_0_currentColor]"
					>
						<Library className="h-3.5 w-3.5" />
						Documents
					</Tabs.Trigger>
				</Tabs.List>

				{/* Viewer tab */}
				<Tabs.Content value="viewer" className="flex flex-1 flex-col data-[state=inactive]:hidden">
					{!viewerDoc ? (
						<div className="flex flex-1 flex-col items-center justify-center">
							<FileText className="mb-3 h-10 w-10 text-neutral-300" />
							<p className="text-sm text-neutral-400">No document uploaded</p>
						</div>
					) : (
						<>
							{/* Document header */}
							<div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
								<div className="min-w-0">
									<p className="truncate text-sm font-medium text-neutral-800">
										{viewerDoc.filename}
									</p>
									<p className="text-xs text-neutral-400">
										{viewerDoc.page_count} page
										{viewerDoc.page_count !== 1 ? "s" : ""}
									</p>
								</div>
							</div>

							{/* PDF content */}
							<div className="flex-1 overflow-y-auto p-4">
								{pdfError && (
									<div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
										{pdfError}
									</div>
								)}

								<PDFDocument
									file={getDocumentUrl(viewerDoc.id)}
									onLoadSuccess={({ numPages: pages }) => {
										setNumPages(pages);
										setPdfLoading(false);
										setPdfError(null);
									}}
									onLoadError={(error) => {
										setPdfError(`Failed to load PDF: ${error.message}`);
										setPdfLoading(false);
									}}
									loading={
										<div className="flex items-center justify-center py-12">
											<Loader2 className="h-6 w-6 animate-spin text-neutral-400" />
										</div>
									}
								>
									{!pdfLoading && !pdfError && (
										<div className={highlightPage ? "page-highlight" : ""}>
											<Page
												pageNumber={currentPage}
												width={pdfPageWidth}
												loading={
													<div className="flex items-center justify-center py-12">
														<Loader2 className="h-5 w-5 animate-spin text-neutral-300" />
													</div>
												}
											/>
										</div>
									)}
								</PDFDocument>
							</div>

							{/* Page navigation */}
							{numPages > 0 && (
								<div className="flex items-center justify-center gap-3 border-t border-neutral-100 px-4 py-2.5">
									<Button
										variant="ghost"
										size="icon"
										className="h-7 w-7"
										disabled={currentPage <= 1}
										onClick={() =>
											setCurrentPage((p) => Math.max(1, p - 1))
										}
									>
										<ChevronLeft className="h-4 w-4" />
									</Button>
									<span className="text-xs text-neutral-500">
										Page {currentPage} of {numPages}
									</span>
									<Button
										variant="ghost"
										size="icon"
										className="h-7 w-7"
										disabled={currentPage >= numPages}
										onClick={() =>
											setCurrentPage((p) => Math.min(numPages, p + 1))
										}
									>
										<ChevronRight className="h-4 w-4" />
									</Button>
								</div>
							)}
						</>
					)}
				</Tabs.Content>

				{/* Documents tab */}
				<Tabs.Content value="documents" className="flex flex-1 flex-col data-[state=inactive]:hidden">
					<ScrollArea className="flex-1">
						<div className="p-2">
							{documentsLoading && allDocuments.length === 0 && (
								<div className="space-y-2 p-2">
									{[1, 2, 3].map((i) => (
										<div key={i} className="animate-pulse space-y-1">
											<div className="h-4 w-3/4 rounded bg-neutral-100" />
											<div className="h-3 w-1/2 rounded bg-neutral-50" />
										</div>
									))}
								</div>
							)}

							{!documentsLoading && allDocuments.length === 0 && (
								<p className="px-2 py-8 text-center text-xs text-neutral-400">
									No documents uploaded
								</p>
							)}

							{allDocuments.map((doc) => (
								<button
									type="button"
									key={doc.id}
									onClick={() => handleDocumentClick(doc)}
									className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-neutral-50"
								>
									<FileText className="mt-0.5 h-4 w-4 flex-shrink-0 text-neutral-400" />
									<div className="min-w-0 flex-1">
										<p className="truncate text-sm font-medium text-neutral-800">
											{doc.filename}
										</p>
										<p className="mt-0.5 text-xs text-neutral-400">
											{doc.page_count} page
											{doc.page_count !== 1 ? "s" : ""}
											{" · "}
											{relativeTime(doc.uploaded_at)}
										</p>
									</div>
								</button>
							))}
						</div>
					</ScrollArea>
				</Tabs.Content>
			</Tabs.Root>
		</div>
	);
}
