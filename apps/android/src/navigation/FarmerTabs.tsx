import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import FarmerOverviewScreen from '../screens/farmer/FarmerOverviewScreen';
import FarmerSupplyScreen from '../screens/farmer/FarmerSupplyScreen';
import FarmerPaymentsScreen from '../screens/farmer/FarmerPaymentsScreen';
import WorkerProfileScreen from '../screens/shared/WorkerProfileScreen';
import { colors, resolveFontFamily } from '../theme/tokens';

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
        name="Overview"
        component={FarmerOverviewScreen}
        options={{
          title: t('tabOverview'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="home" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Supply"
        component={FarmerSupplyScreen}
        options={{
          title: t('tabSupply'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="agriculture" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Payments"
        component={FarmerPaymentsScreen}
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
