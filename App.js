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
  BackHandler,
  PermissionsAndroid,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'tasbih:count';
const KEY_SENS = 'tasbih:sens';
const DROPS = 4;
const SIZE = 230;
const GOLD = '212,175,55';
const RING = `rgba(${GOLD},0.90)`;
const FILL = `rgba(${GOLD},0.40)`; // kecerahan tetesan: ubah angka ini (0.40 = 40%)

// Kepekaan ketukan suara: makin kecil minPeak/k, makin peka
const SENS = {
  rendah: { minPeak: 9000, k: 8 },
  sedang: { minPeak: 5000, k: 6 },
  tinggi: { minPeak: 2500, k: 4 },
};

// Satu tetesan air: dua cincin yang melebar lalu hilang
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
      <Animated.View style={[styles.ring, style(b, 0.8)]} />
    </>
  );
});

async function mintaIzinMic() {
  try {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    return r === PermissionsAndroid.RESULTS.GRANTED;
  } catch (e) {
    return false;
  }
}

export default function App() {
  const [mode, setMode] = useState(null); // null = popup pilihan, 'layar', 'suara'
  const [sens, setSens] = useState('sedang');
  const [msg, setMsg] = useState('');
  const [count, setCount] = useState(0);

  const countRef = useRef(0);
  const saveTimer = useRef(null);
  const drops = useRef([]);
  const nextDrop = useRef(0);
  const zone = useRef({ w: 300, h: 500 });
  const sensRef = useRef('sedang');
  const det = useRef({ floor: 300, prev: 0, last: 0 });

  // Simpan hanya setelah berhenti mengetuk 0,8 detik (hemat tenaga)
  const save = useCallback(() => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      AsyncStorage.setItem(KEY, String(countRef.current)).catch(() => {});
    }, 800);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const c = await AsyncStorage.getItem(KEY);
        const n = parseInt(c, 10) || 0;
        countRef.current = n;
        setCount(n);
        const sv = await AsyncStorage.getItem(KEY_SENS);
        if (sv && SENS[sv]) {
          setSens(sv);
          sensRef.current = sv;
        }
      } catch (e) {}
    })();
    return () => clearTimeout(saveTimer.current);
  }, []);

  // Tombol kembali: dari layar ketuk -> kembali ke popup pilihan
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mode !== null) {
        setMode(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [mode]);

  const playDrop = useCallback((px, py) => {
    const d = drops.current[nextDrop.current];
    if (d) d.play(px, py);
    nextDrop.current = (nextDrop.current + 1) % DROPS;
  }, []);

  const bump = useCallback(() => {
    countRef.current += 1;
    setCount(countRef.current);
    save();
  }, [save]);

  const reset = useCallback(() => {
    countRef.current = 0;
    setCount(0);
    if (mode === 'layar') Vibration.vibrate(60); // mode suara: tanpa getar agar mic tidak salah baca
    save();
  }, [mode, save]);

  // Ketuk layar
  const tapLayar = useCallback(
    (e) => {
      if (mode !== 'layar') return;
      const { locationX, locationY } = e.nativeEvent;
      playDrop(locationX, locationY);
      Vibration.vibrate(12);
      bump();
    },
    [mode, playDrop, bump]
  );

  // Ketuk suara: baca keras-lemahnya suara dari mikrofon, tidak merekam/menyimpan suara
  const onChunk = useCallback(
    (b64) => {
      const s = global.atob(b64);
      const n = s.length >> 1;
      if (!n) return;
      let peak = 0;
      let sum = 0;
      for (let i = 0; i < n; i++) {
        let v = (s.charCodeAt(2 * i + 1) << 8) | s.charCodeAt(2 * i);
        if (v >= 32768) v -= 65536;
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / n);
      const d = det.current;
      const { minPeak, k } = SENS[sensRef.current];
      const now = Date.now();
      const hit =
        peak > Math.max(minPeak, d.floor * k) && // cukup keras dan jauh di atas bising sekitar
        peak > rms * 2.8 && // bentuknya tajam seperti ketukan
        rms > d.prev * 1.6 && // naik mendadak
        now - d.last > 220; // jeda minimal antar ketukan
      if (hit) {
        d.last = now;
        playDrop(zone.current.w / 2, zone.current.h / 2);
        bump();
      } else {
        d.floor = Math.max(80, d.floor * 0.97 + rms * 0.03); // ikuti kebisingan sekitar pelan-pelan
      }
      d.prev = rms;
    },
    [playDrop, bump]
  );

  useEffect(() => {
    if (mode !== 'suara') return;
    det.current = { floor: 300, prev: 0, last: 0 };
    let sub;
    let AudioStream = null;
    try {
      AudioStream = require('react-native-live-audio-stream').default;
      AudioStream.init({ sampleRate: 16000, channels: 1, bitsPerSample: 16, audioSource: 1, bufferSize: 2048 });
      sub = AudioStream.on('data', onChunk);
      AudioStream.start();
    } catch (e) {
      setMsg('Mikrofon gagal dibuka');
      setMode(null);
    }
    return () => {
      try {
        if (AudioStream) AudioStream.stop();
      } catch (e) {}
      if (sub) sub.remove();
    };
  }, [mode, onChunk]);

  const pilihSens = (s) => {
    setSens(s);
    sensRef.current = s;
    AsyncStorage.setItem(KEY_SENS, s).catch(() => {});
  };

  const pilihMode = async (m) => {
    setMsg('');
    if (m === 'suara') {
      const ok = await mintaIzinMic();
      if (!ok) {
        setMsg('Izin mikrofon diperlukan untuk Ketuk Suara');
        return;
      }
    }
    setMode(m);
  };

  // ---------- Popup pilihan ----------
  if (mode === null) {
    return (
      <View style={styles.root}>
        <StatusBar hidden />
        <View style={styles.popupWrap}>
          <View style={styles.card}>
            <Text style={styles.title}>Pilih cara mengetuk</Text>

            <Pressable style={styles.opt} onPress={() => pilihMode('layar')}>
              <Text style={styles.optTitle}>Ketuk Layar</Text>
              <Text style={styles.optSub}>Sentuh area gelap untuk menghitung</Text>
            </Pressable>

            <Pressable style={styles.opt} onPress={() => pilihMode('suara')}>
              <Text style={styles.optTitle}>Ketuk Suara</Text>
              <Text style={styles.optSub}>Ketuk lantai atau meja, dibaca mikrofon</Text>
            </Pressable>

            <Text style={styles.sensLabel}>Kepekaan suara</Text>
            <View style={styles.chips}>
              {['rendah', 'sedang', 'tinggi'].map((s) => (
                <Pressable
                  key={s}
                  style={[styles.chip, sens === s && styles.chipOn]}
                  onPress={() => pilihSens(s)}
                >
                  <Text style={[styles.chipText, sens === s && styles.chipTextOn]}>{s}</Text>
                </Pressable>
              ))}
            </View>

            {!!msg && <Text style={styles.msg}>{msg}</Text>}
          </View>
        </View>
      </View>
    );
  }

  // ---------- Layar ketuk hitam ----------
  return (
    <View style={styles.root}>
      <StatusBar hidden />

      <Pressable style={styles.top} onLongPress={reset} delayLongPress={1500}>
        <Text style={styles.number}>{count}</Text>
      </Pressable>

      <View
        style={styles.tapZone}
        onLayout={(e) => {
          zone.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
        }}
      >
        <Pressable style={StyleSheet.absoluteFill} onPressIn={tapLayar} />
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

  popupWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#0A0A0A',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: `rgba(${GOLD},0.35)`,
    padding: 20,
  },
  title: { color: '#B8962E', fontSize: 18, textAlign: 'center', marginBottom: 16 },
  opt: {
    borderWidth: 1,
    borderColor: `rgba(${GOLD},0.45)`,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  optTitle: { color: '#D4AF37', fontSize: 17 },
  optSub: { color: '#7A6525', fontSize: 13, marginTop: 4 },
  sensLabel: { color: '#7A6525', fontSize: 13, marginTop: 6, marginBottom: 8 },
  chips: { flexDirection: 'row' },
  chip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    marginRight: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: `rgba(${GOLD},0.25)`,
  },
  chipOn: { borderColor: `rgba(${GOLD},0.9)`, backgroundColor: `rgba(${GOLD},0.12)` },
  chipText: { color: '#7A6525', fontSize: 13 },
  chipTextOn: { color: '#D4AF37' },
  msg: { color: '#C0553A', fontSize: 13, marginTop: 12, textAlign: 'center' },
});
