// Sahhab mobile: talks to a Sahhab server (the desktop app with LAN=1, or one you host),
// then downloads the finished file to the phone and opens the share sheet to save it.
import React, { useEffect, useRef, useState } from 'react';
import { SafeAreaView, ScrollView, KeyboardAvoidingView, Platform, View, Text, TextInput, TouchableOpacity, FlatList, Image, StyleSheet, I18nManager, Linking, Alert, StatusBar } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';

I18nManager.allowRTL(true);
const C = { bg: '#0B1020', card: '#171E42', card2: '#1B2347', tx: '#fff', mut: '#A9B4D6', a1: '#7C5CFF', a2: '#22D3EE' };
const QUALS = [['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['audio', 'صوت MP3']];

export default function App() {
  const [tab, setTab] = useState('home');
  const [server, setServer] = useState('http://192.168.1.10:4580');
  const [token, setToken] = useState('');
  const [url, setUrl] = useState('');
  const [info, setInfo] = useState(null);
  const [quality, setQuality] = useState('720');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [jobs, setJobs] = useState([]);
  const saved = useRef(new Set());

  useEffect(() => { AsyncStorage.multiGet(['server', 'token']).then(([[, s], [, t]]) => { if (s) setServer(s); if (t) setToken(t); }); }, []);
  function applyPairing(link) {
    const m = /^sahhab:\/\/pair\?(.*)$/.exec((link || '').trim());
    if (!m) return false;
    const q = {}; m[1].split('&').forEach((kv) => { const i = kv.indexOf('='); if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
    if (!q.u || !q.t) return false;
    setServer(q.u); setToken(q.t); AsyncStorage.multiSet([['server', q.u], ['token', q.t]]);
    Alert.alert('تم الربط', 'تم حفظ عنوان الخادم والرمز. يمكنك الآن لصق رابط فيديو وتحليله.'); setTab('home');
    return true;
  }
  useEffect(() => {
    Linking.getInitialURL().then((u) => u && applyPairing(u));
    const sub = Linking.addEventListener('url', ({ url }) => applyPairing(url));
    return () => sub.remove();
  }, []);
  const api = (p, o = {}) => fetch(server.replace(/\/$/, '') + p, { ...o, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'خطأ'); return j; });

  useEffect(() => {
    const t = setInterval(() => api('/api/jobs').then(setJobs).catch(() => {}), 1500);
    return () => clearInterval(t);
  }, [server, token]);

  async function analyze() {
    if (!url.trim()) return;
    setBusy(true); setMsg(''); setInfo(null);
    try { setInfo(await api(`/api/info?url=${encodeURIComponent(url.trim())}`)); } catch (e) { setMsg(e.message); }
    setBusy(false);
  }
  async function startDownload() {
    try { await api('/api/download', { method: 'POST', body: JSON.stringify({ url: url.trim(), quality, title: info?.title }) }); setInfo(null); setUrl(''); setTab('downloads'); } catch (e) { setMsg(e.message); }
  }
  async function saveToPhone(j) {
    try {
      const dest = FileSystem.documentDirectory + j.filename;
      await FileSystem.downloadAsync(`${server.replace(/\/$/, '')}/api/jobs/${j.id}/file${token ? '?token=' + token : ''}`, dest);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(dest);
    } catch (e) { Alert.alert('تعذر الحفظ', e.message); }
  }
  async function saveSettings() { await AsyncStorage.multiSet([['server', server], ['token', token]]); Alert.alert('تم الحفظ'); }

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="light-content" />
      <View style={s.head}><View style={s.logo}><Text style={{ fontSize: 22 }}>⬇</Text></View><Text style={s.title}>سحّاب</Text></View>

      {tab === 'home' && (
        <View style={s.pad}>
          <Text style={s.mut}>الصق رابط الفيديو من أي منصة</Text>
          <View style={s.inputBox}>
            <TextInput style={s.input} value={url} onChangeText={setUrl} placeholder="https://…" placeholderTextColor="#7E89B3" autoCapitalize="none" autoCorrect={false} />
            <TouchableOpacity style={s.paste} onPress={async () => setUrl(await Clipboard.getStringAsync())}><Text style={s.tx}>لصق</Text></TouchableOpacity>
          </View>
          <TouchableOpacity style={[s.btn, busy && { opacity: 0.5 }]} disabled={busy} onPress={analyze}><Text style={s.btnTx}>{busy ? 'جاري التحليل…' : 'تحليل الرابط'}</Text></TouchableOpacity>
          {!!msg && <Text style={s.err}>{msg}</Text>}
          {info && (
            <View style={s.card}>
              {info.thumbnail && <Image source={{ uri: info.thumbnail }} style={s.thumb} />}
              <Text style={s.cardTitle}>{info.title}</Text>
              <Text style={s.mut}>{info.uploader}</Text>
              <View style={s.qs}>{QUALS.map(([k, l]) => (
                <TouchableOpacity key={k} onPress={() => setQuality(k)} style={[s.q, quality === k && s.qOn]}><Text style={s.tx}>{l}</Text></TouchableOpacity>))}
              </View>
              <TouchableOpacity style={s.btn} onPress={startDownload}><Text style={s.btnTx}>بدء التنزيل</Text></TouchableOpacity>
            </View>
          )}
          <Text style={[s.mut, { marginTop: 24, fontSize: 12 }]}>حمّل فقط المحتوى الذي تملك حقوقه أو المسموح بتحميله.</Text>
        </View>
      )}

      {tab === 'downloads' && (
        <FlatList contentContainerStyle={[s.pad, { paddingBottom: 140 }]} data={jobs} keyExtractor={(j) => j.id}
          ListEmptyComponent={<Text style={s.mut}>لا توجد تنزيلات بعد.</Text>}
          renderItem={({ item: j }) => (
            <View style={s.card}>
              <Text style={s.cardTitle} numberOfLines={2}>{j.title}</Text>
              {j.status === 'running' && (<><View style={s.bar}><View style={[s.fill, { width: `${j.percent}%` }]} /></View><Text style={s.mut}>{Math.round(j.percent)}% · {j.speed} · {j.eta}</Text></>)}
              {j.status === 'done' && <TouchableOpacity style={s.btn} onPress={() => saveToPhone(j)}><Text style={s.btnTx}>✓ حفظ على الهاتف</Text></TouchableOpacity>}
              {j.status === 'error' && <Text style={s.err}>{j.error}</Text>}
            </View>)} />
      )}

      {tab === 'settings' && (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[s.pad, { paddingBottom: 160 }]} keyboardShouldPersistTaps="handled">
            <Text style={s.mut}>عنوان الخادم (مثال: http://192.168.1.3:4580)</Text>
            <TextInput style={s.field} value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.1.3:4580" placeholderTextColor="#7E89B3" />
            <Text style={s.mut}>الرمز (Token)</Text>
            <TextInput style={s.field} value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false} placeholder="الصق الرمز هنا" placeholderTextColor="#7E89B3" />
            <TouchableOpacity style={s.paste} onPress={async () => { if (!applyPairing(await Clipboard.getStringAsync())) Alert.alert('لا يوجد رابط ربط', 'انسخ رابط الربط من نافذة تطبيق سطح المكتب (ربط الجوال) ثم أعد المحاولة.'); }}><Text style={s.tx}>لصق رابط الربط</Text></TouchableOpacity>
            <TouchableOpacity style={s.paste} onPress={async () => setToken((await Clipboard.getStringAsync()).trim())}><Text style={s.tx}>لصق الرمز من الحافظة</Text></TouchableOpacity>
            <TouchableOpacity style={s.btn} onPress={saveSettings}><Text style={s.btnTx}>حفظ</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <View style={s.nav}>
        {[['settings', 'الإعدادات'], ['downloads', 'التنزيلات'], ['home', 'الرئيسية']].map(([k, l]) => (
          <TouchableOpacity key={k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center' }}><Text style={{ color: tab === k ? C.a2 : '#7E89B3', fontWeight: tab === k ? '700' : '400', fontSize: 16 }}>{l}</Text></TouchableOpacity>))}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg }, pad: { padding: 20, gap: 12 },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, padding: 20, paddingBottom: 0 },
  logo: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.a1, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.tx, fontSize: 28, fontWeight: '800' }, tx: { color: C.tx, fontSize: 16 }, mut: { color: C.mut, textAlign: 'right' },
  inputBox: { flexDirection: 'row', backgroundColor: C.card2, borderRadius: 18, borderWidth: 2, borderColor: C.a1, alignItems: 'center', padding: 6 },
  input: { flex: 1, color: C.tx, fontSize: 16, padding: 10, textAlign: 'left' }, box: { backgroundColor: C.card2, borderRadius: 14 },
  field: { height: 54, backgroundColor: C.card2, borderRadius: 14, borderWidth: 2, borderColor: C.a1, color: C.tx, fontSize: 16, paddingHorizontal: 14, textAlign: 'left' },
  paste: { backgroundColor: '#2A3366', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  btn: { backgroundColor: C.a1, borderRadius: 18, padding: 16, alignItems: 'center', marginTop: 6 }, btnTx: { color: '#fff', fontSize: 18, fontWeight: '700' },
  card: { backgroundColor: C.card, borderRadius: 20, padding: 14, gap: 8 }, cardTitle: { color: C.tx, fontSize: 17, fontWeight: '700', textAlign: 'right' },
  thumb: { width: '100%', height: 180, borderRadius: 14 }, err: { color: '#ff6b6b', textAlign: 'right' },
  qs: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }, q: { backgroundColor: C.card2, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 2, borderColor: 'transparent' }, qOn: { borderColor: C.a2 },
  bar: { height: 10, borderRadius: 5, backgroundColor: '#2A3366', overflow: 'hidden' }, fill: { height: 10, backgroundColor: C.a2 },
  nav: { flexDirection: 'row', backgroundColor: C.card2, margin: 14, borderRadius: 30, paddingVertical: 18, position: 'absolute', bottom: 0, left: 0, right: 0 },
});
