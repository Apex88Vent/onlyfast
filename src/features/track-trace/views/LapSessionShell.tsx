import type { ReactNode } from 'react';
export function LapSessionShell({children,editor}:{children:ReactNode;editor?:boolean;authBypassEnabled?:boolean}){
  return <div className={editor ? "min-w-0 space-y-4 rounded-2xl bg-[#071421] p-3 text-white sm:p-5" : "min-w-0 space-y-4 text-foreground"}>{children}</div>;
}
