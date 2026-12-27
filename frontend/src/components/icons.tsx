// One stroke width, one grid. Decorative: the button around an icon carries the name.
const icon = (path: React.ReactNode) => {
  const Icon = ({ className = 'size-5' }: { className?: string }) => (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {path}
    </svg>
  );
  return Icon;
};

export const SearchIcon = icon(
  <>
    <circle cx="9" cy="9" r="5.5" />
    <path d="m13 13 3.8 3.8" />
  </>,
);
export const PlusIcon = icon(<path d="M10 4v12M4 10h12" />);
export const CloseIcon = icon(<path d="m5 5 10 10M15 5 5 15" />);
export const BackIcon = icon(<path d="m12 4.5-5.5 5.5 5.5 5.5" />);
export const MoreIcon = icon(<path d="M4.5 10h.01M10 10h.01M15.5 10h.01" strokeWidth="2.6" />);
export const SunIcon = icon(
  <>
    <circle cx="10" cy="10" r="3.2" />
    <path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7 6 6M14 14l1.3 1.3M15.3 4.7 14 6M6 14l-1.3 1.3" />
  </>,
);
export const MoonIcon = icon(<path d="M16.2 11.8A6.7 6.7 0 0 1 8.2 3.8a6.7 6.7 0 1 0 8 8Z" />);
export const SystemIcon = icon(
  <>
    <circle cx="10" cy="10" r="6.5" />
    <path d="M10 3.5v13a6.5 6.5 0 0 0 0-13Z" fill="currentColor" stroke="none" />
  </>,
);
export const KeysIcon = icon(
  <>
    <rect x="2.5" y="5" width="15" height="10.5" rx="2" />
    <path d="M5.8 8.2h.01M8.6 8.2h.01M11.4 8.2h.01M14.2 8.2h.01M6.5 12.2h7" />
  </>,
);
export const LeaveIcon = icon(<path d="M8 3.5H4.5v13H8M8.5 10h8M13.5 6.8l3.2 3.2-3.2 3.2" />);
export const HeadingIcon = icon(<path d="M5 4v12M15 4v12M5 10h10" />);
export const ListIcon = icon(
  <path d="M8 5.5h8.5M8 10h8.5M8 14.5h8.5M4 5.5h.01M4 10h.01M4 14.5h.01" />,
);
export const TaskIcon = icon(
  <>
    <rect x="3.5" y="3.5" width="13" height="13" rx="2.5" />
    <path d="m6.8 10.2 2.3 2.3 4.2-4.8" />
  </>,
);
export const BoldIcon = icon(
  <path d="M6 4h4.6a3 3 0 0 1 0 6H6Zm0 6h5.4a3 3 0 0 1 0 6H6Z" strokeWidth="2" />,
);
export const CodeIcon = icon(<path d="m7 6-4 4 4 4M13 6l4 4-4 4" />);
