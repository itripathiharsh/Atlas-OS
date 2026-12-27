import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

/** Draws every page of a PDF one under the other, so it scrolls like any other text. */
export const PdfPages: React.FC<{ url: string; title: string; onReady: () => void; onError: (message: string) => void }> = ({ url, title, onReady, onError }) => {
  const holder = useRef<HTMLDivElement>(null);
  const report = useRef({ onReady, onError });
  const [drawing, setDrawing] = useState(true);

  useEffect(() => {
    report.current = { onReady, onError };
  });

  useEffect(() => {
    let stopped = false;
    let close: (() => void) | undefined;
    const draw = async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdfjs.getDocument({ url, isEvalSupported: false });
      close = () => void task.destroy();
      const pdf = await task.promise;
      for (let n = 1; n <= pdf.numPages && !stopped; n++) {
        const page = await pdf.getPage(n);
        const box = holder.current;
        if (stopped || !box) return;
        const width = Math.max(280, box.clientWidth);
        const viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * Math.min(2, window.devicePixelRatio || 1) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `${title}, page ${n} of ${pdf.numPages}`);
        box.appendChild(canvas);
        await page.render({ canvas, viewport }).promise;
      }
      if (stopped) return;
      setDrawing(false);
      report.current.onReady();
    };
    const box = holder.current;
    draw().catch(() => {
      if (stopped) return;
      setDrawing(false);
      report.current.onError('This PDF could not be shown here.');
    });
    return () => {
      stopped = true;
      close?.();
      box?.replaceChildren();
    };
  }, [url, title]);

  return (
    <>
      <div ref={holder} className="reader-pages" />
      {drawing && <p className="reader-wait"><Loader2 size={15} className="animate-spin" /> Opening the pages…</p>}
    </>
  );
};
