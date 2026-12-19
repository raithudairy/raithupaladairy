import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import CustomerHomeScreen from '../screens/customer/CustomerHomeScreen';
import CustomerDailyMilkScreen from '../screens/customer/CustomerDailyMilkScreen';
import CustomerBillsScreen from '../screens/customer/CustomerBillsScreen';
import CustomerProfileScreen from '../screens/customer/CustomerProfileScreen';
import { colors, resolveFontFamily } from '../theme/tokens';

export type CustomerTabParamList = {
  Home: undefined;
  Milk: undefined;
  Bills: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<CustomerTabParamList>();

export default function CustomerTabs() {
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
        name="Home"
        component={CustomerHomeScreen}
        options={{
          title: t('tabHome'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="home" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Milk"
        component={CustomerDailyMilkScreen}
        options={{
          title: t('tabMilk'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="water-drop" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Bills"
        component={CustomerBillsScreen}
        options={{
          title: t('tabBills'),
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="receipt-long" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={CustomerProfileScreen}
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
