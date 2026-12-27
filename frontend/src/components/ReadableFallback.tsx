import React from 'react';

type Props = { text: string; children: React.ReactNode };

// If the formatting can't be shown, e.g. because the app was updated while this tab was open and
// its old files are gone, the note is still there to read
class ReadableFallback extends React.Component<Props, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <>
        <p role="alert" className="mb-6 text-[0.9375rem] text-soft">
          The formatting couldn't be loaded, so this is the plain text.{' '}
          <button
            type="button"
            className="rounded text-petrol underline underline-offset-4"
            onClick={() => window.location.reload()}
          >
            Reload the page
          </button>
        </p>
        <div className="[overflow-wrap:anywhere] whitespace-pre-wrap">{this.props.text}</div>
      </>
    );
  }
}

export default ReadableFallback;
