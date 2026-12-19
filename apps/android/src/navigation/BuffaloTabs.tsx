import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import BuffaloMilkingScreen from '../screens/buffalo/BuffaloMilkingScreen';
import BuffaloLogScreen from '../screens/buffalo/BuffaloLogScreen';
import BuffaloSalaryScreen from '../screens/buffalo/BuffaloSalaryScreen';
import WorkerProfileScreen from '../screens/shared/WorkerProfileScreen';
import { colors, resolveFontFamily } from '../theme/tokens';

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
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors['on-surface-variant'],
        tabBarStyle: {
          backgroundColor: colors['surface-container-lowest'],
          borderTopColor: colors['outline-variant'],
          borderTopWidth: 1,
          height: 56 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontFamily: resolveFontFamily('label-sm', lang),
          fontSize: 12,
        },
      }}
    >
      <Tab.Screen
        name="Milking"
        component={BuffaloMilkingScreen}
        options={{
          title: t('tabMilking'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="agriculture" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Log"
        component={BuffaloLogScreen}
        options={{
          title: t('tabLog'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="history" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Salary"
        component={BuffaloSalaryScreen}
        options={{
          title: t('tabSalary'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="payments" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={WorkerProfileScreen}
        options={{
          title: t('tabProfile'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="person" size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}
