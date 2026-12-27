import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchNotes, isUnauthorized, type NoteListItem } from '../api';
import useDebounce from './useDebounce';

const NONE: NoteListItem[] = [];

// All notes, newest first, and what the query finds among them
export const useNoteList = (query: string, enabled: boolean) => {
  const wanted = query.trim();
  const debounced = useDebounce(wanted, 120);
  const all = useQuery({
    queryKey: ['notes', ''],
    queryFn: ({ signal }) => fetchNotes('', signal),
    enabled,
  });
  const found = useQuery({
    queryKey: ['notes', debounced],
    queryFn: ({ signal }) => fetchNotes(debounced, signal),
    enabled: enabled && debounced !== '',
    placeholderData: keepPreviousData,
  });

  const searching = wanted !== '';
  const source = searching ? found : all;
  return {
    searching,
    // Until the first results are in, a search shows the list as it was
    rows: (searching ? (found.data ?? all.data) : all.data) ?? NONE,
    // The rows are the answer to what's typed right now, not to an earlier query
    settled: searching
      ? debounced === wanted && found.isSuccess && !found.isPlaceholderData
      : all.isSuccess,
    count: all.data?.length,
    // The server doesn't take this password any more
    signedOut: isUnauthorized(all.error),
    failed: source.isError && !source.data,
    retry: () => void source.refetch(),
  };
};
