import { useEffect, useState } from "react";
import * as api from "../lib/api";
import type { Conversation, Document } from "../types";

export function useDocuments(conversations: Conversation[]) {
	const [documents, setDocuments] = useState<Document[]>([]);
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		const withDocs = conversations.filter((c) => c.has_document);
		if (withDocs.length === 0) {
			setDocuments([]);
			return;
		}

		let cancelled = false;
		setLoading(true);

		Promise.all(withDocs.map((c) => api.fetchConversation(c.id)))
			.then((details) => {
				if (cancelled) return;
				const docs = details.flatMap((d) => d.documents);
				setDocuments(docs);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [conversations]);

	return { documents, loading };
}
