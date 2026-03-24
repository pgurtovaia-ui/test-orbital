import { useCallback, useState } from "react";
import { ChatSidebar } from "./components/ChatSidebar";
import { ChatWindow } from "./components/ChatWindow";
import { DocumentPanel } from "./components/DocumentPanel";
import { TooltipProvider } from "./components/ui/tooltip";
import { useConversations } from "./hooks/use-conversations";
import { useDocument } from "./hooks/use-document";
import { useMessages } from "./hooks/use-messages";

export default function App() {
	const {
		conversations,
		selectedId,
		loading: conversationsLoading,
		create,
		select,
		remove,
		refresh: refreshConversations,
	} = useConversations();

	const {
		messages,
		loading: messagesLoading,
		error: messagesError,
		streaming,
		streamingContent,
		send,
	} = useMessages(selectedId);

	const {
		documents: conversationDocs,
		upload,
		refresh: refreshDocument,
	} = useDocument(selectedId);

	const [sidebarOpen, setSidebarOpen] = useState(false);
	const [docPanelOpen, setDocPanelOpen] = useState(false);

	const handleSend = useCallback(
		async (content: string) => {
			await send(content);
			refreshConversations();
		},
		[send, refreshConversations],
	);

	const handleUpload = useCallback(
		async (file: File) => {
			const doc = await upload(file);
			if (doc) {
				refreshDocument();
				refreshConversations();
			}
		},
		[upload, refreshDocument, refreshConversations],
	);

	const handleCreate = useCallback(async () => {
		await create();
	}, [create]);

	const handleSelect = useCallback(
		(id: string) => {
			select(id);
			setSidebarOpen(false);
		},
		[select],
	);

	// Page navigation from citation refs — use a counter to allow
	// clicking the same page ref twice (re-triggers the highlight).
	const [pageTarget, setPageTarget] = useState<{ page: number; seq: number } | null>(null);
	const handlePageRef = useCallback((page: number) => {
		setPageTarget((prev) => ({ page, seq: (prev?.seq ?? 0) + 1 }));
		setDocPanelOpen(true);
	}, []);

	return (
		<TooltipProvider delayDuration={200}>
			<div className="relative flex h-screen overflow-hidden bg-neutral-50">
				{/* Mobile sidebar overlay */}
				{sidebarOpen && (
					<div
						className="fixed inset-0 z-30 bg-black/30 md:hidden"
						onClick={() => setSidebarOpen(false)}
						onKeyDown={() => {}}
					/>
				)}

				<div
					className={`fixed inset-y-0 left-0 z-40 transform transition-transform duration-200 md:relative md:translate-x-0 md:z-auto ${
						sidebarOpen ? "translate-x-0" : "-translate-x-full"
					}`}
				>
					<ChatSidebar
						conversations={conversations}
						selectedId={selectedId}
						loading={conversationsLoading}
						onSelect={handleSelect}
						onCreate={handleCreate}
						onDelete={remove}
					/>
				</div>

				<ChatWindow
					messages={messages}
					loading={messagesLoading}
					error={messagesError}
					streaming={streaming}
					streamingContent={streamingContent}
					hasDocument={conversationDocs.length > 0}
					conversationId={selectedId}
					onSend={handleSend}
					onUpload={handleUpload}
					onPageRef={handlePageRef}
					onToggleSidebar={() => setSidebarOpen((v) => !v)}
					onToggleDocPanel={() => setDocPanelOpen((v) => !v)}
					docCount={conversationDocs.length}
				/>

				{/* Mobile doc panel overlay */}
				{docPanelOpen && (
					<div
						className="fixed inset-0 z-30 bg-black/30 md:hidden"
						onClick={() => setDocPanelOpen(false)}
						onKeyDown={() => {}}
					/>
				)}

				<div
					className={`fixed inset-y-0 right-0 z-40 transform transition-transform duration-200 md:relative md:translate-x-0 md:z-auto ${
						docPanelOpen ? "translate-x-0" : "translate-x-full"
					} md:transform-none`}
				>
					<DocumentPanel
						conversationDocs={conversationDocs}
						targetPage={pageTarget}
						onClose={() => setDocPanelOpen(false)}
					/>
				</div>
			</div>
		</TooltipProvider>
	);
}
