import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { LearnerScreen, ls, MaterialRow, Panel } from '@/components/learner-ui';
import { Chip } from '@/components/studio-ui';
import { useLearner } from '@/lib/learner-context';

export function MaterialView({ subtitle }: { subtitle: string }) {
  const { data } = useLearner();
  const [classId, setClassId] = useState<string | 'all'>('all');
  const classes = data?.classes.filter((c) => data.materials.some((m) => m.classId === c.id)) ?? [];
  const items = data?.materials.filter((m) => classId === 'all' || m.classId === classId) ?? [];

  return (
    <LearnerScreen kicker="STUDY MATERIAL" title="From your teachers" subtitle={subtitle}>
      {data && (
        <>
          {classes.length > 1 && (
            <View style={styles.wrap}>
              <Chip label="All" selected={classId === 'all'} onPress={() => setClassId('all')} />
              {classes.map((c) => (
                <Chip key={c.id} label={c.subject} selected={classId === c.id} onPress={() => setClassId(c.id)} />
              ))}
            </View>
          )}
          {items.length === 0 ? (
            <Panel>
              <Text style={ls.muted}>Nothing shared yet. When your teachers share notes or worksheets, they show here.</Text>
            </Panel>
          ) : (
            <Panel>
              {items.map((m, i) => (
                <MaterialRow key={m.id} m={m} first={i === 0} />
              ))}
            </Panel>
          )}
        </>
      )}
    </LearnerScreen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
