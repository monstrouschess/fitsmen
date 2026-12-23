import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, font } from '../theme';
import HomeScreen from '../screens/HomeScreen';
import CoachScreen from '../screens/CoachScreen';
import ProgressScreen from '../screens/ProgressScreen';
import TrainScreen from '../screens/TrainScreen';
import ProfileScreen from '../screens/ProfileScreen';
import FriendsScreen from '../screens/Friends';
import FoodScreen from '../screens/FoodScreen';
import { useWorkoutFocus } from '../lib/workoutFocus';
import { useUnreadChats } from '../lib/chatWatch';

const Tab = createBottomTabNavigator();
const icons: Record<string, [string, string]> = {
  Home: ['home', 'home-outline'], Train: ['barbell', 'barbell-outline'], Coach: ['sparkles', 'sparkles-outline'], Friends: ['trophy', 'trophy-outline'], Food: ['restaurant', 'restaurant-outline'],
  Progress: ['stats-chart', 'stats-chart-outline'], Profile: ['person', 'person-outline'],
};

/** Flush bottom bar that sits above the Android gesture/nav area (never covers content). */
export default function Tabs() {
  const insets = useSafeAreaInsets();
  const focus = useWorkoutFocus();
  const newChats = Object.values(useUnreadChats()).reduce((a, n) => a + n, 0);
  return (
    <Tab.Navigator backBehavior="history" screenOptions={({ route }) => ({
      headerShown: false,
      tabBarHideOnKeyboard: true,
      tabBarActiveTintColor: colors.text,
      tabBarInactiveTintColor: colors.textFaint,
      tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 11, marginTop: 2 },
      tabBarStyle: focus ? { display: 'none' } : { backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1, height: 70 + insets.bottom, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), elevation: 0 },
      tabBarIcon: ({ focused, color }) => route.name === 'Coach' ? (
        // The coach is the centre of the app: a filled accent button in the middle of the bar.
        <View style={{ width: 44, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? colors.purple : colors.ink }}>
          <Ionicons name="sparkles" size={18} color={focused ? "#FFFFFF" : colors.onInk} />
        </View>
      ) : (
        <View style={{ width: 44, height: 30, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={(focused ? icons[route.name][0] : icons[route.name][1]) as any} size={22} color={color} />
        </View>
      ),
    })}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Train" component={TrainScreen} />
      <Tab.Screen name="Coach" component={CoachScreen} />
      <Tab.Screen name="Food" component={FoodScreen} />
      <Tab.Screen name="Friends" component={FriendsScreen} options={{ tabBarBadge: newChats ? (newChats > 9 ? '9+' : newChats) : undefined, tabBarBadgeStyle: { backgroundColor: colors.purpleFill, color: '#FFFFFF', fontFamily: font.semibold, fontSize: 11 } }} />
      <Tab.Screen name="Progress" component={ProgressScreen} />
      {/* Profile opens from the avatar at the top right, not from the bar. */}
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
    </Tab.Navigator>
  );
}
