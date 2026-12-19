import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import AdminOverviewScreen from '../screens/admin/AdminOverviewScreen';
import AdminPeopleScreen from '../screens/admin/AdminPeopleScreen';
import AdminCustomerDetailScreen from '../screens/admin/AdminCustomerDetailScreen';
import AdminFarmerDetailScreen from '../screens/admin/AdminFarmerDetailScreen';
import AdminDeliveryDetailScreen from '../screens/admin/AdminDeliveryDetailScreen';
import AdminBuffaloWorkerDetailScreen from '../screens/admin/AdminBuffaloWorkerDetailScreen';
import AdminBuffaloScreen from '../screens/admin/AdminBuffaloScreen';
import AdminBuffaloDetailScreen from '../screens/admin/AdminBuffaloDetailScreen';
import AdminGlobalScreen from '../screens/admin/AdminGlobalScreen';
import AdminProfileScreen from '../screens/admin/AdminProfileScreen';
import { colors, resolveFontFamily, textStyle } from '../theme/tokens';

export type AdminTabParamList = {
  Overview: undefined;
  People: undefined;
  Buffalo: undefined;
  Global: undefined;
  Profile: undefined;
};

export type AdminStackParamList = {
  AdminTabs: undefined;
  AdminCustomerDetail: { customerId: string; initialName?: string };
  AdminFarmerDetail: { farmerId: string; initialName?: string };
  AdminDeliveryDetail: { workerId: string; initialName?: string };
  AdminBuffaloWorkerDetail: { workerId: string; initialName?: string };
  AdminBuffaloDetail: { buffaloId: string; initialName?: string };
  AdminGrazingDeferredNotice: { name: string };
};

const Tab = createBottomTabNavigator<AdminTabParamList>();
const Stack = createNativeStackNavigator<AdminStackParamList>();

function AdminGrazingDeferredScreen({
  route,
  navigation,
}: {
  route: { params: { name: string } };
  navigation: { goBack: () => void };
}) {
  const { lang } = useLanguage();
  return (
    <SafeAreaView style={noticeStyles.safe}>
      <Pressable onPress={() => navigation.goBack()} style={noticeStyles.backBtn}>
        <MaterialIcons name="arrow-back" size={24} color={colors['on-surface']} />
        <Text style={textStyle('title-md', lang, colors['on-surface'])}>Back</Text>
      </Pressable>
      <View style={noticeStyles.body}>
        <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
          {route.params.name}
        </Text>
        <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
          Grazing worker detail (attendance, photos, wages — Phase 4B) is intentionally deferred.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const noticeStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  body: { padding: 24, gap: 8 },
});

function AdminTabsNavigator() {
  const { lang } = useLanguage();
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
          fontSize: 11,
        },
      }}
    >
      <Tab.Screen
        name="Overview"
        component={AdminOverviewScreen}
        options={{
          title: 'Overview',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="dashboard" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="People"
        component={AdminPeopleScreen}
        options={{
          title: 'People',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="groups" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Buffalo"
        component={AdminBuffaloScreen}
        options={{
          title: 'Buffalo',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="agriculture" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Global"
        component={AdminGlobalScreen}
        options={{
          title: 'Global',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="tune" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={AdminProfileScreen}
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="person" size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

export default function AdminNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="AdminTabs" component={AdminTabsNavigator} />
      <Stack.Screen name="AdminCustomerDetail" component={AdminCustomerDetailScreen} />
      <Stack.Screen name="AdminFarmerDetail" component={AdminFarmerDetailScreen} />
      <Stack.Screen name="AdminDeliveryDetail" component={AdminDeliveryDetailScreen} />
      <Stack.Screen name="AdminBuffaloWorkerDetail" component={AdminBuffaloWorkerDetailScreen} />
      <Stack.Screen name="AdminBuffaloDetail" component={AdminBuffaloDetailScreen} />
      <Stack.Screen name="AdminGrazingDeferredNotice" component={AdminGrazingDeferredScreen} />
    </Stack.Navigator>
  );
}
