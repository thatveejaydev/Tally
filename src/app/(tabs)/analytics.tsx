import { StyleSheet, View } from 'react-native';
import { EmptyState } from '../../components/ui/EmptyState';
import { Screen, ScreenTitle } from '../../components/ui/Screen';

/**
 * Placeholder. The data layer is ready for charts:
 * see `src/lib/selectors.ts` → summarize(), totalsByCategory(), totalsByMonth().
 */
export default function AnalyticsScreen() {
  return (
    <Screen>
      <ScreenTitle title="Analytics" />
      <View style={styles.center}>
        <EmptyState
          icon="pie-chart"
          title="Analytics coming soon"
          message="Spending by category, monthly trends and insights will live here."
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ center: { flex: 1, justifyContent: 'center', paddingBottom: 80 } });
