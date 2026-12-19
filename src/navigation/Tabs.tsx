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

const Tab = createBottomTabNavigator();
const icons: Record<string, [string, string]> = {
  Home: ['home', 'home-outline'], Train: ['barbell', 'barbell-outline'], Coach: ['sparkles', 'sparkles-outline'],
  Progress: ['stats-chart', 'stats-chart-outline'], Profile: ['person', 'person-outline'],
};

/** Flush bottom bar that sits above the Android gesture/nav area (never covers content). */
export default function Tabs() {
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator screenOptions={({ route }) => ({
      headerShown: false,
      tabBarHideOnKeyboard: true,
      tabBarActiveTintColor: colors.text,
      tabBarInactiveTintColor: colors.textFaint,
      tabBarLabelStyle: { fontFamily: font.medium, fontSize: 11, marginTop: 2 },
      tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border, borderTopWidth: 1, height: 70 + insets.bottom, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), elevation: 0 },
      tabBarIcon: ({ focused, color }) => (
        <View style={{ width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? colors.purpleSoft : 'transparent' }}>
          <Ionicons name={(focused ? icons[route.name][0] : icons[route.name][1]) as any} size={21} color={focused ? colors.purpleBright : color} />
        </View>
      ),
    })}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Train" component={TrainScreen} />
      <Tab.Screen name="Coach" component={CoachScreen} />
      <Tab.Screen name="Progress" component={ProgressScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
