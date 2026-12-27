import React, { useEffect, useState } from 'react';

/** A slider for goals moved by hand, saved when it is let go. A plain bar when it cannot be moved here. */
export const GoalProgress: React.FC<{ title: string; progress: number; editable: boolean; onSave: (value: number) => void; children?: (value: number) => React.ReactNode }> = ({ title, progress, editable, onSave, children }) => {
  const [value, setValue] = useState(progress);
  useEffect(() => setValue(progress), [progress]);
  const save = () => { if (value !== progress) onSave(value); };
  return (
    <>
      {children?.(value)}
      {editable ? (
        <input type="range" className="goal-slider" min={0} max={100} step={5} value={value} aria-label={`Progress of ${title}`} onChange={(e) => setValue(Number(e.target.value))} onPointerUp={save} onKeyUp={save} onBlur={save} />
      ) : (
        <div className={`meter ${value >= 100 ? 'ok' : ''}`}><span style={{ width: `${value}%` }} /></div>
      )}
    </>
  );
};
