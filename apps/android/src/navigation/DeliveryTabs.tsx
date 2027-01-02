import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedTabIcon, getSharedTabBarOptions } from '../components/MotionPrimitives';
import { useLanguage } from '../i18n/LanguageContext';
import DeliveryRouteScreen from '../screens/delivery/DeliveryRouteScreen';
import DeliveryBillsScreen from '../screens/delivery/DeliveryBillsScreen';
import DeliveryPaymentsScreen from '../screens/delivery/DeliveryPaymentsScreen';
import WorkerProfileScreen from '../screens/shared/WorkerProfileScreen';

export type DeliveryTabParamList = {
  Route: undefined;
  Bills: undefined;
  Payments: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<DeliveryTabParamList>();

export default function DeliveryTabs() {
  const { lang, t } = useLanguage();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tab.Navigator screenOptions={getSharedTabBarOptions(lang, bottomPad, 12)}>
      <Tab.Screen
        name="Route"
        component={DeliveryRouteScreen}
        options={{
          title: t('tabRoute'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="local-shipping" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Bills"
        component={DeliveryBillsScreen}
        options={{
          title: t('tabBills'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="receipt-long" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Payments"
        component={DeliveryPaymentsScreen}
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
