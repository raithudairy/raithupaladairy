import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import DeliveryRouteScreen from '../screens/delivery/DeliveryRouteScreen';
import DeliveryBillsScreen from '../screens/delivery/DeliveryBillsScreen';
import DeliveryPaymentsScreen from '../screens/delivery/DeliveryPaymentsScreen';
import WorkerProfileScreen from '../screens/shared/WorkerProfileScreen';
import { colors, resolveFontFamily } from '../theme/tokens';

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
        name="Route"
        component={DeliveryRouteScreen}
        options={{
          title: t('tabRoute'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="local-shipping" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Bills"
        component={DeliveryBillsScreen}
        options={{
          title: t('tabBills'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="receipt-long" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Payments"
        component={DeliveryPaymentsScreen}
        options={{
          title: t('tabPayments'),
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
