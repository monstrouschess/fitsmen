import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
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

export default function Tabs() {
  return (
    <Tab.Navigator screenOptions={({ route }) => ({
      headerShown: false,
      tabBarHideOnKeyboard: true,
      tabBarActiveTintColor: colors.text,
      tabBarInactiveTintColor: colors.textDim,
      tabBarStyle: { position: 'absolute', backgroundColor: 'rgba(14,11,20,0.95)', borderTopWidth: 0, borderRadius: 32, marginHorizontal: 16, marginBottom: 20, height: 68, paddingTop: 8, paddingBottom: 8 },
      tabBarIcon: ({ focused, color }) => (
        <View style={focused ? { backgroundColor: colors.purpleDeep, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 4 } : undefined}>
          <Ionicons name={(focused ? icons[route.name][0] : icons[route.name][1]) as any} size={22} color={color} />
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
