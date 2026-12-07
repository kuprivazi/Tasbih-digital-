import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StatusBar,
  StyleSheet,
  Vibration,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import KeepAwake from 'react-native-keep-awake';

const STORAGE_KEY = 'tasbih:count';

export default function App() {
  const [count, setCount] = useState(0);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v) setCount(parseInt(v, 10) || 0);
      })
      .catch(() => {})
      .finally(() => {
        loaded.current = true;
      });
  }, []);

  useEffect(() => {
    if (loaded.current) {
      AsyncStorage.setItem(STORAGE_KEY, String(count)).catch(() => {});
    }
  }, [count]);

  // onPressIn: terhitung saat jari menyentuh, jadi ketukan cepat tidak terlewat
  const tap = () => {
    setCount((c) => c + 1);
    Vibration.vibrate(12);
  };

  const reset = () => {
    Vibration.vibrate(60);
    setCount(0);
  };

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <KeepAwake />

      {/* 1/5 atas: counter, angka saja */}
      <Pressable style={styles.top} onLongPress={reset} delayLongPress={1500}>
        <Text style={styles.number}>{count}</Text>
      </Pressable>

      {/* 4/5 bawah: area ketuk */}
      <Pressable style={styles.tapZone} onPressIn={tap} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tapZone: { flex: 4, backgroundColor: '#000' },
  number: {
    color: '#9C7F2A', // emas redup
    fontSize: 64,
    fontFamily: 'monospace',
    fontWeight: '200',
    letterSpacing: 4,
  },
});
