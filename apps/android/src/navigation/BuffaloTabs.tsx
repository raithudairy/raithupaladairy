import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedTabIcon, getSharedTabBarOptions } from '../components/MotionPrimitives';
import { useLanguage } from '../i18n/LanguageContext';
import BuffaloMilkingScreen from '../screens/buffalo/BuffaloMilkingScreen';
import BuffaloLogScreen from '../screens/buffalo/BuffaloLogScreen';
import BuffaloSalaryScreen from '../screens/buffalo/BuffaloSalaryScreen';
import WorkerProfileScreen from '../screens/shared/WorkerProfileScreen';

export type BuffaloTabParamList = {
  Milking: undefined;
  Log: undefined;
  Salary: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<BuffaloTabParamList>();

export default function BuffaloTabs() {
  const { lang, t } = useLanguage();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tab.Navigator screenOptions={getSharedTabBarOptions(lang, bottomPad, 12)}>
      <Tab.Screen
        name="Milking"
        component={BuffaloMilkingScreen}
        options={{
          title: t('tabMilking'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="agriculture" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Log"
        component={BuffaloLogScreen}
        options={{
          title: t('tabLog'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="history" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Salary"
        component={BuffaloSalaryScreen}
        options={{
          title: t('tabSalary'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="payments" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={WorkerProfileScreen}
        options={{
          title: t('tabProfile'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="person" size={size} color={color} focused={focused} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}
