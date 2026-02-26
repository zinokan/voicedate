import React from 'react'
import { View, Text, FlatList, Pressable, StyleSheet, ActivityIndicator } from 'react-native'
import { router } from 'expo-router'
import { useMatches } from '../../src/hooks/useMatches'

export default function MatchesScreen() {
  const { matches, loading } = useMatches()

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#E91E8C" />

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Matches</Text>
      {matches.length === 0 ? (
        <Text style={styles.empty}>No matches yet — keep listening!</Text>
      ) : (
        <FlatList
          data={matches}
          keyExtractor={m => m.id}
          renderItem={({ item }) => (
            <Pressable
              style={styles.row}
              onPress={() => router.push(`/conversation/${item.id}`)}
            >
              <View>
                <Text style={styles.name}>{item.otherUser.name}</Text>
                <Text style={styles.since}>Matched {new Date(item.created_at).toLocaleDateString()}</Text>
              </View>
              <Text style={styles.arrow}>›</Text>
            </Pressable>
          )}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 24 },
  empty: { color: '#999', textAlign: 'center', marginTop: 48, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, borderBottomWidth: 1, borderColor: '#eee' },
  name: { fontSize: 18, fontWeight: '600' },
  since: { fontSize: 12, color: '#999', marginTop: 2 },
  arrow: { color: '#999', fontSize: 24 },
})
