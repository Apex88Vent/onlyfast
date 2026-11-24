import { createContext } from 'react';

export const NativeUpgradeContext = createContext<((tapTime?: number) => void) | null>(null);
