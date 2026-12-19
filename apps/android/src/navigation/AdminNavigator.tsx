import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../i18n/LanguageContext';
import AdminOverviewScreen from '../screens/admin/AdminOverviewScreen';
import AdminPeopleScreen from '../screens/admin/AdminPeopleScreen';
import AdminCustomerDetailScreen from '../screens/admin/AdminCustomerDetailScreen';
import StagePlaceholderScreen from '../screens/shared/StagePlaceholderScreen';
import { colors, resolveFontFamily } from '../theme/tokens';
import { StyleSheet, Text, View, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { textStyle } from '../theme/tokens';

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
  AdminPersonStageNotice: { name: string; role: string };
};

const Tab = createBottomTabNavigator<AdminTabParamList>();
const Stack = createNativeStackNavigator<AdminStackParamList>();

function AdminBuffaloPlaceholder() {
  return <StagePlaceholderScreen title="Buffalo" stageLabel="Stage C2" />;
}

function AdminGlobalPlaceholder() {
  return <StagePlaceholderScreen title="Global" stageLabel="Stage C2" />;
}

function AdminProfilePlaceholder() {
  return <StagePlaceholderScreen title="Admin Profile" stageLabel="Stage C2" />;
}

function AdminPersonNoticeScreen({
  route,
  navigation,
}: {
  route: { params: { name: string; role: string } };
  navigation: { goBack: () => void };
}) {
  const { lang } = useLanguage();
  const isGrazing = route.params.role === 'grazing';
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
          {isGrazing
            ? 'Grazing worker detail (Phase 4B) is deferred. Account can still be managed from web or Stage C2.'
            : `${route.params.role} detail page is scheduled for Stage C2.`}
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
  body: {
    padding: 24,
    gap: 8,
  },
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
        component={AdminBuffaloPlaceholder}
        options={{
          title: 'Buffalo',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="agriculture" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Global"
        component={AdminGlobalPlaceholder}
        options={{
          title: 'Global',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="tune" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={AdminProfilePlaceholder}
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
      <Stack.Screen name="AdminPersonStageNotice" component={AdminPersonNoticeScreen} />
    </Stack.Navigator>
  );
}
