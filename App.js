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
  ScrollView,
  TextInput,
  Switch,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'tasbih:count';
const KEY_SENS = 'tasbih:sens';
const KEY_TARGET = 'tasbih:target';
const KEY_VTAP = 'tasbih:vtap';
const KEY_VTARGET = 'tasbih:vtarget';

const MAX_TARGET = 10000;
const TARGET_PATTERN = [0, 400, 150, 400]; // getar saat target tercapai
const TARGET_MUTE_MS = 1700; // mode suara: abaikan mic sebentar agar getaran tidak terhitung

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
  const [targetText, setTargetText] = useState('');
  const [vTap, setVTap] = useState(true);
  const [vTarget, setVTarget] = useState(true);
  const [showSet, setShowSet] = useState(false);

  const countRef = useRef(0);
  const saveTimer = useRef(null);
  const drops = useRef([]);
  const nextDrop = useRef(0);
  const zone = useRef({ w: 300, h: 500 });
  const sensRef = useRef('sedang');
  const targetRef = useRef(0); // 0 = bebas, tanpa target
  const vTapRef = useRef(true);
  const vTargetRef = useRef(true);
  const muteUntil = useRef(0);
  const det = useRef({ floor: 300, prev: 0, last: 0 });

  // Simpan hitungan hanya setelah berhenti mengetuk 0,8 detik (hemat tenaga)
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

        const tg = parseInt(await AsyncStorage.getItem(KEY_TARGET), 10);
        if (tg >= 1 && tg <= MAX_TARGET) {
          targetRef.current = tg;
          setTargetText(String(tg));
        }

        if ((await AsyncStorage.getItem(KEY_VTAP)) === '0') {
          vTapRef.current = false;
          setVTap(false);
        }
        if ((await AsyncStorage.getItem(KEY_VTARGET)) === '0') {
          vTargetRef.current = false;
          setVTarget(false);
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
    // Target tercapai -> HP bergetar (hanya jika target diisi dan getar target aktif)
    const tg = targetRef.current;
    if (tg && countRef.current === tg && vTargetRef.current) {
      muteUntil.current = Date.now() + TARGET_MUTE_MS;
      Vibration.vibrate(TARGET_PATTERN);
    }
  }, [save]);

  const reset = useCallback(() => {
    countRef.current = 0;
    setCount(0);
    // mode suara: tanpa getar agar mic tidak salah baca
    if (mode === 'layar' && vTapRef.current) Vibration.vibrate(60);
    save();
  }, [mode, save]);

  // Ketuk layar
  const tapLayar = useCallback(
    (e) => {
      if (mode !== 'layar') return;
      const { locationX, locationY } = e.nativeEvent;
      playDrop(locationX, locationY);
      if (vTapRef.current) Vibration.vibrate(12);
      bump();
    },
    [mode, playDrop, bump]
  );

  // Ketuk suara: baca keras-lemahnya suara dari mikrofon, tidak merekam/menyimpan suara
  const onChunk = useCallback(
    (b64) => {
      if (Date.now() < muteUntil.current) return; // sedang bergetar karena target tercapai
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

  // Target: hanya angka 1 sampai 10000; kosong = bebas
  const ubahTarget = (t) => {
    let d = t.replace(/[^0-9]/g, '').replace(/^0+/, '');
    if (d.length > 5) d = d.slice(0, 5);
    if (d && parseInt(d, 10) > MAX_TARGET) d = String(MAX_TARGET);
    setTargetText(d);
    const n = d ? parseInt(d, 10) : 0;
    targetRef.current = n;
    AsyncStorage.setItem(KEY_TARGET, String(n)).catch(() => {});
  };

  const ubahVTap = (v) => {
    setVTap(v);
    vTapRef.current = v;
    AsyncStorage.setItem(KEY_VTAP, v ? '1' : '0').catch(() => {});
  };

  const ubahVTarget = (v) => {
    setVTarget(v);
    vTargetRef.current = v;
    AsyncStorage.setItem(KEY_VTARGET, v ? '1' : '0').catch(() => {});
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
    setShowSet(false);
    setMode(m);
  };

  // ---------- Popup pilihan ----------
  if (mode === null) {
    const trackColor = { false: '#1c1707', true: '#6f5a1d' };
    return (
      <View style={styles.root}>
        <StatusBar hidden />
        <ScrollView contentContainerStyle={styles.popupScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.headRow}>
            <Pressable style={styles.setBtn} onPress={() => setShowSet((v) => !v)}>
              <Text style={styles.setBtnText}>Pengaturan</Text>
            </Pressable>
          </View>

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

          <View style={[styles.card, styles.cardGap]}>
            <Text style={styles.title}>Target hitungan (opsional)</Text>
            <TextInput
              style={styles.input}
              value={targetText}
              onChangeText={ubahTarget}
              keyboardType="number-pad"
              maxLength={5}
              placeholder="Bebas, tanpa target"
              placeholderTextColor="#5C4D1E"
              selectionColor="#D4AF37"
            />
            <Text style={styles.hint}>
              Isi 1 sampai 10000. HP bergetar saat target tercapai. Kosongkan jika ingin bebas.
            </Text>
          </View>

          {showSet && (
            <View style={[styles.card, styles.cardGap]}>
              <Text style={styles.title}>Pengaturan getar</Text>

              <View style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.optTitle}>Getar tiap ketukan</Text>
                  <Text style={styles.optSub}>Hanya untuk Ketuk Layar</Text>
                </View>
                <Switch
                  value={vTap}
                  onValueChange={ubahVTap}
                  trackColor={trackColor}
                  thumbColor={vTap ? '#D4AF37' : '#5C4D1E'}
                />
              </View>

              <View style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.optTitle}>Getar saat target tercapai</Text>
                  <Text style={styles.optSub}>Berlaku di kedua cara mengetuk</Text>
                </View>
                <Switch
                  value={vTarget}
                  onValueChange={ubahVTarget}
                  trackColor={trackColor}
                  thumbColor={vTarget ? '#D4AF37' : '#5C4D1E'}
                />
              </View>
            </View>
          )}
        </ScrollView>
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

  popupScroll: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 24, paddingBottom: 48 },
  headRow: { width: '100%', maxWidth: 380, alignItems: 'flex-end', marginBottom: 10 },
  setBtn: {
    borderWidth: 1,
    borderColor: `rgba(${GOLD},0.35)`,
    borderRadius: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  setBtnText: { color: '#9C7F2A', fontSize: 12 },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#0A0A0A',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: `rgba(${GOLD},0.35)`,
    padding: 20,
  },
  cardGap: { marginTop: 14 },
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

  input: {
    borderWidth: 1,
    borderColor: `rgba(${GOLD},0.45)`,
    borderRadius: 14,
    color: '#D4AF37',
    fontSize: 20,
    textAlign: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  hint: { color: '#7A6525', fontSize: 12, marginTop: 10, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  rowText: { flex: 1, paddingRight: 12 },
});
