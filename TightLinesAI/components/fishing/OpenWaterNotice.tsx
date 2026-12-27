import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { shouldShowOpenWaterNotice, type OpenWaterNoticeProps } from '../../lib/openWaterNotice';
import { paper, paperFonts } from '../../lib/theme';

export function OpenWaterNotice(props: OpenWaterNoticeProps) {
  if (!shouldShowOpenWaterNotice(props)) return null;

  return (
    <View style={styles.row}>
      <Ionicons accessible={false} name="information-circle-outline" size={15} color={paper.ink} />
      <Text style={styles.caption}>Open water only · Does not account for ice fishing.</Text>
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
    opacity: 0.76,
  },
  caption: {
    flexShrink: 1,
    color: paper.ink,
    fontFamily: paperFonts.body,
    fontSize: 12,
    lineHeight: 17,
  },
});
