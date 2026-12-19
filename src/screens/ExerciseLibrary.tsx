import React, { useReducer } from 'react';
import { FlatList, Image, Pressable, Text, TextInput, View, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Card, Chip, Pill, Screen, Button } from '../components/ui';
import ExerciseDetail from './ExerciseDetail';
import { colors, radius, space, type } from '../theme';
import { CATEGORY_LABEL } from '../data/library';
import { POSTERS } from '../data/videos';
import { CATEGORIES, EQUIPMENT_FILTERS, categoryLabel, libReduce, libStart, searchExercises } from '../lib/library';

export default function ExerciseLibrary({ onClose, owned = [] }: { onClose: () => void; owned?: string[] }) {
  const [nav, dispatch] = useReducer(libReduce, libStart);
  if (nav.view === 'detail' && nav.id) return <ExerciseDetail id={nav.id} onBack={() => dispatch({ t: 'back' })} backLabel="Back to library" />;
  const results = searchExercises(nav);
  const filtered = nav.query.trim() !== '' || nav.category !== 'all' || nav.equipment.length > 0;
  return (
    <Screen><SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <View style={{ padding: space.md, paddingBottom: 0 }}>
        <View style={{ alignItems: 'flex-start' }}><Button size="sm" label="Back to Train" onPress={onClose} /></View>
        <Text style={[type.display, { marginTop: space.md }]}>Exercise library</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.md, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border }}>
          <Ionicons name="search" size={18} color={colors.textDim} />
          <TextInput value={nav.query} onChangeText={(q) => dispatch({ t: 'query', q })} placeholder="Search exercises" placeholderTextColor={colors.textDim} accessibilityLabel="Search exercises by name"
            style={{ flex: 1, color: colors.text, paddingVertical: 12, paddingHorizontal: 10, fontSize: 16 }} autoCorrect={false} returnKeyType="search" />
          {nav.query ? <Pressable onPress={() => dispatch({ t: 'query', q: '' })} accessibilityLabel="Clear search" hitSlop={10}><Ionicons name="close-circle" size={18} color={colors.textDim} /></Pressable> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 12 }}>
          {CATEGORIES.map((c) => <Chip key={c} label={categoryLabel(c)} on={nav.category === c} onPress={() => dispatch({ t: 'category', c })} />)}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
          {owned.length > 0 && <Button size="sm" label="My equipment" onPress={() => dispatch({ t: 'myEquipment', owned })} />}
          {EQUIPMENT_FILTERS.map((e) => <Chip key={e} label={e} on={nav.equipment.includes(e)} onPress={() => dispatch({ t: 'equipment', e })} />)}
        </ScrollView>
        <Text style={type.caption}>{results.length} exercise{results.length === 1 ? '' : 's'}{filtered ? ' match' : ''}</Text>
      </View>
      <FlatList data={results} keyExtractor={(e) => e.id} contentContainerStyle={{ padding: space.md, paddingBottom: 130 }}
        ListEmptyComponent={<Card style={{ alignItems: 'center' }}><Text style={type.title}>No exercises match</Text><Text style={[type.caption, { marginVertical: 8, textAlign: 'center' }]}>Try a different name, or clear the filters.</Text><Button size="sm" label="Clear filters" onPress={() => dispatch({ t: 'clear' })} /></Card>}
        renderItem={({ item }) => (
          <Pressable onPress={() => dispatch({ t: 'open', id: item.id })} accessibilityRole="button" accessibilityLabel={`${item.name}, ${CATEGORY_LABEL[item.category]}`}>
            <Card style={{ marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Image source={POSTERS[item.id]} style={{ width: 68, height: 68, borderRadius: 14, backgroundColor: '#08050d' }} />
              <View style={{ flex: 1 }}>
                <Text style={type.title}>{item.name}</Text>
                <Text style={[type.caption, { marginVertical: 3 }]} numberOfLines={1}>{item.equipment.length ? item.equipment.join(', ') : 'No equipment'}</Text>
                <Pill label={CATEGORY_LABEL[item.category]} />
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
            </Card>
          </Pressable>)} />
    </SafeAreaView></Screen>
  );
}
