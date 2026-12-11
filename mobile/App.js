// تحميل فيديو — standalone Android app. yt-dlp runs inside the app (see modules/video-engine);
// finished files are saved straight into the gallery (Movies/تحميل فيديو).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  SafeAreaView, ScrollView, View, Text, TextInput, TouchableOpacity, Image, StyleSheet,
  ActivityIndicator, Alert, StatusBar, KeyboardAvoidingView, Platform, Linking,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Engine from './modules/video-engine';
import appJson from './app.json';

const REPO = 'MohamemdJazar/video-downloader';
const CURRENT = appJson.expo.version;
const isNewer = (a, b) => { const p = (v) => String(v).split(/[.-]/).map((x) => parseInt(x, 10) || 0); const x = p(a), y = p(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };

const C = { bg: '#0F0B1E', card: '#1A1433', card2: '#241B45', tx: '#FFFFFF', mut: '#B7A9DD', a1: '#7C3AED', a2: '#F43F5E', ok: '#34D399' };
const QUALITIES = [['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['audio', 'صوت MP3']];
const KEY = 'jobs.v1';

export default function App() {
  const [tab, setTab] = useState('home');
  const [url, setUrl] = useState('');
  const [info, setInfo] = useState(null);
  const [quality, setQuality] = useState('720');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [jobs, setJobs] = useState([]);
  const [engine, setEngine] = useState('');
  const [updating, setUpdating] = useState(false);
  const [upd, setUpd] = useState(null);
  const loaded = useRef(false);

  // is there a newer GitHub release than this install?
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
        if (!r.ok) return;
        const j = await r.json(); const v = String(j.tag_name || '').replace(/^v/i, '');
        if (!isNewer(v, CURRENT)) return;
        const apk = (j.assets || []).find((a) => /\.apk$/i.test(a.name));
        setUpd({ v, url: apk ? apk.browser_download_url : j.html_url });
      } catch {}
    })();
  }, []);


  // load saved list (a download that was running when the app died is marked as stopped)
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) => {
      const list = raw ? JSON.parse(raw) : [];
      setJobs(list.map((j) => (j.status === 'running' ? { ...j, status: 'error', error: 'توقّف التنزيل لأن التطبيق أُغلق' } : j)));
      loaded.current = true;
    });
    Engine.init().then(setEngine).catch((e) => setMsg('تعذّر تشغيل المحرّك: ' + e.message));
    const sub = Engine.onProgress(({ id, percent, eta }) =>
      setJobs((js) => js.map((j) => (j.id === id ? { ...j, percent: percent >= 0 ? percent : j.percent, eta } : j))));
    return () => sub.remove();
  }, []);
  useEffect(() => { if (loaded.current) AsyncStorage.setItem(KEY, JSON.stringify(jobs)); }, [jobs]);

  const patch = useCallback((id, p) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j))), []);

  async function analyzeAndShow() {
    const link = url.trim();
    if (!link) { setMsg('الصق رابط الفيديو أولًا'); return; }
    setBusy(true); setMsg(''); setInfo(null);
    try { setInfo(await Engine.getInfo(link)); } catch (e) { setMsg(e.message || 'تعذّر قراءة الرابط'); }
    setBusy(false);
  }

  function startDownload() {
    const id = String(Date.now());
    const link = url.trim();
    const job = { id, url: link, title: info.title, quality, status: 'running', percent: 0, eta: -1, created: Date.now() };
    setJobs((js) => [job, ...js]);
    setInfo(null); setUrl(''); setTab('downloads');
    Engine.download(id, link, quality)
      .then((saved) => patch(id, { status: 'done', percent: 100, uri: saved.uri, mime: saved.mime, name: saved.name }))
      .catch((e) => setJobs((js) => js.map((j) => (j.id === id && j.status !== 'cancelled' ? { ...j, status: 'error', error: e.message } : j))));
  }

  function cancel(j) { patch(j.id, { status: 'cancelled', error: 'أُلغي التنزيل' }); Engine.cancel(j.id); }
  function remove(j, withFile) {
    const go = () => { if (withFile && j.uri) Engine.deleteFile(j.uri); setJobs((js) => js.filter((x) => x.id !== j.id)); };
    if (!withFile) return go();
    Alert.alert('حذف الملف', 'سيُحذف الفيديو من الاستوديو أيضًا. متابعة؟', [{ text: 'إلغاء' }, { text: 'حذف', style: 'destructive', onPress: go }]);
  }

  async function update() {
    setUpdating(true);
    try {
      const [status, ver] = (await Engine.updateEngine()).split('|');
      setEngine(ver);
      Alert.alert('تحديث المحرّك', status === 'DONE' ? 'تم التحديث إلى أحدث إصدار.' : 'المحرّك محدّث بالفعل.');
    } catch (e) { Alert.alert('تعذّر التحديث', e.message); }
    setUpdating(false);
  }

  const eta = (s) => (s > 0 ? ` · متبقي ${s >= 60 ? Math.round(s / 60) + ' د' : s + ' ث'}` : '');

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <View style={s.head}>
        <View style={s.logo}><Text style={{ color: '#fff', fontSize: 20 }}>⬇</Text></View>
        <Text style={s.title}>تحميل فيديو</Text>
      </View>

      {upd && (
        <TouchableOpacity onPress={() => Linking.openURL(upd.url)} style={{ marginHorizontal: 20, marginTop: 8, padding: 14, borderRadius: 14, backgroundColor: C.a1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: '#fff', fontWeight: '700' }}>إصدار جديد متوفر: {upd.v}</Text>
          <Text style={{ color: '#fff', fontWeight: '700', textDecorationLine: 'underline' }}>تحميل التحديث</Text>
        </TouchableOpacity>
      )}

      {tab === 'home' && (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
            <Text style={s.mut}>الصق رابط الفيديو من أي منصة</Text>
            <View style={s.inputBox}>
              <TextInput style={s.input} value={url} onChangeText={setUrl} placeholder="https://…" placeholderTextColor="#7E73A8"
                autoCapitalize="none" autoCorrect={false} keyboardType="url" />
              <TouchableOpacity style={s.pasteBtn} onPress={async () => setUrl((await Clipboard.getStringAsync()).trim())}>
                <Text style={s.tx}>لصق</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={[s.btn, busy && { opacity: 0.6 }]} disabled={busy} onPress={analyzeAndShow}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTx}>تحميل</Text>}
            </TouchableOpacity>
            {!!msg && <Text style={s.err}>{msg}</Text>}

            {info && (
              <View style={s.card}>
                {!!info.thumbnail && <Image source={{ uri: info.thumbnail }} style={s.thumb} />}
                <Text style={s.cardTitle}>{info.title}</Text>
                <Text style={s.mut}>{[info.uploader, info.site].filter(Boolean).join(' · ')}</Text>
                <Text style={[s.tx, { fontWeight: '700', textAlign: 'right', marginTop: 4 }]}>اختر الجودة</Text>
                <View style={s.qs}>
                  {QUALITIES.map(([k, l]) => (
                    <TouchableOpacity key={k} onPress={() => setQuality(k)} style={[s.q, quality === k && s.qOn]}>
                      <Text style={s.tx}>{l}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity style={s.btn} onPress={startDownload}><Text style={s.btnTx}>بدء التنزيل</Text></TouchableOpacity>
              </View>
            )}
            <Text style={[s.mut, { marginTop: 22, fontSize: 12 }]}>
              يُحفظ الفيديو في الاستوديو داخل مجلد «تحميل فيديو». حمّل فقط المحتوى الذي تملك حقوقه أو المسموح بتحميله.
            </Text>
            <View style={{ height: 130 }} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {tab === 'downloads' && (
        <ScrollView contentContainerStyle={s.pad}>
          {jobs.length === 0 && <Text style={s.mut}>لا توجد تنزيلات بعد.</Text>}
          {jobs.map((j) => (
            <View key={j.id} style={s.card}>
              <Text style={s.cardTitle} numberOfLines={2}>{j.title}</Text>
              {j.status === 'running' && (
                <>
                  <View style={s.bar}><View style={[s.fill, { width: `${Math.max(2, j.percent)}%` }]} /></View>
                  <Text style={s.mut}>{Math.round(j.percent)}%{eta(j.eta)}</Text>
                  <TouchableOpacity style={s.ghost} onPress={() => cancel(j)}><Text style={s.tx}>إلغاء</Text></TouchableOpacity>
                </>
              )}
              {j.status === 'done' && (
                <>
                  <Text style={{ color: C.ok, textAlign: 'right', fontWeight: '700' }}>✓ تم الحفظ في الاستوديو</Text>
                  <View style={s.row}>
                    <TouchableOpacity style={[s.btn, s.half]} onPress={() => Engine.openFile(j.uri, j.mime) || Alert.alert('تعذّر الفتح', 'افتحه من تطبيق المعرض.')}><Text style={s.btnTx}>فتح</Text></TouchableOpacity>
                    <TouchableOpacity style={[s.ghost, s.half]} onPress={() => remove(j, true)}><Text style={s.tx}>حذف</Text></TouchableOpacity>
                  </View>
                </>
              )}
              {(j.status === 'error' || j.status === 'cancelled') && (
                <>
                  <Text style={s.err}>{j.error}</Text>
                  <TouchableOpacity style={s.ghost} onPress={() => remove(j, false)}><Text style={s.tx}>إزالة من القائمة</Text></TouchableOpacity>
                </>
              )}
            </View>
          ))}
          <View style={{ height: 130 }} />
        </ScrollView>
      )}

      {tab === 'settings' && (
        <ScrollView contentContainerStyle={s.pad}>
          <View style={s.card}>
            <Text style={s.cardTitle}>محرّك التحميل</Text>
            <Text style={s.mut}>yt-dlp {engine || '—'}</Text>
            <Text style={s.mut}>إن توقّف التحميل من موقع معيّن فحدّث المحرّك. تحتاج اتصالًا بالإنترنت.</Text>
            <TouchableOpacity style={[s.btn, updating && { opacity: 0.6 }]} disabled={updating} onPress={update}>
              {updating ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTx}>تحديث المحرّك</Text>}
            </TouchableOpacity>
          </View>
          <View style={s.card}>
            <Text style={s.cardTitle}>مكان الحفظ</Text>
            <Text style={s.mut}>الاستوديو ← الأفلام ← «تحميل فيديو» (والصوت في الموسيقى).</Text>
            <Text style={s.mut}>أبقِ التطبيق مفتوحًا أثناء التنزيل.</Text>
          </View>
          <View style={{ height: 130 }} />
        </ScrollView>
      )}

      <View style={s.nav}>
        {[['settings', 'الإعدادات'], ['downloads', 'التنزيلات'], ['home', 'الرئيسية']].map(([k, l]) => (
          <TouchableOpacity key={k} onPress={() => setTab(k)} style={s.navItem}>
            <Text style={{ color: tab === k ? C.a2 : '#8B7FB5', fontWeight: tab === k ? '700' : '400', fontSize: 16 }}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  pad: { padding: 20, gap: 12 },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 6 },
  logo: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.a1, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.tx, fontSize: 26, fontWeight: '800' },
  tx: { color: C.tx, fontSize: 16 },
  mut: { color: C.mut, textAlign: 'right', fontSize: 14 },
  err: { color: '#FF8A9B', textAlign: 'right' },
  inputBox: { flexDirection: 'row', backgroundColor: C.card2, borderRadius: 18, borderWidth: 2, borderColor: C.a1, alignItems: 'center', padding: 6 },
  input: { flex: 1, color: C.tx, fontSize: 16, paddingHorizontal: 12, paddingVertical: 10, textAlign: 'left' },
  pasteBtn: { backgroundColor: '#3A2D6B', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  btn: { backgroundColor: C.a1, borderRadius: 18, paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  btnTx: { color: '#fff', fontSize: 18, fontWeight: '700' },
  ghost: { backgroundColor: '#3A2D6B', borderRadius: 18, paddingVertical: 14, alignItems: 'center' },
  row: { flexDirection: 'row-reverse', gap: 10 }, half: { flex: 1 },
  card: { backgroundColor: C.card, borderRadius: 20, padding: 14, gap: 10 },
  cardTitle: { color: C.tx, fontSize: 17, fontWeight: '700', textAlign: 'right' },
  thumb: { width: '100%', height: 190, borderRadius: 14, backgroundColor: C.card2 },
  qs: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  q: { backgroundColor: C.card2, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 16, borderWidth: 2, borderColor: 'transparent' },
  qOn: { borderColor: C.a2 },
  bar: { height: 10, borderRadius: 5, backgroundColor: '#3A2D6B', overflow: 'hidden' },
  fill: { height: 10, backgroundColor: C.a2, borderRadius: 5 },
  nav: { flexDirection: 'row', backgroundColor: C.card2, marginHorizontal: 14, marginBottom: 14, borderRadius: 30, paddingVertical: 16, position: 'absolute', bottom: 0, left: 0, right: 0 },
  navItem: { flex: 1, alignItems: 'center' },
});
