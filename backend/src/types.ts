export type Note = {
  id: number;
  title: string;
  content: string;
  originalContent: string | null; // pre-remix text, null if never remixed
  createdAt: string; // ISO
  updatedAt: string; // ISO
};

export type NoteInput = {
  title: string;
  content: string;
};
