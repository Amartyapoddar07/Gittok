import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import repositoryData from './flutter_app/assets/data/repos.json';
import featuredData from './flutter_app/assets/data/featured_repos.json';
import topicData from './flutter_app/assets/data/topics.json';
import tasteData from './flutter_app/assets/data/taste_deck.json';

type Repo = {
  id: string;
  name: string;
  full_name: string;
  owner?: string;
  description: string;
  html_url: string;
  language?: string | null;
  stargazers_count: number;
  forks_count: number;
  topics: string[];
  default_branch: string;
  avatar: string;
  is_pinned?: number;
  cluster?: string;
};
type Filter = { topic?: string; language?: string; starBand?: string };
type SavedState = {
  filter: Filter;
  starred: string[];
  seen: string[];
  topics: Record<string, number>;
  languages: Record<string, number>;
  returning: boolean;
};
type Screen = 'home' | 'feed' | 'setup' | 'about';

const snapshot = repositoryData as { repos: Repo[] };
const tasteDeck = tasteData as Repo[];
const allTopics = (topicData as { topics: string[] }).topics;
const languages = ['TypeScript', 'JavaScript', 'Python', 'Java', 'Ruby', 'Go', 'Rust', 'C', 'C++', 'C#', 'PHP', 'Swift', 'Kotlin', 'Dart', 'Shell', 'HTML', 'CSS', 'Vue', 'Svelte'];
const starBands = [
  { value: 'stars:50..200', label: 'Undiscovered · 50–200' },
  { value: 'stars:200..1000', label: 'Emerging · 200–1k' },
  { value: 'stars:1000..5000', label: 'Established · 1k–5k' },
  { value: 'stars:5000..20000', label: 'Popular · 5k–20k' },
  { value: 'stars:20000..100000', label: 'Landmark · 20k+' },
];
const initialState: SavedState = { filter: {}, starred: [], seen: [], topics: {}, languages: {}, returning: false };
const colors = { bg: '#080b10', panel: '#10151d', panel2: '#151c26', line: '#252d38', text: '#f4f7fb', muted: '#9aa7b8', dim: '#647184', accent: '#a78bfa', green: '#68d391', yellow: '#f5c46b', red: '#f08080' };
const repoUrl = (repo: Repo) => repo.html_url || `https://github.com/${repo.full_name}`;
const cleanRepo = (raw: any): Repo => ({
  id: String(raw.id ?? raw.full_name),
  name: raw.name ?? '',
  full_name: raw.full_name ?? '',
  owner: raw.full_name?.split('/')[0] ?? '',
  description: raw.description ?? '',
  html_url: raw.html_url ?? `https://github.com/${raw.full_name ?? ''}`,
  language: raw.language ?? null,
  stargazers_count: Number(raw.stargazers_count ?? 0),
  forks_count: Number(raw.forks_count ?? 0),
  topics: Array.isArray(raw.topics) ? raw.topics : [],
  default_branch: raw.default_branch ?? 'main',
  avatar: raw.avatar ?? raw.avatar_url ?? raw.owner?.avatar_url ?? '',
  is_pinned: raw.is_pinned ?? 0,
  cluster: raw.cluster,
});
const featured = featuredData.map(cleanRepo);
const fmt = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}m` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [saved, setSaved] = useState<SavedState>(initialState);
  const [ready, setReady] = useState(false);
  const [feed, setFeed] = useState<Repo[]>([]);
  const [active, setActive] = useState(0);
  const [readmes, setReadmes] = useState<Record<string, string>>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterDraft, setFilterDraft] = useState<Filter>({});
  const [topicSearch, setTopicSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [tasteIndex, setTasteIndex] = useState(0);
  const [tasteCards, setTasteCards] = useState<Repo[]>([]);
  const listRef = useRef<FlatList<Repo>>(null);
  const { height } = useWindowDimensions();
  const cardHeight = Math.max(height - 8, 480);

  useEffect(() => {
    AsyncStorage.getItem('gittok:native-state').then((raw) => {
      if (raw) setSaved({ ...initialState, ...JSON.parse(raw) });
    }).catch(() => undefined).finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (ready) AsyncStorage.setItem('gittok:native-state', JSON.stringify(saved)).catch(() => undefined);
  }, [saved, ready]);

  const languageList = useMemo(() => [...new Set(snapshot.repos.map((r) => r.language).filter(Boolean) as string[])].sort(), []);
  const learned = useMemo(() => Object.entries(saved.topics).filter(([, value]) => value > 0.4).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([topic]) => topic), [saved.topics]);
  const updateSignal = useCallback((repo: Repo, weight: number) => {
    setSaved((current) => {
      const topics = { ...current.topics };
      const langs = { ...current.languages };
      repo.topics.forEach((topic) => { if (topic !== current.filter.topic) topics[topic] = Math.max(-8, Math.min(8, (topics[topic] ?? 0) + weight)); });
      if (repo.language) langs[repo.language] = Math.max(-8, Math.min(8, (langs[repo.language] ?? 0) + weight * 0.8));
      return { ...current, topics, languages: langs };
    });
  }, []);

  const localFeed = useCallback((filter: Filter, count = 12) => {
    let rows = [...snapshot.repos];
    if (filter.topic) rows = rows.filter((r) => r.topics?.includes(filter.topic!));
    if (filter.language) rows = rows.filter((r) => r.language?.toLowerCase() === filter.language?.toLowerCase());
    if (filter.starBand) {
      const match = filter.starBand.match(/(\d+)\.\.(\d+)/);
      if (match) rows = rows.filter((r) => r.stargazers_count >= Number(match[1]) && r.stargazers_count <= Number(match[2]));
    }
    rows = rows.filter((r) => !saved.seen.includes(String(r.id)));
    rows.sort((a, b) => (Math.random() + (saved.topics[a.topics[0] ?? ''] ?? 0) * 0.02) - (Math.random() + (saved.topics[b.topics[0] ?? ''] ?? 0) * 0.02));
    return rows.slice(0, count).map(cleanRepo);
  }, [saved.seen, saved.topics]);

  const searchGitHub = useCallback(async (filter: Filter, count = 20) => {
    const query = [filter.topic ? `topic:${filter.topic}` : '', filter.language ? `language:${filter.language}` : '', filter.starBand ?? 'stars:50..100000'].filter(Boolean).join(' ');
    const response = await fetch(`https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=${count}&sort=updated`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) throw new Error(response.status === 403 ? 'GitHub rate limit reached. Try again later.' : 'GitHub search is unavailable.');
    const body = await response.json();
    return (body.items ?? []).map(cleanRepo) as Repo[];
  }, []);

  const startFeed = useCallback(async (override?: Filter) => {
    const filter = override ?? saved.filter;
    setScreen('feed');
    setLoading(true);
    setNotice('');
    try {
      const rows = filter.topic ? await searchGitHub(filter) : localFeed(filter);
      setFeed(rows);
      setActive(0);
      setReadmes({});
      requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }));
      if (!rows.length) setNotice('No repositories found. Try changing your filters.');
    } catch (error) {
      if (!filter.topic) setFeed(localFeed({ ...filter, topic: undefined }));
      setNotice(error instanceof Error ? error.message : 'Showing the bundled sample instead.');
    } finally { setLoading(false); }
  }, [localFeed, saved.filter, searchGitHub]);

  const loadMore = useCallback(async () => {
    if (loading || !feed.length) return;
    const filter = saved.filter;
    setLoading(true);
    try {
      const more = filter.topic ? await searchGitHub(filter) : localFeed(filter);
      const seenIds = new Set(feed.map((r) => r.id));
      setFeed((old) => [...old, ...more.filter((r) => !seenIds.has(r.id))]);
    } catch { /* The bundled feed remains usable offline. */ }
    finally { setLoading(false); }
  }, [feed, loading, localFeed, saved.filter, searchGitHub]);

  const showReadme = useCallback(async (repo: Repo) => {
    if (readmes[repo.id]) return;
    try {
      const url = `https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/README.md`;
      const response = await fetch(url);
      if (response.ok) {
        const text = await response.text();
        setReadmes((old) => ({ ...old, [repo.id]: text.split('\\n').slice(0, 45).join('\\n') }));
      } else setReadmes((old) => ({ ...old, [repo.id]: 'README preview unavailable.' }));
    } catch { setReadmes((old) => ({ ...old, [repo.id]: 'README preview unavailable offline.' })); }
  }, [readmes]);

  useEffect(() => {
    if (screen === 'feed' && feed[active]) showReadme(feed[active]);
  }, [screen, feed, active, showReadme]);

  const openFilters = () => { setFilterDraft(saved.filter); setFilterOpen(true); };
  const applyFilters = async () => {
    setSaved((old) => ({ ...old, filter: filterDraft }));
    setFilterOpen(false);
    await startFeed(filterDraft);
  };
  const toggleStar = (repo: Repo) => {
    const starred = saved.starred.includes(repo.id) ? saved.starred.filter((id) => id !== repo.id) : [...saved.starred, repo.id];
    setSaved((old) => ({ ...old, starred }));
    if (starred.includes(repo.id)) updateSignal(repo, 3);
  };
  const shareRepo = async (repo: Repo) => {
    try { await Share.share({ message: `Found ${repo.full_name} on GitTok: https://gittok.dev/feed?project=${encodeURIComponent(repo.name)}&author=${encodeURIComponent(repo.full_name.split('/')[0] ?? '')}` }); updateSignal(repo, 1.8); } catch { /* Share sheet dismissed. */ }
  };
  const markViewed = (index: number) => {
    setActive(index);
    const repo = feed[index];
    if (!repo) return;
    showReadme(repo);
    setSaved((old) => ({ ...old, seen: [...new Set([...old.seen, repo.id])].slice(-400) }));
  };
  const refresh = async () => {
    try {
      const fresh = await searchGitHub(saved.filter);
      const ids = new Set(feed.map((r) => r.id));
      setFeed((old) => [...old.slice(0, active + 1), ...fresh.filter((r) => !ids.has(r.id)), ...old.slice(active + 1)]);
      setNotice('Fresh repositories added.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not refresh from GitHub.'); }
  };
  const beginTasteTest = () => {
    const shuffled = [...tasteDeck].sort(() => Math.random() - 0.5);
    const clusters = new Set<string>();
    const deck = shuffled.filter((repo) => repo.cluster && !clusters.has(repo.cluster) && !!clusters.add(repo.cluster)).slice(0, 8);
    setTasteCards(deck.length ? deck : shuffled.slice(0, 8));
    setTasteIndex(0);
  };
  const answerTaste = (like: boolean) => {
    const repo = tasteCards[tasteIndex];
    if (repo) updateSignal(cleanRepo(repo), like ? 2.5 : -1.5);
    if (tasteIndex + 1 >= tasteCards.length) setTasteCards([]);
    else setTasteIndex((i) => i + 1);
  };

  if (!ready) return <View style={styles.loading}><ActivityIndicator color={colors.accent} /></View>;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bg} />
      {screen === 'home' && <HomeScreen returning={saved.returning} onStart={() => { setSaved((old) => ({ ...old, returning: true })); startFeed(); }} onSetup={() => setScreen('setup')} onAbout={() => setScreen('about')} />}
      {screen === 'feed' && <View style={styles.feedScreen}>
        <View style={styles.feedHeader}>
          <Pressable onPress={() => setScreen('home')}><Text style={styles.logo}>GitTok<Text style={styles.logoDot}>.</Text></Text></Pressable>
          <Text style={styles.seenText}>{saved.seen.length} explored</Text>
          <Pressable style={styles.headerButton} onPress={openFilters}><Text style={styles.headerButtonText}>☷  {Object.values(saved.filter).filter(Boolean).length ? `Filter · ${Object.values(saved.filter).filter(Boolean).length}` : 'Filter'}</Text></Pressable>
          <Pressable style={styles.headerIcon} onPress={refresh}><Text style={styles.headerButtonText}>↻</Text></Pressable>
          <Pressable style={styles.headerIcon} onPress={() => setScreen('about')}><Text style={styles.headerButtonText}>···</Text></Pressable>
        </View>
        {loading && feed.length === 0 ? <View style={styles.loading}><ActivityIndicator color={colors.accent} /><Text style={styles.muted}>Building your feed…</Text></View> : feed.length === 0 ? <View style={styles.empty}><Text style={styles.title}>Nothing in this feed yet</Text><Text style={styles.body}>{notice || 'Try another filter or refresh.'}</Text><Button label="Change filters" onPress={openFilters} /></View> : <FlatList ref={listRef} data={feed} keyExtractor={(item) => item.id} renderItem={({ item, index }) => <RepoCard repo={item} height={cardHeight} starred={saved.starred.includes(item.id)} readme={readmes[item.id]} promoted={featured.some((r) => String(r.id) === item.id)} onStar={() => toggleStar(item)} onOpen={() => { updateSignal(item, 2); Linking.openURL(repoUrl(item)); }} onShare={() => shareRepo(item)} onLess={() => { updateSignal(item, -3); listRef.current?.scrollToIndex({ index: Math.min(index + 1, feed.length - 1), animated: true }); }} />} pagingEnabled snapToInterval={cardHeight} decelerationRate="fast" showsVerticalScrollIndicator={false} onMomentumScrollEnd={(event) => { const index = Math.round(event.nativeEvent.contentOffset.y / cardHeight); markViewed(index); if (index >= feed.length - 3) loadMore(); }} onEndReached={loadMore} onEndReachedThreshold={0.45} getItemLayout={(_, index) => ({ length: cardHeight, offset: cardHeight * index, index })} />}
        {!!notice && <Pressable style={styles.toast} onPress={() => setNotice('')}><Text style={styles.toastText}>{notice}  ×</Text></Pressable>}
      </View>}
      {screen === 'setup' && <SetupScreen learned={learned} tasteCard={tasteCards[tasteIndex]} tasteIndex={tasteIndex} tasteTotal={tasteCards.length} onBack={() => setScreen('home')} onStartTaste={beginTasteTest} onAnswer={answerTaste} onStartFeed={() => startFeed()} onReset={() => setSaved((old) => ({ ...old, topics: {}, languages: {} }))} />}
      {screen === 'about' && <AboutScreen onBack={() => setScreen('feed')} />}
      <FilterModal visible={filterOpen} filter={filterDraft} search={topicSearch} onSearch={setTopicSearch} onChange={setFilterDraft} onClose={() => setFilterOpen(false)} onApply={applyFilters} />
    </SafeAreaView>
  );
}

function HomeScreen({ returning, onStart, onSetup, onAbout }: { returning: boolean; onStart: () => void; onSetup: () => void; onAbout: () => void }) {
  return <ScrollView contentContainerStyle={styles.home}>
    <View style={styles.homeTop}><Text style={styles.logo}>GitTok<Text style={styles.logoDot}>.</Text></Text><Pressable onPress={onAbout}><Text style={styles.subtleLink}>About ↗</Text></Pressable></View>
    <View style={styles.hero}>
      <View style={styles.eyebrow}><Text style={styles.liveDot}>●</Text><Text style={styles.mono}>A BETTER WAY TO DISCOVER OPEN SOURCE</Text></View>
      <Text style={styles.heroTitle}>Get addicted{ '\n' }<Text style={styles.accent}>to code.</Text></Text>
      <Text style={styles.heroBody}>A full-screen feed of GitHub projects. Read the README, star what's good, and find the project you didn't know you were looking for.</Text>
      <Button label={returning ? 'Keep scrolling  →' : 'Start scrolling  →'} onPress={onStart} />
      <Pressable style={styles.secondaryButton} onPress={onSetup}><Text style={styles.secondaryText}>Tune your feed first</Text></Pressable>
      <View style={styles.preview}><Text style={styles.monoAccent}>TODAY'S OPEN SOURCE FIND</Text><Text style={styles.previewTitle}>The best ideas are one scroll away.</Text><Text style={styles.body}>Swipe through thoughtfully surfaced GitHub repositories with READMEs and project stats right in the feed.</Text><View style={styles.previewTags}><Tag>OPEN SOURCE</Tag><Tag>BUILT FOR CURIOSITY</Tag></View></View>
      <Text style={styles.monoMuted}>MADE FOR PEOPLE WHO LOVE MAKING THINGS</Text>
    </View>
  </ScrollView>;
}

function RepoCard({ repo, height, starred, readme, promoted, onStar, onOpen, onShare, onLess }: { repo: Repo; height: number; starred: boolean; readme?: string; promoted: boolean; onStar: () => void; onOpen: () => void; onShare: () => void; onLess: () => void }) {
  const displayReadme = readme?.replace(/^#{1,6}\s*/gm, '').replace(/```[\s\S]*?```/g, '[code sample]').slice(0, 1850);
  return <View style={[styles.cardPage, { height }]}>
    <View style={styles.repoCard}>
      <View style={styles.repoTop}>
        {repo.avatar ? <Image source={{ uri: repo.avatar }} style={styles.avatar} /> : <View style={styles.avatarFallback}><Text style={styles.avatarLetter}>{repo.owner?.[0]?.toUpperCase() ?? '⌘'}</Text></View>}
        <View style={styles.repoIdentity}><Text style={styles.owner}>{repo.full_name.split('/')[0]}</Text><Text style={styles.repoName} numberOfLines={1}>{repo.name}</Text></View>
        {promoted && <View style={styles.promoted}><Text style={styles.promotedText}>✦ FEATURED</Text></View>}
      </View>
      <Text style={styles.repoDescription}>{repo.description || 'An open-source project on GitHub.'}</Text>
      <View style={styles.metrics}><Text style={styles.metric}>☆  {fmt(repo.stargazers_count)} stars</Text><Text style={styles.metric}>⑂  {fmt(repo.forks_count)} forks</Text>{!!repo.language && <Text style={styles.language}><Text style={styles.liveDot}>● </Text>{repo.language}</Text>}</View>
      {repo.topics.length > 0 && <View style={styles.tagWrap}>{repo.topics.slice(0, 6).map((tag) => <Tag key={tag}>{tag}</Tag>)}</View>}
      <View style={styles.readmeBox}><View style={styles.readmeHeading}><Text style={styles.monoAccent}>README PREVIEW</Text><Text style={styles.monoMuted}>{displayReadme ? 'GITHUB' : 'LOADING'}</Text></View>{displayReadme ? <Text style={styles.readmeText}>{displayReadme}</Text> : <View style={styles.readmeLoading}><ActivityIndicator color={colors.accent} size="small" /><Text style={styles.muted}>Fetching project README…</Text></View>}</View>
      <View style={styles.actions}><Pressable style={[styles.actionButton, starred && styles.actionActive]} onPress={onStar}><Text style={[styles.actionText, starred && styles.actionActiveText]}>{starred ? '★ Starred' : '☆ Star'}</Text></Pressable><Pressable style={[styles.actionButton, styles.openAction]} onPress={onOpen}><Text style={styles.openActionText}>Open on GitHub ↗</Text></Pressable><Pressable style={styles.actionIcon} onPress={onShare}><Text style={styles.actionText}>↗</Text></Pressable><Pressable style={styles.actionIcon} onPress={onLess}><Text style={styles.actionText}>⌄</Text></Pressable></View>
      <Text style={styles.monoMuted}>SWIPE UP FOR THE NEXT PROJECT</Text>
    </View>
  </View>;
}

function SetupScreen({ learned, tasteCard, tasteIndex, tasteTotal, onBack, onStartTaste, onAnswer, onStartFeed, onReset }: { learned: string[]; tasteCard?: Repo; tasteIndex: number; tasteTotal: number; onBack: () => void; onStartTaste: () => void; onAnswer: (like: boolean) => void; onStartFeed: () => void; onReset: () => void }) {
  return <ScrollView contentContainerStyle={styles.page}><Pressable onPress={onBack}><Text style={styles.subtleLink}>← Back</Text></Pressable><Text style={styles.pageTitle}>Give the feed{ '\n' }a head start</Text><Text style={styles.body}>Entirely optional. Pick whichever gets you into repos fastest.</Text>
    {tasteCard ? <View style={styles.tasteCard}><Text style={styles.monoAccent}>TASTE TEST · {tasteIndex + 1} / {tasteTotal}</Text><Text style={styles.repoName}>{tasteCard.full_name}</Text><Text style={styles.body}>{tasteCard.description || 'An open-source project to explore.'}</Text><View style={styles.tasteActions}><Button label="♡  Keep" onPress={() => onAnswer(true)} /><Pressable style={styles.secondaryButton} onPress={() => onAnswer(false)}><Text style={styles.secondaryText}>Skip →</Text></Pressable></View></View> : <View style={styles.panel}><Text style={styles.panelTitle}>Take the 20-second taste test</Text><Text style={styles.body}>Eight quick repository picks help the feed learn what you enjoy.</Text><Button label="Start the test" onPress={onStartTaste} /></View>}
    <Pressable style={styles.secondaryButton} onPress={onStartFeed}><Text style={styles.secondaryText}>Just start scrolling — no setup</Text></Pressable>
    <View style={styles.divider} /><Text style={styles.monoAccent}>WHAT GITTOK HAS LEARNED</Text>{learned.length ? <View style={styles.tagWrap}>{learned.map((tag) => <Tag key={tag}>{tag}</Tag>)}</View> : <Text style={styles.body}>Nothing yet — GitTok learns quietly as you scroll and star projects.</Text>}
    {!!learned.length && <Pressable style={styles.secondaryButton} onPress={onReset}><Text style={styles.dangerText}>Start over and forget learned preferences</Text></Pressable>}
  </ScrollView>;
}

function AboutScreen({ onBack }: { onBack: () => void }) {
  return <ScrollView contentContainerStyle={styles.page}><Pressable onPress={onBack}><Text style={styles.subtleLink}>← Back to feed</Text></Pressable><Text style={styles.pageTitle}>About GitTok</Text><Text style={styles.body}>A TikTok-style interface for discovering GitHub repositories. Scroll the feed, read the README, and find the project you didn't know you were looking for.</Text><View style={styles.panel}><Text style={styles.panelTitle}>Get your project featured</Text><Text style={styles.body}>Star the GitTok repository. Your pinned repositories become eligible to appear in the feed.</Text><Button label="Star GitTok on GitHub ↗" onPress={() => Linking.openURL('https://github.com/BlackShoreTech/gittok.dev')} /></View><Text style={styles.monoMuted}>BUILT BY BRENDAN SCULLION · OPEN SOURCE</Text></ScrollView>;
}

function FilterModal({ visible, filter, search, onSearch, onChange, onClose, onApply }: { visible: boolean; filter: Filter; search: string; onSearch: (value: string) => void; onChange: (value: Filter) => void; onClose: () => void; onApply: () => void }) {
  const suggestions = allTopics.filter((topic) => topic.toLowerCase().includes(search.toLowerCase())).slice(0, 20);
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}><SafeAreaView style={styles.modal}><View style={styles.modalHeader}><Text style={styles.panelTitle}>Tune your feed</Text><Pressable onPress={onClose}><Text style={styles.subtleLink}>Close</Text></Pressable></View><ScrollView keyboardShouldPersistTaps="handled">
    <Text style={styles.sectionLabel}>TOPIC · SEARCH GITHUB</Text><TextInput value={search} onChangeText={onSearch} placeholder="Search topics, e.g. machine-learning" placeholderTextColor={colors.dim} autoCapitalize="none" style={styles.input} />{!!search && suggestions.map((topic) => <Pressable key={topic} style={styles.option} onPress={() => { onChange({ ...filter, topic }); onSearch(topic); }}><Text style={styles.optionText}>{topic}</Text><Text style={styles.muted}>{filter.topic === topic ? 'Selected' : '›'}</Text></Pressable>)}{!!filter.topic && <Pressable onPress={() => { onChange({ ...filter, topic: undefined }); onSearch(''); }}><Text style={styles.clearText}>Clear topic: {filter.topic} ×</Text></Pressable>}
    <Text style={styles.sectionLabel}>LANGUAGE</Text><View style={styles.tagWrap}>{languages.map((language) => <Chip key={language} selected={filter.language === language} label={language} onPress={() => onChange({ ...filter, language: filter.language === language ? undefined : language })} />)}</View>
    <Text style={styles.sectionLabel}>STAR RANGE</Text>{starBands.map((band) => <Pressable key={band.value} style={styles.option} onPress={() => onChange({ ...filter, starBand: filter.starBand === band.value ? undefined : band.value })}><Text style={styles.optionText}>{band.label}</Text><Text style={filter.starBand === band.value ? styles.accent : styles.muted}>{filter.starBand === band.value ? '✓' : '○'}</Text></Pressable>)}
    <Pressable style={styles.clearAll} onPress={() => { onChange({}); onSearch(''); }}><Text style={styles.secondaryText}>Clear all filters</Text></Pressable>
  </ScrollView><Button label="Apply filters" onPress={onApply} /></SafeAreaView></Modal>;
}

function Button({ label, onPress }: { label: string; onPress: () => void }) { return <Pressable style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]} onPress={onPress}><Text style={styles.primaryText}>{label}</Text></Pressable>; }
function Tag({ children }: { children: React.ReactNode }) { return <View style={styles.tag}><Text style={styles.tagText}>{children}</Text></View>; }
function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) { return <Pressable style={[styles.chip, selected && styles.chipSelected]} onPress={onPress}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text></Pressable>; }

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg }, loading: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12 }, home: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 52 }, homeTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, logo: { color: colors.text, fontSize: 21, fontWeight: '800', letterSpacing: -0.8 }, logoDot: { color: colors.accent }, subtleLink: { color: colors.muted, fontSize: 14 }, hero: { width: '100%', maxWidth: 700, alignSelf: 'center', paddingTop: 72 }, eyebrow: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.panel, borderRadius: 30, paddingVertical: 9, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line }, liveDot: { color: colors.green, fontSize: 11 }, mono: { color: colors.muted, fontSize: 10, letterSpacing: 1 }, heroTitle: { color: colors.text, fontSize: 58, lineHeight: 62, fontWeight: '800', letterSpacing: -2.7, marginTop: 28 }, accent: { color: colors.accent }, heroBody: { color: colors.muted, fontSize: 17, lineHeight: 26, maxWidth: 510, marginVertical: 20 }, primaryButton: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 15, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', minHeight: 50 }, primaryText: { color: '#110d1d', fontWeight: '800', fontSize: 15 }, pressed: { opacity: 0.72 }, secondaryButton: { alignSelf: 'flex-start', marginTop: 14, paddingVertical: 12, paddingHorizontal: 4 }, secondaryText: { color: colors.muted, fontWeight: '600', fontSize: 14 }, preview: { marginTop: 48, padding: 21, borderRadius: 18, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line }, monoAccent: { color: colors.accent, fontSize: 10, letterSpacing: 1.1, fontWeight: '700' }, previewTitle: { color: colors.text, fontSize: 19, fontWeight: '700', marginTop: 13, marginBottom: 5 }, body: { color: colors.muted, fontSize: 14, lineHeight: 22, marginTop: 8 }, previewTags: { flexDirection: 'row', gap: 8, marginTop: 17 }, monoMuted: { color: colors.dim, fontSize: 9, letterSpacing: 1, marginTop: 19 }, feedScreen: { flex: 1 }, feedHeader: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2, paddingHorizontal: 15, paddingTop: 8, paddingBottom: 20, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#080b10ed' }, seenText: { color: colors.dim, fontSize: 10, flex: 1 }, headerButton: { borderWidth: 1, borderColor: colors.line, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 9 }, headerIcon: { borderWidth: 1, borderColor: colors.line, width: 35, height: 35, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, headerButtonText: { color: colors.muted, fontSize: 12, fontWeight: '600' }, cardPage: { paddingTop: 58, paddingHorizontal: 12, paddingBottom: 8, justifyContent: 'center' }, repoCard: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center', backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderRadius: 20, padding: 18, overflow: 'hidden' }, repoTop: { flexDirection: 'row', alignItems: 'center', gap: 11 }, avatar: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.panel2 }, avatarFallback: { width: 38, height: 38, borderRadius: 13, backgroundColor: colors.panel2, alignItems: 'center', justifyContent: 'center' }, avatarLetter: { color: colors.accent, fontWeight: '800' }, repoIdentity: { flex: 1 }, owner: { color: colors.muted, fontSize: 11 }, repoName: { color: colors.text, fontWeight: '800', fontSize: 17, marginTop: 2 }, promoted: { padding: 7, borderRadius: 8, backgroundColor: '#f5c46b18' }, promotedText: { color: colors.yellow, fontSize: 9, fontWeight: '700' }, repoDescription: { color: colors.text, fontSize: 16, lineHeight: 23, marginTop: 19 }, metrics: { flexDirection: 'row', alignItems: 'center', gap: 15, flexWrap: 'wrap', marginTop: 15 }, metric: { color: colors.muted, fontSize: 12 }, language: { color: colors.muted, fontSize: 12 }, tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 13 }, tag: { borderColor: colors.line, borderWidth: 1, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: '#ffffff06' }, tagText: { color: colors.muted, fontSize: 10 }, readmeBox: { flex: 1, minHeight: 100, maxHeight: '55%', marginTop: 17, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: '#080b10', padding: 12, overflow: 'hidden' }, readmeHeading: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.line }, readmeText: { color: '#c4ccd7', fontSize: 11, lineHeight: 17, marginTop: 9 }, readmeLoading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }, muted: { color: colors.dim, fontSize: 11 }, actions: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 12 }, actionButton: { borderRadius: 10, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 11 }, actionText: { color: colors.muted, fontWeight: '700', fontSize: 12 }, actionActive: { backgroundColor: '#f5c46b18', borderColor: '#f5c46b55' }, actionActiveText: { color: colors.yellow }, openAction: { backgroundColor: colors.accent, borderColor: colors.accent, flex: 1, alignItems: 'center' }, openActionText: { color: '#110d1d', fontWeight: '800', fontSize: 12 }, actionIcon: { width: 39, height: 39, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.line }, empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }, title: { color: colors.text, fontWeight: '700', fontSize: 21 }, toast: { position: 'absolute', bottom: 18, left: 16, right: 16, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line, padding: 13, borderRadius: 10 }, toastText: { color: colors.text, fontSize: 12 }, page: { padding: 22, paddingBottom: 48 }, pageTitle: { color: colors.text, fontSize: 37, lineHeight: 43, fontWeight: '800', letterSpacing: -1.2, marginTop: 27 }, panel: { backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 18, marginTop: 24 }, panelTitle: { color: colors.text, fontSize: 17, fontWeight: '700' }, tasteCard: { marginTop: 26, padding: 19, backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderRadius: 16 }, tasteActions: { flexDirection: 'row', alignItems: 'center', gap: 15, marginTop: 20 }, divider: { height: 1, backgroundColor: colors.line, marginVertical: 27 }, dangerText: { color: colors.red, fontSize: 13 }, modal: { flex: 1, backgroundColor: colors.bg, padding: 20, paddingBottom: 14 }, modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 18 }, sectionLabel: { color: colors.dim, fontSize: 10, letterSpacing: 1, fontWeight: '700', marginTop: 23, marginBottom: 10 }, input: { color: colors.text, backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 12, fontSize: 13 }, option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth }, optionText: { color: colors.text, fontSize: 13 }, clearText: { color: colors.red, paddingVertical: 10, fontSize: 12 }, chip: { borderWidth: 1, borderColor: colors.line, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 7 }, chipSelected: { backgroundColor: '#a78bfa20', borderColor: colors.accent }, chipText: { color: colors.muted, fontSize: 11 }, chipTextSelected: { color: colors.accent }, clearAll: { alignSelf: 'center', padding: 17 },
});
