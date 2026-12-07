import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StatusBar,
  StyleSheet,
  Vibration,
  Animated,
  Easing,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'tasbih:count';
const DROPS = 4; // jumlah tetesan yang dipakai bergantian (ringan)
const SIZE = 230;
const RING = 'rgba(212,175,55,0.70)'; // emas lembut, terlihat tapi tidak silau
const FILL = 'rgba(212,175,55,0.12)';

// Satu tetesan air: dua cincin tipis yang melebar lalu hilang
const Drop = React.forwardRef((_, ref) => {
  const x = useRef(new Animated.Value(-1000)).current;
  const y = useRef(new Animated.Value(-1000)).current;
  const a = useRef(new Animated.Value(0)).current;
  const b = useRef(new Animated.Value(0)).current;

  useImperativeHandle(ref, () => ({
    play(px, py) {
      x.setValue(px - SIZE / 2);
      y.setValue(py - SIZE / 2);
      a.setValue(0);
      b.setValue(0);
      const cfg = { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true };
      Animated.timing(a, cfg).start();
      Animated.timing(b, { ...cfg, delay: 150 }).start();
    },
  }));

  const style = (p, peak) => ({
    opacity: p.interpolate({ inputRange: [0, 0.02, 1], outputRange: [0, peak, 0] }),
    transform: [
      { translateX: x },
      { translateY: y },
      { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }) },
    ],
  });

  return (
    <>
      <Animated.View style={[styles.ring, styles.ringFill, style(a, 1)]} />
      <Animated.View style={[styles.ring, style(b, 0.55)]} />
    </>
  );
});

export default function App() {
  const [count, setCount] = useState(0);
  const countRef = useRef(0);
  const timer = useRef(null);
  const drops = useRef([]);
  const next = useRef(0);

  // Simpan hanya setelah berhenti mengetuk 0,8 detik (hemat tenaga)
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

  const tap = useCallback(
    (e) => {
      const { locationX, locationY } = e.nativeEvent;
      const d = drops.current[next.current];
      if (d) d.play(locationX, locationY);
      next.current = (next.current + 1) % DROPS;

      countRef.current += 1;
      setCount(countRef.current);
      Vibration.vibrate(12);
      save();
    },
    [save]
  );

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

      <View style={styles.tapZone}>
        <Pressable style={StyleSheet.absoluteFill} onPressIn={tap} />
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {Array.from({ length: DROPS }).map((_, i) => (
            <Drop key={i} ref={(r) => (drops.current[i] = r)} />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tapZone: { flex: 4, backgroundColor: '#000', overflow: 'hidden' },
  ring: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 2,
    borderColor: RING,
  },
  ringFill: { backgroundColor: FILL },
  number: {
    color: '#9C7F2A',
    fontSize: 64,
    fontFamily: 'monospace',
    fontWeight: '200',
    letterSpacing: 4,
  },
});
