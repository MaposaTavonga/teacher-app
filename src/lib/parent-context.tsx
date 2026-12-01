// Parent side: which children are linked, and which one is being viewed.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { myChildren, type MyChildren } from './parent';

type Ctx = { kids: MyChildren | null; childId: string | null; setChildId: (id: string) => void; refreshKids: () => Promise<void>; error: string | null };
const ParentContext = createContext<Ctx>({ kids: null, childId: null, setChildId: () => {}, refreshKids: async () => {}, error: null });

export function ParentProvider({ children }: { children: ReactNode }) {
  const [kids, setKids] = useState<MyChildren | null>(null);
  const [childId, setChildId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshKids = useCallback(async () => {
    try {
      setError(null);
      const k = await myChildren();
      setKids(k);
      setChildId((cur) => (cur && k.children.some((c) => c.id === cur) ? cur : k.children[0]?.id ?? null));
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    refreshKids();
  }, [refreshKids]);

  return <ParentContext.Provider value={{ kids, childId, setChildId, refreshKids, error }}>{children}</ParentContext.Provider>;
}

export const useParent = () => useContext(ParentContext);
