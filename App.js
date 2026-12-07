import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StatusBar, StyleSheet, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'tasbih:count';

export default function App() {
  const [count, setCount] = useState(0);
  const countRef = useRef(0);
  const timer = useRef(null);

  // Simpan ke penyimpanan hanya setelah berhenti mengetuk 0,8 detik (hemat tenaga)
  const save = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      AsyncStorage.setItem(KEY, String(countRef.current)).catch(() => {});
    }, 800);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        const n = parseInt(v, 10) || 0;
        countRef.current = n;
        setCount(n);
      })
      .catch(() => {});
    return () => clearTimeout(timer.current);
  }, []);

  const tap = useCallback(() => {
    countRef.current += 1;
    setCount(countRef.current);
    Vibration.vibrate(12);
    save();
  }, [save]);

  const reset = useCallback(() => {
    countRef.current = 0;
    setCount(0);
    Vibration.vibrate(60);
    save();
  }, [save]);

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <Pressable style={styles.top} onLongPress={reset} delayLongPress={1500}>
        <Text style={styles.number}>{count}</Text>
      </Pressable>
      <Pressable style={styles.tapZone} onPressIn={tap} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tapZone: { flex: 4, backgroundColor: '#000' },
  number: {
    color: '#9C7F2A',
    fontSize: 64,
    fontFamily: 'monospace',
    fontWeight: '200',
    letterSpacing: 4,
  },
});
