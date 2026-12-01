// Loads the learner's dashboard once and shares it between the learner tabs.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { useAuth } from './auth';
import { loadDashboard, type Dashboard } from './learner';

type Ctx = { data: Dashboard | null; error: string | null; refresh: () => Promise<void> };
const LearnerContext = createContext<Ctx>({ data: null, error: null, refresh: async () => {} });

/** learnerId: a parent's child. Without it, the signed-in learner. */
export function LearnerProvider({ children, learnerId }: { children: ReactNode; learnerId?: string }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { session, family } = useAuth();
  const hasLearner = !!learnerId || !!family?.learner;
  const fullName: string = session?.user.user_metadata?.full_name ?? '';

  const refresh = useCallback(async () => {
    try {
      setError(null);
      if (!hasLearner) {
        // Not in a class yet ("Skip for now"): an empty dashboard with the join box.
        const first = fullName.split(' ')[0] || 'there';
        setData({
          learner: { id: '', firstName: first, name: fullName || 'Me' },
          classes: [],
          upcoming: [],
          results: [],
          topics: [],
          missed: [],
          partners: [],
          materials: [],
          parentCode: null,
          parentJoined: false,
        });
        return;
      }
      setData(await loadDashboard(learnerId));
    } catch (e: any) {
      setError(e.message);
    }
  }, [hasLearner, fullName, learnerId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return <LearnerContext.Provider value={{ data, error, refresh }}>{children}</LearnerContext.Provider>;
}

export const useLearner = () => useContext(LearnerContext);
