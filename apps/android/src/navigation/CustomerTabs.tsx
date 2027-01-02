import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedTabIcon, getSharedTabBarOptions } from '../components/MotionPrimitives';
import { useLanguage } from '../i18n/LanguageContext';
import CustomerHomeScreen from '../screens/customer/CustomerHomeScreen';
import CustomerDailyMilkScreen from '../screens/customer/CustomerDailyMilkScreen';
import CustomerBillsScreen from '../screens/customer/CustomerBillsScreen';
import CustomerProfileScreen from '../screens/customer/CustomerProfileScreen';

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
    <Tab.Navigator screenOptions={getSharedTabBarOptions(lang, bottomPad, 12)}>
      <Tab.Screen
        name="Home"
        component={CustomerHomeScreen}
        options={{
          title: t('tabHome'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="home" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Milk"
        component={CustomerDailyMilkScreen}
        options={{
          title: t('tabMilk'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="water-drop" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Bills"
        component={CustomerBillsScreen}
        options={{
          title: t('tabBills'),
          tabBarIcon: ({ color, size, focused }) => (
            <AnimatedTabIcon name="receipt-long" size={size} color={color} focused={focused} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={CustomerProfileScreen}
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
