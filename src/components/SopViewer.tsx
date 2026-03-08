'use client';

export function SopViewer({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="rounded-xl border bg-white p-5">
      <pre className="whitespace-pre-wrap text-sm text-slate-700">{lines.join('\n')}</pre>
    </div>
  );
}
