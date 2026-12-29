import type { ReactNode } from 'react';
export function LapSessionShell({children,editor}:{children:ReactNode;editor?:boolean;authBypassEnabled?:boolean}){
  return <div className={editor ? "min-w-0 space-y-4 text-[#1A1B23]" : "min-w-0 space-y-4 text-foreground"}>{children}</div>;
}
