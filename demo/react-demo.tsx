import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RoughNotation, RoughNotationGroup } from '../src/react';

function Review() {
  const [reviewed, setReviewed] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <>
      <RoughNotationGroup show={reviewed} onShown={() => setDone(true)}>
        <p>
          Our <RoughNotation type="strike-through" color="#d8322a" strokeWidth={3} multiline animateHide>best-in-class</RoughNotation>{' '}
          team has <RoughNotation type="underline" color="#1f5fd6" strokeWidth={3} multiline animateHide>good news</RoughNotation>:
          the new version <RoughNotation type="highlight" color="#e4ff3c" multiline animateHide>ships on Friday.</RoughNotation>
        </p>
      </RoughNotationGroup>
      <div className="review-actions">
      <button type="button" onClick={() => { setReviewed(!reviewed); setDone(false); }}>
        {reviewed ? 'Clear the marks' : 'Review the draft'}
      </button>
      <span role="status">{done ? 'Reviewed.' : ''}</span>
      </div>
    </>
  );
}

export function mountReact(root: HTMLElement): void {
  createRoot(root).render(<Review />);
}
