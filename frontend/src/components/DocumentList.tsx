import { FileText } from "lucide-react";
import { relativeTime } from "../lib/utils";
import type { Document } from "../types";
import { ScrollArea } from "./ui/scroll-area";

interface DocumentListProps {
	documents: Document[];
	loading: boolean;
}

export function DocumentList({ documents, loading }: DocumentListProps) {
	return (
		<div className="flex h-full w-[250px] flex-shrink-0 flex-col border-r border-neutral-200 bg-white">
			<div className="flex items-center justify-between border-b border-neutral-100 p-3">
				<span className="text-sm font-semibold text-neutral-700">
					Documents
				</span>
			</div>

			<ScrollArea className="flex-1">
				<div className="p-2">
					{loading && documents.length === 0 && (
						<div className="space-y-2 p-2">
							{[1, 2, 3].map((i) => (
								<div key={i} className="animate-pulse space-y-1">
									<div className="h-4 w-3/4 rounded bg-neutral-100" />
									<div className="h-3 w-1/2 rounded bg-neutral-50" />
								</div>
							))}
						</div>
					)}

					{!loading && documents.length === 0 && (
						<p className="px-2 py-8 text-center text-xs text-neutral-400">
							No documents uploaded
						</p>
					)}

					{documents.map((doc) => (
						<div
							key={doc.id}
							className="flex items-start gap-2.5 rounded-lg px-3 py-2.5"
						>
							<FileText className="mt-0.5 h-4 w-4 flex-shrink-0 text-neutral-400" />
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-medium text-neutral-800">
									{doc.filename}
								</p>
								<p className="mt-0.5 text-xs text-neutral-400">
									{doc.page_count} page{doc.page_count !== 1 ? "s" : ""}
									{" · "}
									{relativeTime(doc.uploaded_at)}
								</p>
							</div>
						</div>
					))}
				</div>
			</ScrollArea>
		</div>
	);
}
