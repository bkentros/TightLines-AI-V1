import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { shouldShowOpenWaterNotice, type OpenWaterNoticeProps } from '../../lib/openWaterNotice';
import { paper, paperFonts } from '../../lib/theme';

export function OpenWaterNotice(props: OpenWaterNoticeProps) {
  if (!shouldShowOpenWaterNotice(props)) return null;

  return (
    <View style={styles.row}>
      <Ionicons accessible={false} name="information-circle" size={17} color={paper.dashboardBlue} />
      <Text style={styles.caption}>
        <Text style={styles.label}>Open water only</Text>
        {' · Does not account for ice fishing.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    marginTop: -5,
  },
  caption: {
    flexShrink: 1,
    color: paper.ink,
    fontFamily: paperFonts.body,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  label: {
    fontFamily: paperFonts.bodyBold,
  },
});
