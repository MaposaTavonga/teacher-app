import { MarksView } from '@/components/marks-view';
import { useParent } from '@/lib/parent-context';

export default function ChildMarks() {
  const { kids, childId } = useParent();
  const first = kids?.children.find((c) => c.id === childId)?.firstName ?? 'Your child';
  return (
    <MarksView
      kicker="MARKS"
      title={`${first}'s marks`}
      subtitle="Marks show once the teacher releases them."
      emptyText="No marks released yet."
    />
  );
}
