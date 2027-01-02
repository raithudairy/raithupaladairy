import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedTabIcon, getSharedTabBarOptions } from '../components/MotionPrimitives';
import { useLanguage } from '../i18n/LanguageContext';
import FarmerOverviewScreen from '../screens/farmer/FarmerOverviewScreen';
import FarmerSupplyScreen from '../screens/farmer/FarmerSupplyScreen';
import FarmerPaymentsScreen from '../screens/farmer/FarmerPaymentsScreen';
import WorkerProfileScreen from '../screens/shared/WorkerProfileScreen';

export type FarmerTabParamList = {
  Overview: undefined;
  Supply: undefined;
  Payments: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<FarmerTabParamList>();

export default function FarmerTabs() {
  const { lang, t } = useLanguage();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tab.Navigator screenOptions={getSharedTabBarOptions(lang, bottomPad, 12)}>
      <Tab.Screen
        name="Overview"
        component={FarmerOverviewScreen}
        options={{
          title: t('tabOverview'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="home" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Supply"
        component={FarmerSupplyScreen}
        options={{
          title: t('tabSupply'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="agriculture" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Payments"
        component={FarmerPaymentsScreen}
        options={{
          title: t('tabPayments'),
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
